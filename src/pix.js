// PIX direto da Meu Exclusivo: a pessoa toca em assinar e já vê o QR Code e o copia e cola, sem
// preencher nada. A cobrança é criada na API Pública da Unico Pag (POST /payments) com os dados
// fixos da empresa, e o link de acesso aparece na página quando o pagamento é confirmado.
//
//   POST /api/pix                  cria o PIX do plano: { plano, preco, tracking, metadata }
//   GET  /api/pix/status?h=&t=     situação do PIX; pago, devolve o link de acesso
//   POST /api/pix/aviso/<segredo>  aviso da Unico Pag (postback_url); o pagamento é sempre
//                                  conferido em GET /transactions/{hash} antes de liberar
//   GET  /api/pix/cartao?plano=    botão "Assinar com cartão": cria um cadastro de comprador só desta
//                                  visita no checkout da Unico Pag e manda para lá no modo cartão
//                                  (?ch=<cadastro>&cartao=1), que pede só o CPF do titular e o cartão
//                                  e depois a confirmação do banco (3D Secure). Veja checkout/script.html.
//   POST /api/pix/whatsapp         WhatsApp deixado na tela do PIX: { h, t, telefone, novidades,
//                                  visitor_id, utm_source, utm_campaign }. Confere o PIX (t) e passa para
//                                  o Worker da recuperação (sophya-pix, binding RECUPERACAO, secret
//                                  CONTATO_SECRET igual nos dois): ele guarda o contato, manda os avisos do
//                                  PIX e, pago, o acesso por WhatsApp. Veja recuperacao-pix/LEIA-ME.md.
//   GET  /api/pix/venda?h=         venda feita no checkout da Unico Pag (cartão com 3D Secure ou o
//                                  PIX de lá). A página de obrigado da loja é a Meu Exclusivo, que
//                                  recebe ?transaction_reference=<hash> e pergunta aqui; paga,
//                                  devolve o link de acesso (o checkout no modo cartão não pede
//                                  WhatsApp nem e-mail, então o acesso só aparece na página).
//
// Secret do Worker (Cloudflare → Workers & Pages → mundodesophia → Settings → Variables and Secrets):
//   UNICO_API_TOKEN        token da API (painel da Unico Pag → Configurações → API). Sem ele, /api/pix
//                          responde 503 e a página segue para o checkout da Unico Pag.
// Comprador fixo de toda venda (a API exige): nome "Cliente Mundo de Sophya", o e-mail e o documento
// da própria conta da Unico Pag (GET /me) e um telefone que não existe (11000000000), para nenhum
// aviso cair no celular de outra pessoa. Para trocar, crie os secrets UNICO_CLIENTE_NOME,
// UNICO_CLIENTE_EMAIL, UNICO_CLIENTE_FONE ou UNICO_CLIENTE_DOC.
// A loja da Unico Pag está sem documento: enquanto não existir o secret UNICO_CLIENTE_DOC (CPF ou
// CNPJ da empresa), o PIX direto fica parado e a página usa o checkout da Unico Pag.
// Link de acesso mostrado depois do pagamento: ACESSO_PADRAO abaixo ({hash} = código da venda,
// {plano} = mensal, trimestral...). Para trocar, crie o secret ACESSO_LINK (ou ACESSO_LINK_MENSAL etc.).
// A raspadinha (src/raspadinha.js) usa as mesmas peças: comprador fixo, aviso e conferência. Os PIX
// dela ficam com tipo "raspadinha" e nunca devolvem link de acesso aqui; os PIX de plano com desconto
// ganho na raspadinha levam cupom e, pagos, marcam usado:<cupom> para o desconto valer uma vez só.

const API = "https://api.cloud.unicopag.com.br/public/v1";
export const PIX = "pix:";       // pix:<hash> → { t, plano, valor, criado, pago, tipo?, cupom?, premio? }
export const DIAS = 3 * 86400;   // quanto tempo o PIX fica guardado no KV
const CONFERIR_CADA = 12;        // segundos entre duas consultas à Unico Pag do mesmo PIX
const LIMITE = 6;                // PIX criados por IP a cada 10 minutos
const CONFIG = "config";
const ME = "unico:me";          // e-mail e documento da conta (GET /me), guardados por um dia
const FONE_PADRAO = "11000000000";
const ACESSO_PADRAO = "https://telegram.me/mundodesophya_bot?start=pago_{hash}";

// Planos quando nada foi salvo no painel: os mesmos preços e ofertas de public/exclusivo/ofertas.js.
// A página manda o preço que mostra; se for diferente daqui, o PIX não é criado e ela segue para o
// checkout da Unico Pag. Assim ninguém paga um valor diferente do que viu.
const PLANOS_PADRAO = [
  { id: "mensal", preco: 19.90, link: "https://pay.unicopag.com.br/9vojh2ujyf" },
  { id: "trimestral", preco: 39.90, link: "https://pay.unicopag.com.br/fwfaray9lc" },
  { id: "vitalicio", preco: 79.90, link: "https://pay.unicopag.com.br/m4w6jm378v" },
];

export async function pix(request, env, ctx, rota) {
  if (rota === "" && request.method === "POST") return criar(request, env, ctx);
  if (rota === "/status" && request.method === "GET") return situacao(request, env, ctx);
  if (rota.startsWith("/aviso/") && request.method === "POST") return aviso(request, env, ctx, rota.slice(7));
  if (rota === "/venda" && request.method === "GET") return venda(request, env, ctx);
  if (rota === "/cartao" && request.method === "GET") return cartao(request, env, ctx);
  if (rota === "/whatsapp" && request.method === "POST") return whatsapp(request, env);
  return json(404, { erro: "não encontrado" });
}

const USADO = "usado:";           // usado:<cupom> → desconto da raspadinha já usado numa compra paga
export const digitos = v => String(v || "").replace(/\D/g, "");
export const centavos = v => Math.round(Number(v) * 100);
export const pronto = env => !!(env.DADOS && env.UNICO_API_TOKEN);
const acessoDo = (env, plano, hash) => String(env["ACESSO_LINK_" + String(plano).toUpperCase()] || env.ACESSO_LINK || ACESSO_PADRAO)
  .split("{hash}").join(encodeURIComponent(hash)).split("{plano}").join(encodeURIComponent(plano));

// Comprador fixo: secrets UNICO_CLIENTE_* ou, sem eles, os dados da própria conta (GET /me).
export async function comprador(env) {
  let me = null;
  if (!env.UNICO_CLIENTE_EMAIL || !env.UNICO_CLIENTE_DOC) {
    me = await env.DADOS.get(ME, { type: "json" });
    if (!me) {
      const r = await unico(env, "GET", "/me");
      const d = r.dados || {};
      if (r.status !== 200 || !d.user || !d.user.email) {
        console.log("pix: GET /me", r.status, JSON.stringify(d).slice(0, 300));
        // Só o código (sem os dados), para entender a falha.
        return { erro: `GET /me ${r.status}${d.message ? ": " + String(d.message).slice(0, 120) : ""}` };
      }
      // A loja pode não ter documento: aí a venda vai sem CPF (o checkout da loja tem CPF opcional).
      me = { email: d.user.email, doc: digitos(d.document) };
      await env.DADOS.put(ME, JSON.stringify(me), { expirationTtl: 86400 });
    }
  }
  const doc = digitos(env.UNICO_CLIENTE_DOC) || (me && me.doc) || "";
  return {
    name: env.UNICO_CLIENTE_NOME || "Cliente Mundo de Sophya",
    email: env.UNICO_CLIENTE_EMAIL || me.email,
    phone_number: digitos(env.UNICO_CLIENTE_FONE) || FONE_PADRAO,
    ...(doc ? { document: doc } : {}),
  };
}

export async function unico(env, metodo, caminho, corpo) {
  const r = await fetch(API + caminho, {
    method: metodo,
    headers: {
      authorization: "Bearer " + env.UNICO_API_TOKEN,
      accept: "application/json",
      ...(corpo ? { "content-type": "application/json" } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try { dados = await r.json(); } catch (e) {}
  return { status: r.status, dados };
}

export async function planos(env) {
  try {
    const cfg = await env.DADOS.get(CONFIG, { type: "json" });
    if (cfg && Array.isArray(cfg.planos) && cfg.planos.length) return cfg.planos;
  } catch (e) {}
  return PLANOS_PADRAO;
}

// Segredo do caminho do aviso: derivado do token, para ninguém adivinhar a URL.
export async function segredo(env) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.UNICO_API_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("aviso-pix")));
  return [...s.slice(0, 16)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Limite simples por IP (cópia local da Cloudflare): evita que alguém gere PIX sem parar.
// A raspadinha usa o mesmo contador para os PIX dela e outros nomes para os seus próprios limites.
export async function passouDoLimite(ip, nome = "pix", limite = LIMITE, segundos = 600) {
  const chave = new Request(`https://limite.${nome}/` + encodeURIComponent(ip || "?"));
  const atual = await caches.default.match(chave);
  const n = atual ? +(await atual.text()) || 0 : 0;
  if (n >= limite) return true;
  await caches.default.put(chave, new Response(String(n + 1), { headers: { "cache-control": "max-age=" + segundos } }));
  return false;
}

// Endereço do aviso da Unico Pag (postback_url) a partir do pedido: o mesmo caminho da página
// (em produção /api/pix; na versão de teste, /exclusivo/api/pix).
export async function avisoURL(request, env) {
  const url = new URL(request.url);
  const base = url.pathname.replace(/\/api\/(pix|raspadinha)(\/.*)?$/, "");
  return `${url.origin}${base}/api/pix/aviso/${await segredo(env)}`;
}

async function criar(request, env, ctx) {
  // Toda recusa vai para os logs do Worker (observability em wrangler.inline.jsonc), com o motivo.
  const recusa = (status, corpo) => { console.warn("pix: recusado", status, corpo.erro, corpo.motivo || ""); return json(status, corpo); };
  if (!pronto(env)) return recusa(503, { erro: "PIX direto não configurado" });
  let corpo;
  try { corpo = await request.json(); } catch (e) { return recusa(400, { erro: "corpo inválido" }); }
  const lista = await planos(env);
  const p = lista.find(x => x && x.id === corpo.plano && x.preco > 0);
  if (!p) return recusa(400, { erro: "plano inválido", motivo: String(corpo.plano || "").slice(0, 30) });
  if (centavos(p.preco) !== centavos(corpo.preco)) return recusa(409, { erro: "preço mudou", motivo: `${p.id}: página ${corpo.preco}, painel ${p.preco}` });
  const oferta = String(p.link || "").match(/^https:\/\/pay\.unicopag\.com\.br\/([A-Za-z0-9]+)/);
  if (!oferta) return recusa(503, { erro: "plano sem oferta na Unico Pag" });
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (await passouDoLimite(ip)) return recusa(429, { erro: "muitos PIX gerados; tente de novo em alguns minutos" });

  const cliente = await comprador(env);
  if (!cliente || cliente.erro) return recusa(503, { erro: "não foi possível ler a conta da Unico Pag", motivo: cliente && cliente.erro });
  // A Unico Pag exige CPF ou CNPJ em todo PIX (API e checkout). Sem documento na loja nem no secret
  // UNICO_CLIENTE_DOC, nem tenta: a página segue na hora para o checkout da Unico Pag.
  if (!cliente.document) return recusa(503, { erro: "sem CPF/CNPJ do comprador fixo (secret UNICO_CLIENTE_DOC)" });
  const tr = corpo.tracking && typeof corpo.tracking === "object" ? corpo.tracking : {};
  const curto = v => (v == null ? undefined : String(v).slice(0, 200));
  const meta = corpo.metadata && typeof corpo.metadata === "object" ? corpo.metadata : {};
  const inicio = Date.now();
  const r = await unico(env, "POST", "/payments", {
    payment_method: "pix",
    installments: 1,
    cart: [{ hash: oferta[1], title: "Assinatura Digital", price: centavos(p.preco), quantity: 1 }],
    customer: cliente,
    postback_url: await avisoURL(request, env),
    ip_address: ip || undefined,
    tracking: {
      src: curto(tr.src), utm_source: curto(tr.utm_source), utm_campaign: curto(tr.utm_campaign),
      utm_content: curto(tr.utm_content), utm_term: curto(tr.utm_term),
    },
    metadata: { plano: p.id, pagina: "meuexclusivo", visitor_id: curto(meta.visitor_id), fp_request_id: curto(meta.fp_request_id) },
  });
  const d = r.dados || {};
  const qr = d.pix && d.pix.pix_qr_code;
  console.log("pix: unico pag respondeu", r.status, "em", Date.now() - inicio, "ms", p.id);
  if (r.status >= 300 || d.errors || !d.hash || !qr) {
    console.log("pix: falha ao criar", r.status, JSON.stringify(d).slice(0, 500));
    // Só a mensagem da Unico Pag (sem dados do comprador), para entender a falha.
    const motivo = [d.message, d.error, typeof d.errors === "string" ? d.errors : d.errors && Object.keys(d.errors).join(",")].filter(Boolean).join(" | ").slice(0, 200);
    return recusa(502, { erro: "não foi possível gerar o PIX", status: r.status, motivo });
  }
  const t = crypto.randomUUID();
  const valor = (+d.amount_total || centavos(p.preco)) / 100;
  await env.DADOS.put(PIX + d.hash, JSON.stringify({ t, plano: p.id, valor, criado: Date.now(), pago: false }), { expirationTtl: DIAS });
  ctx.waitUntil(visitante(request).then(v => avisarRecuperacao(env, "pix", { hash: d.hash, visitante: v, visitor_id: curto(meta.visitor_id), plano: p.id, valor })));
  return json(201, { hash: d.hash, t, valor, codigo: qr, qr: d.pix.pix_base64 || null });
}

// Confere na Unico Pag e grava no KV quando estiver pago. Devolve o registro atualizado.
async function conferir(env, hash, reg) {
  const r = await unico(env, "GET", "/transactions/" + encodeURIComponent(hash));
  const st = r.dados && r.dados.payment_status;
  if (st === "paid" && !reg.pago) {
    reg = { ...reg, pago: true, pagoEm: Date.now() };
    await env.DADOS.put(PIX + hash, JSON.stringify(reg), { expirationTtl: DIAS });
    if (reg.cupom) await env.DADOS.put(USADO + reg.cupom, hash, { expirationTtl: 90 * 86400 });
  } else if (st && st !== reg.situacao && !reg.pago) {
    reg = { ...reg, situacao: st };
  }
  return reg;
}

// Consulta a Unico Pag no máximo a cada CONFERIR_CADA segundos por PIX (o aviso costuma chegar antes).
export async function atualizar(env, hash, reg) {
  if (reg.pago) return reg;
  const chave = new Request("https://conferido.pix/" + hash);
  if (await caches.default.match(chave)) return reg;
  await caches.default.put(chave, new Response("1", { headers: { "cache-control": "max-age=" + CONFERIR_CADA } }));
  return conferir(env, hash, reg);
}

export const fimDoPix = reg => ["refused", "cancelled", "refunded", "failed", "chargeback"].includes(reg.situacao);

async function situacao(request, env, ctx) {
  if (!env.DADOS || !env.UNICO_API_TOKEN) return json(503, { erro: "PIX direto não configurado" });
  const url = new URL(request.url);
  const hash = url.searchParams.get("h") || "", t = url.searchParams.get("t") || "";
  if (!/^[A-Za-z0-9]{4,40}$/.test(hash)) return json(404, { erro: "não encontrado" });
  let reg = await env.DADOS.get(PIX + hash, { type: "json" });
  if (!reg || reg.t !== t) return json(404, { erro: "não encontrado" });
  reg = await atualizar(env, hash, reg);
  // PIX da raspadinha não dá acesso a plano nenhum: o prêmio sai em /api/raspadinha/status.
  if (reg.pago && reg.tipo === "raspadinha") return json(200, { status: "pago", valor: reg.valor });
  if (reg.pago) return json(200, { status: "pago", plano: reg.plano, valor: reg.valor, acesso: acessoDo(env, reg.plano, hash) });
  return json(200, { status: fimDoPix(reg) ? "cancelado" : "aguardando" });
}

// Contagem própria do funil (visitas únicas por dia, PIX por visitante, pagos), no banco do Worker da
// recuperação: o Pixel e o GA4 perdem muita gente (aviso de 18+, bloqueadores). O visitante é um resumo
// (SHA-256) de IP + navegador: nada que identifique a pessoa fica guardado.
export async function visitante(request) {
  const base = (request.headers.get("cf-connecting-ip") || "") + "|" + (request.headers.get("user-agent") || "");
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(base));
  return [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
}
export function avisarRecuperacao(env, rota, corpo) {
  if (!env.CONTATO_SECRET) return Promise.resolve();
  const pedido = new Request(`https://pix.mundodesophya.com/interno/${env.CONTATO_SECRET}/${rota}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
  });
  return (env.RECUPERACAO ? env.RECUPERACAO.fetch(pedido) : fetch(pedido)).catch(e => console.log("funil:", rota, String(e)));
}

// WhatsApp deixado na tela do PIX. Só o Worker da recuperação conhece o número da Sophya e as mensagens:
// aqui se confere que o PIX é de quem está com a página aberta (t) e o resto vai para lá.
async function whatsapp(request, env) {
  if (!env.DADOS || !env.CONTATO_SECRET) return json(503, { erro: "WhatsApp não configurado" });
  let c;
  try { c = await request.json(); } catch (e) { return json(400, { erro: "corpo inválido" }); }
  const hash = String(c.h || ""), t = String(c.t || "");
  if (!/^[A-Za-z0-9]{4,40}$/.test(hash)) return json(404, { erro: "não encontrado" });
  const reg = await env.DADOS.get(PIX + hash, { type: "json" });
  if (!reg || reg.t !== t) return json(404, { erro: "não encontrado" });
  if (await passouDoLimite(request.headers.get("cf-connecting-ip") || "", "whatsapp", 10)) return json(429, { erro: "muitas tentativas; tente de novo em alguns minutos" });
  const curto = v => (v == null ? undefined : String(v).slice(0, 120));
  const pedido = new Request(`https://pix.mundodesophya.com/interno/${env.CONTATO_SECRET}/contato`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      hash, telefone: curto(c.telefone), novidades: c.novidades === true,
      visitor_id: curto(c.visitor_id), utm_source: curto(c.utm_source), utm_campaign: curto(c.utm_campaign),
    }),
  });
  try {
    const r = await (env.RECUPERACAO ? env.RECUPERACAO.fetch(pedido) : fetch(pedido));
    const d = await r.json().catch(() => ({}));
    if (r.ok) return json(200, { ok: true });
    console.log("whatsapp: recuperação respondeu", r.status, d.erro || "");
    return json(r.status === 400 ? 400 : 502, { erro: d.erro || "não foi possível salvar agora" });
  } catch (e) {
    console.log("whatsapp: falha ao falar com a recuperação", String(e));
    return json(502, { erro: "não foi possível salvar agora" });
  }
}

// Cartão no checkout da Unico Pag com só o CPF do titular e os dados do cartão. O checkout exige nome,
// e-mail e WhatsApp, e o script do checkout não pode escrever nos campos (a análise de segurança do
// painel recusa). Mas o checkout preenche sozinho o comprador de ?ch=<cadastro>. Então aqui se cria um
// cadastro só desta visita (o mesmo endpoint que o checkout usa ao salvar o comprador), com nome e
// WhatsApp fixos e um e-mail compras+<aleatório>@mundodesophya.com. Um cadastro por visita, e não um
// fixo: o checkout grava no cadastro o CPF digitado, e um cadastro compartilhado mostraria o CPF de um
// comprador ao próximo. Se algo falhar, vai para o checkout do mesmo jeito (?cartao=1): lá aparecem os
// campos de nome, e-mail e WhatsApp que estiverem vazios.
const CHECKOUT_API = "https://api.unicopag.com.br/api/api/checkout";
const CARTAO_NOME = "Cliente Mundo de Sophya";
const CARTAO_EMAIL = "compras+{id}@mundodesophya.com";
async function cartao(request, env, ctx) {
  const url = new URL(request.url);
  const lista = await planos(env);
  const p = lista.find(x => x && x.id === url.searchParams.get("plano")) || lista[0];
  const oferta = String((p && p.link) || "").match(/^https:\/\/pay\.unicopag\.com\.br\/([A-Za-z0-9]+)/);
  if (!oferta) return json(404, { erro: "plano sem oferta na Unico Pag" });
  const destino = new URL("https://pay.unicopag.com.br/" + oferta[1]);
  const ir = () => {
    destino.searchParams.set("cartao", "1");
    return new Response(null, { status: 302, headers: { location: destino.toString(), "cache-control": "no-store", "x-robots-tag": "noindex" } });
  };
  // No máximo 10 cadastros por IP a cada 10 minutos; acima disso, o checkout pede os dados.
  if (await passouDoLimite(request.headers.get("cf-connecting-ip") || "", "cartao", 10)) return ir();
  try {
    const loja = await lojaDaOferta(oferta[1]);
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const r = await fetch(CHECKOUT_API + "/customers", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", origin: "https://pay.unicopag.com.br", referer: destino.toString() },
      body: JSON.stringify({
        product: oferta[1],
        customer: { name: env.UNICO_CLIENTE_NOME || CARTAO_NOME, email: CARTAO_EMAIL.replace("{id}", id), phone_number: digitos(env.UNICO_CLIENTE_FONE) || FONE_PADRAO },
        cart: [{ hash: oferta[1], store_id: loja, quantity: 1, operation_type: 1 }],
        tracking: {}, url: destino.toString(), coupon: null, coupons: [],
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && /^[A-Za-z0-9]{4,40}$/.test(d.hash || "")) destino.searchParams.set("ch", d.hash);
    else console.log("cartao: cadastro", r.status, JSON.stringify(d).slice(0, 200));
  } catch (e) {
    console.log("cartao:", e && e.message);
  }
  return ir();
}

// Número da loja da oferta (o checkout exige no carrinho), lido da página pública da oferta e guardado
// por um dia.
async function lojaDaOferta(oferta) {
  const chave = new Request("https://loja.checkout/" + oferta);
  const guardada = await caches.default.match(chave);
  if (guardada) return +(await guardada.text());
  const r = await fetch(`${CHECKOUT_API}/${oferta}/product?multiple=undefined&ch=&domain=pay.unicopag.com.br`, { headers: { accept: "application/json", origin: "https://pay.unicopag.com.br" } });
  const d = await r.json();
  const loja = +((d.store && d.store.id) || (d.product && d.product[0] && d.product[0].store_id));
  if (!loja) throw new Error("oferta sem loja");
  await caches.default.put(chave, new Response(String(loja), { headers: { "cache-control": "max-age=86400" } }));
  return loja;
}

// Venda do checkout da Unico Pag (página de obrigado). Qualquer venda paga da loja libera o link de
// acesso; o plano sai pelo valor (só para escolher ACESSO_LINK_<PLANO>, se existir).
const ENCERRADA = ["refused", "cancelled", "refunded", "failed", "chargeback"];
async function venda(request, env, ctx) {
  if (!env.UNICO_API_TOKEN) return json(503, { erro: "API da Unico Pag não configurada" });
  const hash = new URL(request.url).searchParams.get("h") || "";
  if (!/^[A-Za-z0-9]{4,40}$/.test(hash)) return json(404, { erro: "não encontrado" });
  // A mesma venda é consultada na Unico Pag no máximo a cada CONFERIR_CADA s (paga: guardada por um dia).
  const chave = new Request("https://venda.checkout/" + hash);
  const guardada = await caches.default.match(chave);
  if (guardada) return json(200, await guardada.json());
  if (await passouDoLimite(request.headers.get("cf-connecting-ip") || "", "venda", 40)) return json(429, { erro: "muitas consultas; tente de novo em alguns minutos" });
  const r = await unico(env, "GET", "/transactions/" + encodeURIComponent(hash));
  if (r.status === 404) return json(404, { erro: "não encontrado" });
  const d = r.dados || {};
  if (r.status !== 200 || !d.payment_status) {
    console.log("venda: GET /transactions", r.status, JSON.stringify(d).slice(0, 200));
    return json(502, { erro: "não foi possível consultar a venda" });
  }
  let out = { status: ENCERRADA.includes(d.payment_status) ? "cancelado" : "aguardando" };
  if (d.payment_status === "paid") {
    const precos = [d.amount, ...(Array.isArray(d.items) ? d.items.map(i => i && i.price) : [])].map(Number);
    const p = (await planos(env)).find(x => x && x.preco > 0 && precos.includes(centavos(x.preco)));
    const plano = p ? p.id : "";
    out = { status: "pago", plano, valor: (+d.amount_total || +d.amount || 0) / 100, acesso: acessoDo(env, plano, hash) };
  }
  const idade = out.status === "pago" ? 86400 : CONFERIR_CADA;
  ctx.waitUntil(caches.default.put(chave, new Response(JSON.stringify(out), { headers: { "cache-control": "max-age=" + idade } })));
  return json(200, out);
}

async function aviso(request, env, ctx, seg) {
  if (!env.DADOS || !env.UNICO_API_TOKEN || seg !== (await segredo(env))) return json(404, { erro: "não encontrado" });
  let corpo = null;
  try { corpo = await request.json(); } catch (e) {}
  const hash = corpo && (corpo.hash || corpo.id);
  if (hash && /^[A-Za-z0-9]{4,40}$/.test(hash)) {
    ctx.waitUntil((async () => {
      const reg = await env.DADOS.get(PIX + hash, { type: "json" });
      if (reg && !reg.pago) await conferir(env, hash, reg);
    })().catch(e => console.log("pix: aviso", e && e.message)));
  }
  return json(200, { ok: true });
}

export function json(status, dados) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
