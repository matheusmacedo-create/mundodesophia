// PIX direto da Meu Exclusivo: a pessoa toca em assinar e já vê o QR Code e o copia e cola, sem
// preencher nada. A cobrança é criada na API Pública da Unico Pag (POST /payments) com os dados
// fixos da empresa, e o link de acesso aparece na página quando o pagamento é confirmado.
//
//   POST /api/pix                  cria o PIX do plano: { plano, preco, tracking, metadata }
//   GET  /api/pix/status?h=&t=     situação do PIX; pago, devolve o link de acesso
//   POST /api/pix/aviso/<segredo>  aviso da Unico Pag (postback_url); o pagamento é sempre
//                                  conferido em GET /transactions/{hash} antes de liberar
//
// Secrets do Worker (Cloudflare → Workers & Pages → mundodesophia → Settings → Variables and Secrets):
//   UNICO_API_TOKEN        token da API (painel da Unico Pag → Configurações → API)
//   UNICO_CLIENTE_NOME, UNICO_CLIENTE_EMAIL, UNICO_CLIENTE_FONE, UNICO_CLIENTE_DOC
//                          dados fixos enviados como comprador em toda venda
//   ACESSO_LINK            link de acesso mostrado depois do pagamento
//                          (ACESSO_LINK_MENSAL, ACESSO_LINK_TRIMESTRAL... valem só para aquele plano)
// Sem algum deles, /api/pix responde 503 e a página segue para o checkout da Unico Pag.

const API = "https://api.cloud.unicopag.com.br/public/v1";
const PIX = "pix:";              // pix:<hash> → { t, plano, valor, criado, pago }
const DIAS = 3 * 86400;          // quanto tempo o PIX fica guardado no KV
const CONFERIR_CADA = 12;        // segundos entre duas consultas à Unico Pag do mesmo PIX
const LIMITE = 6;                // PIX criados por IP a cada 10 minutos
const CONFIG = "config";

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
  return json(404, { erro: "não encontrado" });
}

const digitos = v => String(v || "").replace(/\D/g, "");
const centavos = v => Math.round(Number(v) * 100);
const pronto = env => !!(env.DADOS && env.UNICO_API_TOKEN && env.UNICO_CLIENTE_NOME && env.UNICO_CLIENTE_EMAIL
  && digitos(env.UNICO_CLIENTE_FONE).length >= 10 && digitos(env.UNICO_CLIENTE_DOC).length >= 11 && env.ACESSO_LINK);
const acessoDo = (env, plano) => env["ACESSO_LINK_" + String(plano).toUpperCase()] || env.ACESSO_LINK;

async function unico(env, metodo, caminho, corpo) {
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

async function planos(env) {
  try {
    const cfg = await env.DADOS.get(CONFIG, { type: "json" });
    if (cfg && Array.isArray(cfg.planos) && cfg.planos.length) return cfg.planos;
  } catch (e) {}
  return PLANOS_PADRAO;
}

// Segredo do caminho do aviso: derivado do token, para ninguém adivinhar a URL.
async function segredo(env) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.UNICO_API_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("aviso-pix")));
  return [...s.slice(0, 16)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// Limite simples por IP (cópia local da Cloudflare): evita que alguém gere PIX sem parar.
async function passouDoLimite(ip) {
  const chave = new Request("https://limite.pix/" + encodeURIComponent(ip || "?"));
  const atual = await caches.default.match(chave);
  const n = atual ? +(await atual.text()) || 0 : 0;
  if (n >= LIMITE) return true;
  await caches.default.put(chave, new Response(String(n + 1), { headers: { "cache-control": "max-age=600" } }));
  return false;
}

async function criar(request, env, ctx) {
  if (!pronto(env)) return json(503, { erro: "PIX direto não configurado" });
  let corpo;
  try { corpo = await request.json(); } catch (e) { return json(400, { erro: "corpo inválido" }); }
  const lista = await planos(env);
  const p = lista.find(x => x && x.id === corpo.plano && x.preco > 0);
  if (!p) return json(400, { erro: "plano inválido" });
  if (centavos(p.preco) !== centavos(corpo.preco)) return json(409, { erro: "preço mudou" });
  const oferta = String(p.link || "").match(/^https:\/\/pay\.unicopag\.com\.br\/([A-Za-z0-9]+)/);
  if (!oferta) return json(503, { erro: "plano sem oferta na Unico Pag" });
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (await passouDoLimite(ip)) return json(429, { erro: "muitos PIX gerados; tente de novo em alguns minutos" });

  const url = new URL(request.url);
  const tr = corpo.tracking && typeof corpo.tracking === "object" ? corpo.tracking : {};
  const curto = v => (v == null ? undefined : String(v).slice(0, 200));
  const meta = corpo.metadata && typeof corpo.metadata === "object" ? corpo.metadata : {};
  const r = await unico(env, "POST", "/payments", {
    payment_method: "pix",
    installments: 1,
    cart: [{ hash: oferta[1], title: "Assinatura Digital", price: centavos(p.preco), quantity: 1 }],
    customer: {
      name: env.UNICO_CLIENTE_NOME,
      email: env.UNICO_CLIENTE_EMAIL,
      phone_number: digitos(env.UNICO_CLIENTE_FONE),
      document: digitos(env.UNICO_CLIENTE_DOC),
    },
    // Mesmo caminho da página (em produção /api/pix; na versão de teste, /exclusivo/api/pix).
    postback_url: `${url.origin}${url.pathname.replace(/\/api\/pix\/?$/, "")}/api/pix/aviso/${await segredo(env)}`,
    ip_address: ip || undefined,
    tracking: {
      src: curto(tr.src), utm_source: curto(tr.utm_source), utm_campaign: curto(tr.utm_campaign),
      utm_content: curto(tr.utm_content), utm_term: curto(tr.utm_term),
    },
    metadata: { plano: p.id, pagina: "meuexclusivo", visitor_id: curto(meta.visitor_id), fp_request_id: curto(meta.fp_request_id) },
  });
  const d = r.dados || {};
  const qr = d.pix && d.pix.pix_qr_code;
  if (r.status >= 300 || d.errors || !d.hash || !qr) {
    console.log("pix: falha ao criar", r.status, JSON.stringify(d).slice(0, 500));
    return json(502, { erro: "não foi possível gerar o PIX" });
  }
  const t = crypto.randomUUID();
  const valor = (+d.amount_total || centavos(p.preco)) / 100;
  await env.DADOS.put(PIX + d.hash, JSON.stringify({ t, plano: p.id, valor, criado: Date.now(), pago: false }), { expirationTtl: DIAS });
  return json(201, { hash: d.hash, t, valor, codigo: qr, qr: d.pix.pix_base64 || null });
}

// Confere na Unico Pag e grava no KV quando estiver pago. Devolve o registro atualizado.
async function conferir(env, hash, reg) {
  const r = await unico(env, "GET", "/transactions/" + encodeURIComponent(hash));
  const st = r.dados && r.dados.payment_status;
  if (st === "paid" && !reg.pago) {
    reg = { ...reg, pago: true, pagoEm: Date.now() };
    await env.DADOS.put(PIX + hash, JSON.stringify(reg), { expirationTtl: DIAS });
  } else if (st && st !== reg.situacao && !reg.pago) {
    reg = { ...reg, situacao: st };
  }
  return reg;
}

async function situacao(request, env, ctx) {
  if (!env.DADOS || !env.UNICO_API_TOKEN) return json(503, { erro: "PIX direto não configurado" });
  const url = new URL(request.url);
  const hash = url.searchParams.get("h") || "", t = url.searchParams.get("t") || "";
  if (!/^[A-Za-z0-9]{4,40}$/.test(hash)) return json(404, { erro: "não encontrado" });
  let reg = await env.DADOS.get(PIX + hash, { type: "json", cacheTtl: 0 });
  if (!reg || reg.t !== t) return json(404, { erro: "não encontrado" });
  if (!reg.pago) {
    // Consulta a Unico Pag no máximo a cada CONFERIR_CADA segundos por PIX (o aviso costuma chegar antes).
    const chave = new Request("https://conferido.pix/" + hash);
    if (!(await caches.default.match(chave))) {
      await caches.default.put(chave, new Response("1", { headers: { "cache-control": "max-age=" + CONFERIR_CADA } }));
      reg = await conferir(env, hash, reg);
    }
  }
  if (reg.pago) return json(200, { status: "pago", plano: reg.plano, valor: reg.valor, acesso: acessoDo(env, reg.plano) });
  const fim = ["refused", "cancelled", "refunded", "failed", "chargeback"].includes(reg.situacao);
  return json(200, { status: fim ? "cancelado" : "aguardando" });
}

async function aviso(request, env, ctx, seg) {
  if (!env.DADOS || !env.UNICO_API_TOKEN || seg !== (await segredo(env))) return json(404, { erro: "não encontrado" });
  let corpo = null;
  try { corpo = await request.json(); } catch (e) {}
  const hash = corpo && (corpo.hash || corpo.id);
  if (hash && /^[A-Za-z0-9]{4,40}$/.test(hash)) {
    ctx.waitUntil((async () => {
      const reg = await env.DADOS.get(PIX + hash, { type: "json", cacheTtl: 0 });
      if (reg && !reg.pago) await conferir(env, hash, reg);
    })().catch(e => console.log("pix: aviso", e && e.message)));
  }
  return json(200, { ok: true });
}

function json(status, dados) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}
