// Raspadinha da Sophya: meuexclusivo.mundodesophya.com/raspadinha/ (public/exclusivo/raspadinha/).
//
// Todo mundo ganha e nunca há prêmio em dinheiro. A raspadinha paga (R$ 2 no PIX, sem a pessoa
// preencher nada) sempre entrega um conteúdo; a 1ª, grátis, entrega um desconto num plano ou um
// conteúdo de amostra. Pagar e poder sair sem nada (ou ganhar dinheiro) seria jogo de azar.
//
// Rotas (chegam como /exclusivo/api/raspadinha/..., veja src/dinamico.js):
//   GET  /api/raspadinha                o que a página mostra: preço, prêmios possíveis (sem os
//                                       links) e os depoimentos aprovados
//   POST /api/raspadinha/gratis         a 1ª grátis: sorteia e devolve o prêmio e um vale (ref)
//   POST /api/raspadinha/pix            cria o PIX da raspadinha paga (comprador fixo de src/pix.js)
//   GET  /api/raspadinha/status?h=&t=   situação do PIX; pago, sorteia uma vez só e devolve o prêmio
//   POST /api/raspadinha/resgatar       prêmio de desconto: PIX do plano já com o desconto; a
//                                       situação dele sai em /api/pix/status, como um plano comum
//   POST /api/raspadinha/depoimento     recadinho de quem raspou: espera aprovação no painel
//   POST /api/raspadinha/fidelidade     cartela completa: confere os PIX pagos (selos) e entrega o
//                                       prêmio garantido; cada selo vale uma vez só
//   /api/admin/raspadinha...            painel (/admin/raspadinha/), com a senha do /admin
//
// KV (DADOS):
//   raspadinha          configuração salva no painel (os links dos prêmios nunca vão inteiros para
//                       a página: só depois de ganhar)
//   raspadinha:dep      depoimentos aprovados (lista, o mais novo primeiro)
//   rdep:<ref>          depoimento esperando aprovação (um por raspadinha)
//   pix:<hash>          o PIX, no mesmo formato de src/pix.js, com tipo "raspadinha" e o prêmio
//   usado:<ref>         desconto já usado numa compra paga (gravado por src/pix.js)
//   selo:<hash>         raspadinha paga já usada numa cartela de fidelidade completa
//
// Cartela de fidelidade: a cada N raspadinhas pagas (padrão 5), um prêmio garantido, sem sorteio.
// Sem cadastro, a cartela fica no aparelho (a lista de raspadinhas pagas e os códigos delas); o
// Worker confere cada uma no KV. Por isso o PIX pago da raspadinha fica guardado por SELO_DIAS.

import { PIX, DIAS, pronto, centavos, comprador, unico, planos, avisoURL, passouDoLimite, atualizar, fimDoPix, json } from "./pix.js";

const CONFIG = "raspadinha";
const APROVADOS = "raspadinha:dep";
const PENDENTE = "rdep:";
const USADO = "usado:";
const PRODUTO = "raspadinha-sophya";   // id do produto na Unico Pag (criado na primeira venda)
const TITULO = "Conteúdo Digital";     // nome que aparece na compra e nos e-mails (discreto)
const GRATIS_POR_IP = 3;               // raspadinhas grátis por IP a cada 24 h (além do aparelho)
const MAX_APROVADOS = 60;
const MAX_PREMIOS = 40;
const SELO = "selo:";
const SELO_DIAS = 180 * 86400;         // quanto tempo uma raspadinha paga vale como selo

// Valendo até alguém salvar no painel: só a 1ª grátis, com descontos nos planos. A paga só aparece
// quando houver um conteúdo (link) cadastrado para ela, no painel.
export const PADRAO = {
  ativa: true,
  preco: 2,
  gratis: true,
  validadeHoras: 48,
  // Prêmio garantido a cada "meta" raspadinhas pagas. Sem link, a cartela fica escondida.
  fidelidade: { ativa: true, meta: 5, nome: "Vídeo exclusivo", descricao: "Um vídeo meu que não está em nenhum outro lugar.", link: "" },
  premios: [
    { id: "mensal-off", nome: "Plano Mensal por R$ 14,90", descricao: "Um mês de tudo liberado, com desconto.", tipo: "desconto", plano: "mensal", preco: 14.9, onde: "gratis", peso: 5, ativo: true },
    { id: "trimestral-off", nome: "Plano Trimestral por R$ 29,90", descricao: "Três meses de tudo liberado, com desconto.", tipo: "desconto", plano: "trimestral", preco: 29.9, onde: "gratis", peso: 3, ativo: true },
    { id: "vitalicio-off", nome: "Plano Vitalício por R$ 59,90", descricao: "Acesso para sempre, com desconto.", tipo: "desconto", plano: "vitalicio", preco: 59.9, onde: "gratis", peso: 1, ativo: true },
  ],
};

export async function raspadinha(request, env, ctx, rota) {
  const m = request.method;
  if (rota === "" && m === "GET") return info(request, env, ctx);
  if (!env.DADOS) return json(503, { erro: "raspadinha sem KV" });
  if (rota === "/gratis" && m === "POST") return gratis(request, env);
  if (rota === "/pix" && m === "POST") return criarPix(request, env);
  if (rota === "/status" && m === "GET") return status(request, env);
  if (rota === "/resgatar" && m === "POST") return resgatar(request, env);
  if (rota === "/depoimento" && m === "POST") return depoimento(request, env);
  if (rota === "/fidelidade" && m === "POST") return fidelidade(request, env);
  return json(404, { erro: "não encontrado" });
}

/* ---------- configuração ---------- */

export async function config(env) {
  try {
    const c = env.DADOS && (await env.DADOS.get(CONFIG, { type: "json" }));
    if (c && Array.isArray(c.premios)) return c;
  } catch (e) {}
  return PADRAO;
}

const nomePlano = p => (p && p.nome && typeof p.nome === "object" ? p.nome.pt : p && p.nome) || (p && p.id ? p.id[0].toUpperCase() + p.id.slice(1) : "");
const ehLink = v => /^https:\/\/[^\s"'<>]+$/.test(String(v || ""));
const noPote = (p, pote) => p.onde === pote || p.onde === "ambos";

// Prêmios que valem agora num pote ("gratis" ou "pago"). Conteúdo sem link e desconto num plano que
// não existe (ou que não sai mais barato) ficam de fora. Na paga, só conteúdo.
function valendo(cfg, lista, pote) {
  return (cfg.premios || []).filter(p => {
    if (!p || p.ativo === false || !noPote(p, pote) || !(+p.peso > 0)) return false;
    if (p.tipo === "pack") return ehLink(p.link);
    if (p.tipo !== "desconto" || pote === "pago") return false;
    const pl = lista.find(x => x && x.id === p.plano);
    return !!pl && +p.preco >= 1 && centavos(p.preco) < centavos(pl.preco);
  });
}

function sortear(itens) {
  const total = itens.reduce((s, p) => s + Math.floor(+p.peso), 0);
  if (!total) return null;
  let n = crypto.getRandomValues(new Uint32Array(1))[0] % total;
  for (const p of itens) { n -= Math.floor(+p.peso); if (n < 0) return p; }
  return itens[itens.length - 1];
}

// O que a pessoa recebe ao ganhar (com o link). "de" é o preço cheio do plano, para riscar.
function premioGanho(p, lista) {
  const out = { id: p.id, nome: String(p.nome || ""), descricao: String(p.descricao || ""), tipo: p.tipo };
  if (p.tipo === "pack") out.link = p.link;
  if (p.tipo === "desconto") {
    const pl = lista.find(x => x && x.id === p.plano);
    Object.assign(out, { plano: p.plano, planoNome: nomePlano(pl), preco: +p.preco, de: pl ? +pl.preco : null });
  }
  return out;
}

/* ---------- vale da raspadinha grátis (assinado, sem gravar nada no KV) ---------- */

const b64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function assinatura(env, msg) {
  const chave = "raspadinha:" + (env.UNICO_API_TOKEN || env.ADMIN_SENHA || "sem-segredo");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(chave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)))).slice(0, 24);
}

// ref = g<aleatório>.<id do prêmio>.<validade em ms>.<assinatura>
async function criarVale(env, premioId, validade) {
  const id = "g" + [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(16).padStart(2, "0")).join("");
  const msg = `${id}.${premioId}.${validade}`;
  return `${msg}.${await assinatura(env, msg)}`;
}

async function lerVale(env, ref) {
  const m = /^(g[a-f0-9]{18})\.([a-z0-9-]{1,40})\.(\d{13})\.([A-Za-z0-9_-]{24})$/.exec(String(ref || ""));
  if (!m) return null;
  if (m[4] !== (await assinatura(env, `${m[1]}.${m[2]}.${m[3]}`))) return null;
  return { id: m[1], premioId: m[2], validade: +m[3] };
}

// Quem raspou: vale da grátis ({ ref }) ou PIX pago da raspadinha ({ h, t }).
async function quemRaspou(env, corpo) {
  if (corpo.ref) {
    const v = await lerVale(env, corpo.ref);
    return v ? { ref: v.id, gratis: true, vale: v } : null;
  }
  const h = String(corpo.h || ""), t = String(corpo.t || "");
  if (!/^[A-Za-z0-9]{4,40}$/.test(h) || !t) return null;
  const reg = await env.DADOS.get(PIX + h, { type: "json" });
  if (!reg || reg.t !== t || reg.tipo !== "raspadinha" || !reg.pago || !reg.premio) return null;
  return { ref: "p" + h, gratis: false, reg };
}

/* ---------- página ---------- */

const chaveInfo = url => new Request(url.origin + url.pathname.replace(/\/+$/, ""), { method: "GET" });

async function info(request, env, ctx) {
  const url = new URL(request.url), cache = caches.default, chave = chaveInfo(url);
  const salvo = await cache.match(chave);
  if (salvo) return salvo;
  const [cfg, lista, deps] = await Promise.all([
    config(env),
    planos(env),
    env.DADOS ? env.DADOS.get(APROVADOS, { type: "json" }).catch(() => null) : null,
  ]);
  const publico = p => {
    const g = premioGanho(p, lista);
    delete g.link;
    return { ...g, onde: p.onde };
  };
  const potes = { gratis: valendo(cfg, lista, "gratis"), pago: valendo(cfg, lista, "pago") };
  const ids = new Set();
  const corpo = {
    ativa: cfg.ativa !== false,
    preco: +cfg.preco || PADRAO.preco,
    gratis: cfg.ativa !== false && cfg.gratis !== false && potes.gratis.length > 0,
    pago: cfg.ativa !== false && pronto(env) && potes.pago.length > 0,
    premios: [...potes.pago, ...potes.gratis].filter(p => !ids.has(p.id) && ids.add(p.id)).map(publico),
    depoimentos: (Array.isArray(deps) ? deps : []).slice(0, 24).map(d => ({ nome: d.nome, texto: d.texto, estrelas: d.estrelas, quando: d.quando })),
  };
  const fid = cartela(cfg);
  corpo.fidelidade = corpo.pago && fid ? { meta: fid.meta, nome: fid.nome, descricao: fid.descricao } : null;
  const res = new Response(JSON.stringify(corpo), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30", "x-content-type-options": "nosniff" },
  });
  ctx.waitUntil(cache.put(chave, res.clone()));
  const r = new Response(res.body, res);
  r.headers.set("cache-control", "no-cache");
  return r;
}

async function corpoJSON(request) {
  try { const c = await request.json(); return c && typeof c === "object" ? c : {}; } catch (e) { return {}; }
}

/* ---------- 1ª grátis ---------- */

async function gratis(request, env) {
  const [cfg, lista] = await Promise.all([config(env), planos(env)]);
  if (cfg.ativa === false || cfg.gratis === false) return json(409, { erro: "raspadinha grátis desligada" });
  const p = sortear(valendo(cfg, lista, "gratis"));
  if (!p) return json(409, { erro: "sem prêmios na raspadinha grátis" });
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (await passouDoLimite(ip, "rasp-gratis", GRATIS_POR_IP, 86400)) return json(429, { erro: "a raspadinha grátis já foi usada hoje" });
  const validade = Date.now() + (+cfg.validadeHoras || PADRAO.validadeHoras) * 36e5;
  return json(200, { ref: await criarVale(env, p.id, validade), premio: premioGanho(p, lista), validade });
}

/* ---------- raspadinha paga ---------- */

async function criarPix(request, env) {
  if (!pronto(env)) return json(503, { erro: "PIX direto não configurado" });
  const [cfg, lista] = await Promise.all([config(env), planos(env)]);
  if (cfg.ativa === false || !valendo(cfg, lista, "pago").length) return json(409, { erro: "raspadinha paga sem prêmios" });
  const corpo = await corpoJSON(request);
  const preco = +cfg.preco || PADRAO.preco;
  // A página manda o preço que mostra: se mudou no painel, a pessoa vê o novo antes de pagar.
  if (corpo.preco != null && centavos(corpo.preco) !== centavos(preco)) return json(409, { erro: "preço mudou", preco });
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (await passouDoLimite(ip)) return json(429, { erro: "muitos PIX gerados; tente de novo em alguns minutos" });
  const cliente = await comprador(env);
  if (!cliente || cliente.erro || !cliente.document) return json(503, { erro: "comprador fixo indisponível", motivo: cliente && cliente.erro });
  const r = await unico(env, "POST", "/payments", {
    payment_method: "pix",
    installments: 1,
    cart: [{ hash: PRODUTO, title: TITULO, price: centavos(preco), quantity: 1 }],
    customer: cliente,
    postback_url: await avisoURL(request, env),
    ip_address: ip || undefined,
    tracking: rastreio(corpo),
    metadata: { pagina: "raspadinha", visitor_id: curto(corpo.metadata && corpo.metadata.visitor_id) },
  });
  return pixCriado(env, r, { plano: "raspadinha", tipo: "raspadinha" }, preco, true);
}

async function status(request, env) {
  if (!pronto(env)) return json(503, { erro: "PIX direto não configurado" });
  const url = new URL(request.url);
  const hash = url.searchParams.get("h") || "", t = url.searchParams.get("t") || "";
  if (!/^[A-Za-z0-9]{4,40}$/.test(hash)) return json(404, { erro: "não encontrado" });
  let reg = await env.DADOS.get(PIX + hash, { type: "json" });
  if (!reg || reg.t !== t || reg.tipo !== "raspadinha") return json(404, { erro: "não encontrado" });
  reg = await atualizar(env, hash, reg);
  if (!reg.pago) return json(200, { status: fimDoPix(reg) ? "cancelado" : "aguardando" });
  if (!reg.premio) {
    // Sorteia uma vez e guarda junto do PIX: voltar à página mostra sempre o mesmo prêmio.
    const [cfg, lista] = await Promise.all([config(env), planos(env)]);
    const p = sortear(valendo(cfg, lista, "pago"));
    if (!p) return json(200, { status: "pago", premio: null });
    reg = { ...reg, premio: premioGanho(p, lista), sorteadoEm: Date.now() };
    // Raspadinha paga fica guardada por mais tempo: ela é um selo da cartela de fidelidade.
    await env.DADOS.put(PIX + hash, JSON.stringify(reg), { expirationTtl: SELO_DIAS });
  }
  return json(200, { status: "pago", valor: reg.valor, premio: reg.premio });
}

/* ---------- desconto ganho: PIX do plano com o desconto ---------- */

async function resgatar(request, env) {
  if (!pronto(env)) return json(503, { erro: "PIX direto não configurado" });
  const corpo = await corpoJSON(request);
  const quem = await quemRaspou(env, corpo);
  if (!quem) return json(404, { erro: "prêmio não encontrado" });
  const lista = await planos(env);
  let premio, validade;
  if (quem.gratis) {
    const cfg = await config(env);
    const p = (cfg.premios || []).find(x => x && x.id === quem.vale.premioId && x.tipo === "desconto");
    premio = p && premioGanho(p, lista);
    validade = quem.vale.validade;
  } else {
    premio = quem.reg.premio;
    validade = (quem.reg.pagoEm || 0) + PADRAO.validadeHoras * 36e5;
  }
  if (!premio || premio.tipo !== "desconto") return json(404, { erro: "prêmio não encontrado" });
  if (Date.now() > validade) return json(410, { erro: "o desconto venceu" });
  if (await env.DADOS.get(USADO + quem.ref)) return json(410, { erro: "o desconto já foi usado" });
  const pl = lista.find(x => x && x.id === premio.plano);
  const oferta = pl && String(pl.link || "").match(/^https:\/\/pay\.unicopag\.com\.br\/([A-Za-z0-9]+)/);
  if (!pl || !oferta) return json(503, { erro: "plano sem oferta na Unico Pag" });
  if (!(centavos(premio.preco) >= 100 && centavos(premio.preco) < centavos(pl.preco))) return json(409, { erro: "desconto inválido" });
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (await passouDoLimite(ip)) return json(429, { erro: "muitos PIX gerados; tente de novo em alguns minutos" });
  const cliente = await comprador(env);
  if (!cliente || cliente.erro || !cliente.document) return json(503, { erro: "comprador fixo indisponível", motivo: cliente && cliente.erro });
  const r = await unico(env, "POST", "/payments", {
    payment_method: "pix",
    installments: 1,
    // O preço com desconto vai no próprio item: a Unico Pag ignorou o desconto por "amount" (teste
    // em produção, 30/11: pediu 2990 e cobrou 3990). pixCriado confere o total antes de mostrar.
    cart: [{ hash: oferta[1], title: "Assinatura Digital", price: centavos(premio.preco), quantity: 1 }],
    customer: cliente,
    postback_url: await avisoURL(request, env),
    ip_address: ip || undefined,
    tracking: rastreio(corpo),
    metadata: { plano: pl.id, pagina: "raspadinha", cupom: quem.ref, visitor_id: curto(corpo.metadata && corpo.metadata.visitor_id) },
  });
  return pixCriado(env, r, { plano: pl.id, cupom: quem.ref }, premio.preco, true);
}

/* ---------- PIX: peças comuns ---------- */

const curto = v => (v == null ? undefined : String(v).slice(0, 200));
function rastreio(corpo) {
  const tr = corpo.tracking && typeof corpo.tracking === "object" ? corpo.tracking : {};
  return { src: curto(tr.src), utm_source: curto(tr.utm_source), utm_campaign: curto(tr.utm_campaign), utm_content: curto(tr.utm_content), utm_term: curto(tr.utm_term) };
}

// exato: o total cobrado tem que ser o preço prometido (desconto). Se a Unico Pag cobrar outro
// valor, o PIX não é mostrado (fica sem pagar e vence sozinho): ninguém paga mais do que viu.
async function pixCriado(env, r, extra, preco, exato) {
  const d = r.dados || {};
  const qr = d.pix && d.pix.pix_qr_code;
  if (r.status >= 300 || d.errors || !d.hash || !qr) {
    console.log("raspadinha: falha ao criar PIX", r.status, JSON.stringify(d).slice(0, 500));
    const motivo = [d.message, d.error, typeof d.errors === "string" ? d.errors : d.errors && Object.keys(d.errors).join(",")].filter(Boolean).join(" | ").slice(0, 200);
    return json(502, { erro: "não foi possível gerar o PIX", status: r.status, motivo });
  }
  if (exato && +d.amount_total !== centavos(preco)) {
    console.log("raspadinha: total diferente do prometido", d.hash, d.amount_total, centavos(preco));
    return json(502, { erro: "a Unico Pag não aplicou o desconto", cobrado: (+d.amount_total || 0) / 100, prometido: +preco });
  }
  const t = crypto.randomUUID();
  const valor = (+d.amount_total || centavos(preco)) / 100;
  await env.DADOS.put(PIX + d.hash, JSON.stringify({ t, valor, criado: Date.now(), pago: false, ...extra }), { expirationTtl: DIAS });
  return json(201, { hash: d.hash, t, valor, codigo: qr, qr: d.pix.pix_base64 || null, plano: extra.plano });
}

/* ---------- cartela de fidelidade ---------- */

// A cartela valendo agora, ou null (desligada ou sem prêmio com link).
function cartela(cfg) {
  const f = cfg && cfg.fidelidade;
  if (!f || f.ativa === false || !ehLink(f.link) || !String(f.nome || "").trim()) return null;
  return { meta: Math.round(+f.meta) || 5, nome: String(f.nome), descricao: String(f.descricao || ""), link: f.link };
}

async function fidelidade(request, env) {
  const cfg = await config(env);
  const f = cartela(cfg);
  if (cfg.ativa === false || !f) return json(409, { erro: "cartela de fidelidade desligada" });
  const corpo = await corpoJSON(request);
  const lista = Array.isArray(corpo.cartelas) ? corpo.cartelas.slice(0, 30) : [];
  const hashes = lista.map(x => String(x && x.h || ""));
  if (lista.length !== f.meta || new Set(hashes).size !== f.meta || hashes.some(h => !/^[A-Za-z0-9]{4,40}$/.test(h))) {
    return json(400, { erro: `mande ${f.meta} raspadinhas diferentes`, meta: f.meta });
  }
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (await passouDoLimite(ip, "rasp-fid", 10, 3600)) return json(429, { erro: "muitas tentativas; tente mais tarde" });
  // Cada selo: PIX da raspadinha, pago, com o código (t) certo e ainda não usado noutra cartela.
  const [regs, usados] = await Promise.all([
    Promise.all(hashes.map(h => env.DADOS.get(PIX + h, { type: "json" }))),
    Promise.all(hashes.map(h => env.DADOS.get(SELO + h))),
  ]);
  const invalidos = hashes.filter((h, i) => !regs[i] || regs[i].t !== String(lista[i].t || "") || regs[i].tipo !== "raspadinha" || !regs[i].pago);
  const jaUsados = hashes.filter((h, i) => usados[i]);
  if (invalidos.length || jaUsados.length) return json(409, { erro: "algumas raspadinhas não valem", invalidos, usados: jaUsados });
  const quando = Date.now();
  await Promise.all(hashes.map(h => env.DADOS.put(SELO + h, String(quando), { expirationTtl: 400 * 86400 })));
  return json(200, { premio: { id: "fidelidade", nome: f.nome, descricao: f.descricao, tipo: "pack", link: f.link }, quando });
}

/* ---------- depoimentos ---------- */

const limpo = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

async function depoimento(request, env) {
  const corpo = await corpoJSON(request);
  const quem = await quemRaspou(env, corpo);
  if (!quem) return json(403, { erro: "só quem raspou pode deixar recadinho" });
  const nome = limpo(corpo.nome, 30) || "Anônimo";
  const texto = limpo(corpo.texto, 300);
  const estrelas = Math.min(5, Math.max(1, Math.round(+corpo.estrelas || 5)));
  if (texto.length < 3) return json(400, { erro: "escreva o recadinho" });
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (await passouDoLimite(ip, "rasp-dep", 5, 3600)) return json(429, { erro: "muitos recadinhos; tente mais tarde" });
  const premio = quem.gratis ? "grátis" : (quem.reg.premio && quem.reg.premio.nome) || "";
  const quando = Date.now();
  await env.DADOS.put(PENDENTE + quem.ref, JSON.stringify({ id: quem.ref, nome, texto, estrelas, quando, origem: quem.gratis ? "gratis" : "paga", premio }), {
    expirationTtl: 60 * 86400,
    metadata: { quando },
  });
  return json(200, { ok: true });
}

/* ---------- painel (/admin/raspadinha/), já com a senha conferida em src/dinamico.js ---------- */

export async function raspadinhaAdmin(request, env, ctx, rota) {
  const m = request.method;
  if (rota === "" && m === "GET") return painelLer(env);
  if (rota === "" && m === "PUT") return painelSalvar(request, env, ctx);
  if (rota === "/depoimento" && m === "POST") return painelDepoimento(request, env, ctx);
  return json(404, { erro: "Não encontrado." });
}

async function painelLer(env) {
  const [salvo, lista, aprovados, pend] = await Promise.all([
    env.DADOS.get(CONFIG, { type: "json" }),
    planos(env),
    env.DADOS.get(APROVADOS, { type: "json" }),
    env.DADOS.list({ prefix: PENDENTE }),
  ]);
  const pendentes = (await Promise.all(pend.keys.map(k => env.DADOS.get(k.name, { type: "json" })))).filter(Boolean);
  pendentes.sort((a, b) => b.quando - a.quando);
  let comprador = null;
  if (pronto(env)) comprador = !!(env.UNICO_CLIENTE_DOC || (await env.DADOS.get("unico:me", { type: "json" }) || {}).doc);
  return json(200, {
    config: salvo && Array.isArray(salvo.premios) ? salvo : null,
    padrao: PADRAO,
    planos: lista.map(p => ({ id: p.id, nome: nomePlano(p), preco: +p.preco })),
    pendentes,
    aprovados: Array.isArray(aprovados) ? aprovados : [],
    pix: { token: !!env.UNICO_API_TOKEN, comprador },
  });
}

function validar(cfg, lista) {
  if (!cfg || typeof cfg !== "object" || !Array.isArray(cfg.premios)) return "Configuração inválida.";
  if (!(+cfg.preco >= 1 && +cfg.preco <= 50)) return "O preço da raspadinha precisa ficar entre R$ 1 e R$ 50.";
  if (!(+cfg.validadeHoras >= 1 && +cfg.validadeHoras <= 720)) return "A validade do desconto precisa ficar entre 1 e 720 horas.";
  if (cfg.premios.length > MAX_PREMIOS) return `No máximo ${MAX_PREMIOS} prêmios.`;
  const f = cfg.fidelidade;
  if (f.ativa) {
    if (!(Number.isInteger(f.meta) && f.meta >= 2 && f.meta <= 20)) return "Cartela de fidelidade: escolha de 2 a 20 raspadinhas.";
    if (f.link && !ehLink(f.link)) return "Cartela de fidelidade: o link do prêmio precisa começar com https://";
    if (f.link && (!f.nome || f.nome.length > 80)) return "Cartela de fidelidade: dê um nome ao prêmio (até 80 letras).";
    if (f.descricao.length > 200) return "Cartela de fidelidade: a descrição passa de 200 letras.";
  }
  const ids = new Set();
  for (const p of cfg.premios) {
    const nome = p && String(p.nome || "").trim();
    if (!p || !/^[a-z0-9-]{1,40}$/.test(p.id) || ids.has(p.id)) return "Prêmio com código inválido ou repetido.";
    ids.add(p.id);
    if (!nome || nome.length > 80) return "Todo prêmio precisa de um nome (até 80 letras).";
    if (String(p.descricao || "").length > 200) return `"${nome}": a descrição passa de 200 letras.`;
    if (!["gratis", "pago", "ambos"].includes(p.onde)) return `"${nome}": escolha em qual raspadinha ele sai.`;
    if (!(Number.isInteger(+p.peso) && +p.peso >= 1 && +p.peso <= 1000)) return `"${nome}": a chance precisa ser um número de 1 a 1000.`;
    if (p.tipo === "pack") {
      if (!ehLink(p.link)) return `"${nome}": o link do conteúdo precisa começar com https://`;
    } else if (p.tipo === "desconto") {
      if (p.onde !== "gratis") return `"${nome}": desconto só sai na grátis. Quem paga R$ 2 sempre leva um conteúdo.`;
      const pl = lista.find(x => x && x.id === p.plano);
      if (!pl) return `"${nome}": escolha o plano do desconto.`;
      if (!(centavos(p.preco) >= 100 && centavos(p.preco) < centavos(pl.preco))) return `"${nome}": o preço com desconto precisa ser menor que R$ ${String(pl.preco).replace(".", ",")} e pelo menos R$ 1.`;
    } else return `"${nome}": tipo de prêmio inválido.`;
  }
  return null;
}

async function painelSalvar(request, env, ctx) {
  const corpo = await corpoJSON(request);
  const c = corpo.config || {};
  const lista = await planos(env);
  const cfg = {
    ativa: c.ativa !== false,
    preco: Math.round(+c.preco * 100) / 100,
    gratis: c.gratis !== false,
    validadeHoras: Math.round(+c.validadeHoras),
    fidelidade: (f => ({
      ativa: f.ativa !== false,
      meta: Math.round(+f.meta) || PADRAO.fidelidade.meta,
      nome: String(f.nome || "").trim(),
      descricao: String(f.descricao || "").trim(),
      link: String(f.link || "").trim(),
    }))(c.fidelidade && typeof c.fidelidade === "object" ? c.fidelidade : PADRAO.fidelidade),
    premios: (Array.isArray(c.premios) ? c.premios : []).map(p => ({
      id: String(p && p.id || ""),
      nome: String(p && p.nome || "").trim(),
      descricao: String(p && p.descricao || "").trim(),
      tipo: p && p.tipo,
      ...(p && p.tipo === "pack" ? { link: String(p.link || "").trim() } : { plano: p && p.plano, preco: Math.round(+(p && p.preco) * 100) / 100 }),
      onde: p && p.onde,
      peso: Math.round(+(p && p.peso)),
      ativo: !!(p && p.ativo !== false),
    })),
  };
  const erro = validar(cfg, lista);
  if (erro) return json(400, { erro });
  await env.DADOS.put(CONFIG, JSON.stringify(cfg));
  limparCache(request, ctx);
  return json(200, { ok: true, config: cfg });
}

async function painelDepoimento(request, env, ctx) {
  const corpo = await corpoJSON(request);
  const acao = corpo.acao;
  let lista = (await env.DADOS.get(APROVADOS, { type: "json" })) || [];
  if (acao === "aprovar" || acao === "recusar") {
    const id = String(corpo.id || "");
    if (!/^[gp][A-Za-z0-9]{4,40}$/.test(id)) return json(400, { erro: "Depoimento inválido." });
    const d = await env.DADOS.get(PENDENTE + id, { type: "json" });
    if (!d) return json(404, { erro: "Esse depoimento não está mais na fila." });
    if (acao === "aprovar") {
      // Aprovar pode corrigir um erro de digitação, sem mudar o sentido do que a pessoa escreveu.
      const texto = limpo(corpo.texto != null ? corpo.texto : d.texto, 300) || d.texto;
      lista = [{ id: d.id, nome: d.nome, texto, estrelas: d.estrelas, quando: d.quando, origem: d.origem }, ...lista.filter(x => x.id !== d.id)].slice(0, MAX_APROVADOS);
      await env.DADOS.put(APROVADOS, JSON.stringify(lista));
    }
    await env.DADOS.delete(PENDENTE + id);
  } else if (acao === "remover") {
    lista = lista.filter(x => x.id !== String(corpo.id || ""));
    await env.DADOS.put(APROVADOS, JSON.stringify(lista));
  } else if (acao === "adicionar") {
    // Depoimento real recebido em outro lugar (Telegram, WhatsApp, direct).
    const texto = limpo(corpo.texto, 300);
    if (texto.length < 3) return json(400, { erro: "Escreva o depoimento." });
    const id = "m" + Date.now().toString(36);
    lista = [{ id, nome: limpo(corpo.nome, 30) || "Anônimo", texto, estrelas: Math.min(5, Math.max(1, Math.round(+corpo.estrelas || 5))), quando: Date.now(), origem: "painel" }, ...lista].slice(0, MAX_APROVADOS);
    await env.DADOS.put(APROVADOS, JSON.stringify(lista));
  } else return json(400, { erro: "Ação inválida." });
  limparCache(request, ctx);
  return json(200, { ok: true, aprovados: lista });
}

// A cópia de 30 s de GET /api/raspadinha some na hora neste local (nos outros, em até 30 s).
function limparCache(request, ctx) {
  const url = new URL(request.url);
  const base = url.pathname.replace(/\/api\/admin\/raspadinha(\/.*)?$/, "");
  ctx.waitUntil(caches.default.delete(chaveInfo(new URL(base + "/api/raspadinha", url))));
}

