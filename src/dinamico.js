// Partes dinâmicas da Meu Exclusivo, usadas pelos dois jeitos de publicar (src/index.js e o
// Worker gerado por scripts/build-inline.mjs):
//
//   /ofertas.js        o conteúdo salvo no painel (KV "config"); sem nada salvo, o arquivo do repositório.
//                      /ofertas.js?padrao=1 sempre devolve o arquivo do repositório.
//   /m/<arquivo>       fotos e vídeos enviados pelo painel (guardados no KV, até 25 MB cada).
//   /api/admin/...     API do painel (/admin), protegida pela senha ADMIN_SENHA (secret do Worker).
//   /api/pix...        PIX direto, sem dados do comprador (src/pix.js).
//   /api/raspadinha... raspadinha (src/raspadinha.js); o painel dela fica em /api/admin/raspadinha.
//
// Bindings: DADOS (KV). Secret: ADMIN_SENHA.
// Os caminhos chegam já com o prefixo do site (ex.: /exclusivo/ofertas.js), como em src/index.js.

import { pix, avisarRecuperacao, visitante } from "./pix.js";

// Robôs e prévias de link não contam como visita.
const ROBO = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|curl|wget|python|headless/i;

// De onde veio a visita, sem guardar nada da pessoa: app (navegador do Instagram, do Facebook...) e aparelho,
// o site de origem e se foi uma abertura automática (o app carrega o link antes de a pessoa tocar).
function origemDaVisita(request) {
  const ua = request.headers.get("user-agent") || "";
  const app = /Instagram/i.test(ua) ? "instagram" : /FBAN|FBAV|FB_IAB|FBIOS/i.test(ua) ? "facebook" : /TikTok|musical_ly|Bytedance/i.test(ua) ? "tiktok" : "navegador";
  const aparelho = /Mobi|Android|iPhone|iPad/i.test(ua) ? "celular" : "computador";
  let ref = "";
  try { ref = new URL(request.headers.get("referer") || "").hostname.replace(/^www\./, "").slice(0, 60); } catch (e) {}
  const sinais = ["sec-purpose", "purpose", "x-purpose", "x-moz"].map(h => request.headers.get(h) || "").join(" ");
  return { origem: app + "/" + aparelho, ref: ref || null, prefetch: /prefetch|preview|prerender/i.test(sinais) };
}
import { raspadinha, raspadinhaAdmin } from "./raspadinha.js";

const PRE = "/exclusivo";
const CONFIG = "config";
const HIST = "hist:";      // versões anteriores do conteúdo: hist:<data em ms, 13 dígitos>
const ARQ = "arq:";        // arquivos enviados: arq:<ano>/<mês>/<aleatório>.<ext>
const FALHA = "falha:";    // tentativas de senha erradas por IP (some em 15 min)
const MAX_HIST = 30;
const MAX_ARQ = 25 * 1024 * 1024 - 1024; // limite de um valor no KV
const SESSAO = 7 * 86400;  // segundos
const TIPOS = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov",
};

// Etapas que a página pode mandar: 18+, prévia grátis, stories, prévia bloqueada, viu os planos, tocou em
// assinar, foi para o checkout, saiu enquanto o PIX era gerado, falha ao gerar (falha_<status> ou falha_rede),
// QR que não abriu e copiou o código. A mesma lista está em recuperacao-pix/src/index.js.
const ETAPA = /^(18|assinar|previa|stories|bloqueada|planos|checkout|saiu_gerando|qr_falhou|copiou|falha_[a-z0-9]{1,8})$/;

export async function dinamico(request, env, ctx, path) {
  if (!path.startsWith(PRE + "/")) return null;
  const sub = path.slice(PRE.length);
  // Uma visita por pessoa por dia na Meu Exclusivo (contagem própria do funil; veja src/pix.js).
  if (request.method === "GET" && (sub === "/" || sub === "/index.html") && !ROBO.test(request.headers.get("user-agent") || "")) {
    ctx.waitUntil(visitante(request).then(v => avisarRecuperacao(env, "visita", { visitante: v, ...origemDaVisita(request) })));
  }
  // Etapas do funil mandadas pela página (lista e significado em recuperacao-pix/LEIA-ME.md).
  if (sub === "/api/funil" && request.method === "POST") {
    let etapa = "";
    try { etapa = String((await request.json()).etapa || ""); } catch (e) {}
    if (ETAPA.test(etapa) && !ROBO.test(request.headers.get("user-agent") || "")) {
      ctx.waitUntil(visitante(request).then(v => avisarRecuperacao(env, "evento", { visitante: v, etapa })));
    }
    return new Response(null, { status: 204 });
  }
  if (sub === "/ofertas.js") return ofertas(request, env, ctx);
  if (sub.startsWith("/m/")) return midia(request, env, ctx, sub.slice(3));
  if (sub.startsWith("/api/admin/")) return api(request, env, ctx, sub.slice("/api/admin/".length));
  if (sub === "/api/pix" || sub.startsWith("/api/pix/")) return pix(request, env, ctx, sub.slice("/api/pix".length));
  if (sub === "/api/raspadinha" || sub.startsWith("/api/raspadinha/")) return raspadinha(request, env, ctx, sub.slice("/api/raspadinha".length));
  return null;
}

/* ---------- ofertas.js ---------- */

// Cópia guardada em cada local da Cloudflare por 30 s, para não ler o KV a cada visita.
const chaveOfertas = url => new Request(url.origin + url.pathname, { method: "GET" });

async function ofertas(request, env, ctx) {
  const url = new URL(request.url);
  if (!env.DADOS || request.method !== "GET" || url.searchParams.has("padrao")) return null;
  const cache = caches.default, chave = chaveOfertas(url);
  // O navegador sempre pede de novo (no-cache): quem acabou de salvar no painel vê a mudança na hora.
  const paraVisitante = r => { const c = new Response(r.body, r); c.headers.set("cache-control", "no-cache"); return c; };
  const salvo = await cache.match(chave);
  if (salvo) return paraVisitante(salvo);
  const cfg = await env.DADOS.get(CONFIG);
  if (!cfg) return null; // nada salvo no painel: vale o arquivo do repositório
  const res = new Response(`/* Conteúdo salvo no painel (/admin). O padrão do repositório: ofertas.js?padrao=1 */\nwindow.OFERTAS = ${cfg};\n`, {
    headers: {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "public, max-age=30",
      "x-content-type-options": "nosniff",
    },
  });
  ctx.waitUntil(cache.put(chave, res.clone()));
  return paraVisitante(res);
}

/* ---------- arquivos enviados (/m/...) ---------- */

const chaveValida = k => /^[0-9]{4}\/[0-9]{2}\/[a-f0-9]{24}\.[a-z0-9]{2,4}$/.test(k);

async function midia(request, env, ctx, chave) {
  if (request.method !== "GET" && request.method !== "HEAD") return texto(405, "Method Not Allowed");
  if (!env.DADOS || !chaveValida(chave)) return texto(404, "Not Found");
  const { value, metadata } = await env.DADOS.getWithMetadata(ARQ + chave, { type: "stream", cacheTtl: 86400 });
  if (!value || !metadata) return texto(404, "Not Found");
  const total = +metadata.n || 0;
  const headers = new Headers({
    "content-type": metadata.t || "application/octet-stream",
    "cache-control": "public, max-age=31536000, immutable", // o nome do arquivo nunca é reaproveitado
    "accept-ranges": "bytes",
    "etag": `"${chave.split("/").pop()}"`,
    "x-content-type-options": "nosniff",
  });
  if (request.headers.get("if-none-match") === headers.get("etag")) {
    value.cancel();
    return new Response(null, { status: 304, headers });
  }
  // Pedaços (Range): o Safari só toca vídeo assim.
  const faixa = lerFaixa(request.headers.get("range"), total);
  if (faixa === false) {
    value.cancel();
    headers.set("content-range", `bytes */${total}`);
    return new Response(null, { status: 416, headers });
  }
  if (request.method === "HEAD") value.cancel();
  if (faixa) {
    const [ini, fim] = faixa;
    headers.set("content-range", `bytes ${ini}-${fim}/${total}`);
    headers.set("content-length", String(fim - ini + 1));
    return new Response(request.method === "HEAD" ? null : value.pipeThrough(fatia(ini, fim)), { status: 206, headers });
  }
  headers.set("content-length", String(total));
  return new Response(request.method === "HEAD" ? null : value, { headers });
}

// null = arquivo inteiro; false = pedaço impossível; [ini, fim] = pedaço (inclusive).
function lerFaixa(h, total) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h || "").trim());
  if (!m || (!m[1] && !m[2]) || !total) return null;
  let ini, fim;
  if (!m[1]) { ini = Math.max(total - +m[2], 0); fim = total - 1; }
  else { ini = +m[1]; fim = m[2] ? Math.min(+m[2], total - 1) : total - 1; }
  return ini > fim || ini >= total ? false : [ini, fim];
}

// Deixa passar só os bytes de ini a fim, sem carregar o arquivo inteiro na memória.
function fatia(ini, fim) {
  let pos = 0;
  return new TransformStream({
    transform(bloco, ctl) {
      const a = pos, b = pos + bloco.byteLength;
      pos = b;
      if (b <= ini || a > fim) return;
      ctl.enqueue(bloco.subarray(Math.max(ini - a, 0), Math.min(fim + 1 - a, bloco.byteLength)));
    },
  });
}

/* ---------- API do painel ---------- */

async function api(request, env, ctx, rota) {
  if (!env.DADOS) return json(503, { erro: "O painel ainda não tem onde guardar os dados (KV DADOS)." });
  if (!env.ADMIN_SENHA) return json(503, { erro: "A senha do painel ainda não foi configurada (ADMIN_SENHA)." });
  // Só o próprio painel chama a API: o cabeçalho x-admin não pode ser mandado por outro site sem
  // permissão (CORS), e o cookie é SameSite=Strict.
  const url = new URL(request.url), origem = request.headers.get("origin");
  if (request.headers.get("x-admin") !== "1" || (origem && origem !== url.origin)) return json(403, { erro: "Pedido recusado." });

  const m = request.method;
  if (rota === "login" && m === "POST") return login(request, env);
  if (rota === "sair" && m === "POST") return json(200, { ok: true }, { "set-cookie": cookie("", 0) });
  if (!(await logado(request, env))) return json(401, { erro: "Entre com a senha." });

  if (rota === "config" && m === "GET") {
    const r = await env.DADOS.getWithMetadata(CONFIG);
    return json(200, { config: r.value ? JSON.parse(r.value) : null, versao: (r.metadata && r.metadata.v) || null });
  }
  if (rota === "config" && m === "PUT") return salvar(request, env, ctx);
  if (rota === "historico" && m === "GET") return historico(env);
  if (rota === "restaurar" && m === "POST") return restaurar(request, env, ctx);
  if (rota === "upload" && m === "POST") return upload(request, env);
  if (rota === "limpar" && m === "POST") return limpar(env);
  if (rota === "raspadinha" || rota.startsWith("raspadinha/")) return raspadinhaAdmin(request, env, ctx, rota.slice("raspadinha".length));
  return json(404, { erro: "Não encontrado." });
}

async function login(request, env) {
  const ip = request.headers.get("cf-connecting-ip") || "local";
  const chave = FALHA + ip;
  const falhas = +(await env.DADOS.get(chave)) || 0;
  if (falhas >= 8) return json(429, { erro: "Muitas tentativas erradas. Espere 15 minutos." });
  let senha = "";
  try { senha = String((await request.json()).senha || ""); } catch (e) {}
  if (!(await iguais(senha, env.ADMIN_SENHA))) {
    await env.DADOS.put(chave, String(falhas + 1), { expirationTtl: 900 });
    await new Promise(ok => setTimeout(ok, 700));
    return json(401, { erro: "Senha errada." });
  }
  if (falhas) await env.DADOS.delete(chave);
  const exp = String(Date.now() + SESSAO * 1000);
  return json(200, { ok: true }, { "set-cookie": cookie(`${exp}.${await assinar(env, exp)}`, SESSAO) });
}

const cookie = (v, idade) => `ms_admin=${v}; Path=/; Max-Age=${idade}; HttpOnly; Secure; SameSite=Strict`;

async function logado(request, env) {
  const m = /(?:^|;\s*)ms_admin=(\d{13})\.([A-Za-z0-9_-]+)/.exec(request.headers.get("cookie") || "");
  if (!m || +m[1] < Date.now()) return false;
  return iguais(m[2], await assinar(env, m[1]));
}

// A chave da assinatura vem da senha: trocar a senha derruba todas as sessões abertas.
async function assinar(env, msg) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode("ms-admin:" + env.ADMIN_SENHA), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Comparação em tempo constante (compara os resumos SHA-256, que têm sempre o mesmo tamanho).
async function iguais(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest("SHA-256", enc.encode(String(s)))));
  return crypto.subtle.timingSafeEqual(x, y);
}

// Recusa conteúdo quebrado e links que rodariam código na página (javascript:, data:...).
function validar(cfg) {
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return "Conteúdo inválido.";
  if (!Array.isArray(cfg.planos) || !cfg.planos.length) return "Precisa ter pelo menos um plano.";
  const ids = new Set();
  for (const p of cfg.planos) {
    if (!p || !p.id || !(p.preco > 0)) return "Todo plano precisa de código e preço.";
    if (ids.has(p.id)) return `Dois planos com o mesmo código: ${p.id}.`;
    ids.add(p.id);
  }
  let ruim = null;
  (function andar(v) {
    if (ruim) return;
    if (typeof v === "string") { if (/^\s*(javascript|data|vbscript):/i.test(v)) ruim = v; return; }
    if (v && typeof v === "object") Object.values(v).forEach(andar);
  })(cfg);
  if (ruim) return `Link não permitido: ${ruim.slice(0, 60)}`;
  return null;
}

async function guardarVersaoAtual(env) {
  const atual = await env.DADOS.getWithMetadata(CONFIG);
  if (!atual.value) return;
  const v = (atual.metadata && atual.metadata.v) || Date.now();
  await env.DADOS.put(HIST + String(v).padStart(13, "0"), atual.value, { metadata: { v, tam: atual.value.length } });
  // Guarda só as últimas MAX_HIST versões.
  const { keys } = await env.DADOS.list({ prefix: HIST });
  const velhas = keys.map(k => k.name).sort().slice(0, Math.max(keys.length - MAX_HIST, 0));
  await Promise.all(velhas.map(k => env.DADOS.delete(k)));
}

async function gravar(env, ctx, request, texto) {
  await guardarVersaoAtual(env);
  const v = Date.now();
  await env.DADOS.put(CONFIG, texto, { metadata: { v } });
  // A cópia de 30 s deste local some na hora (nos outros locais, em até 30 s).
  ctx.waitUntil(caches.default.delete(chaveOfertas(new URL(PRE + "/ofertas.js", request.url))));
  ctx.waitUntil(caches.default.delete(chaveOfertas(new URL("/ofertas.js", request.url))));
  return v;
}

async function salvar(request, env, ctx) {
  let corpo;
  try { corpo = await request.json(); } catch (e) { return json(400, { erro: "Conteúdo inválido." }); }
  const erro = validar(corpo.config);
  if (erro) return json(400, { erro });
  const texto = JSON.stringify(corpo.config);
  if (texto.length > 400000) return json(400, { erro: "Conteúdo grande demais." });
  // Se outra pessoa salvou depois que este painel abriu, avisa em vez de apagar o trabalho dela.
  const atual = await env.DADOS.getWithMetadata(CONFIG);
  const v = (atual.metadata && atual.metadata.v) || null;
  if (!corpo.forcar && v && v !== corpo.base) return json(409, { erro: "Alguém salvou outra versão depois que você abriu o painel.", versao: v });
  return json(200, { versao: await gravar(env, ctx, request, texto) });
}

async function historico(env) {
  const { keys } = await env.DADOS.list({ prefix: HIST });
  const lista = keys.map(k => ({ id: k.name.slice(HIST.length), v: (k.metadata && k.metadata.v) || +k.name.slice(HIST.length), tam: k.metadata && k.metadata.tam }));
  lista.sort((a, b) => b.v - a.v);
  return json(200, { versoes: lista });
}

async function restaurar(request, env, ctx) {
  let id = "";
  try { id = String((await request.json()).id || ""); } catch (e) {}
  if (!/^\d{13}$/.test(id)) return json(400, { erro: "Versão inválida." });
  const texto = await env.DADOS.get(HIST + id);
  if (!texto) return json(404, { erro: "Essa versão não existe mais." });
  return json(200, { versao: await gravar(env, ctx, request, texto) });
}

async function upload(request, env) {
  const tipo = String(request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const ext = TIPOS[tipo];
  if (!ext) return json(415, { erro: "Tipo de arquivo não aceito. Use JPG, PNG, WEBP, GIF, MP4, WEBM ou MOV." });
  const tam = +request.headers.get("content-length") || 0;
  if (tam > MAX_ARQ) return json(413, { erro: "Arquivo grande demais: o limite é 25 MB." });
  const dados = await request.arrayBuffer();
  if (!dados.byteLength) return json(400, { erro: "Arquivo vazio." });
  if (dados.byteLength > MAX_ARQ) return json(413, { erro: "Arquivo grande demais: o limite é 25 MB." });
  const agora = new Date();
  const rnd = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, "0")).join("");
  const chave = `${agora.getUTCFullYear()}/${String(agora.getUTCMonth() + 1).padStart(2, "0")}/${rnd}.${ext}`;
  await env.DADOS.put(ARQ + chave, dados, { metadata: { t: tipo, n: dados.byteLength, d: agora.getTime() } });
  return json(200, { url: "m/" + chave, tamanho: dados.byteLength });
}

// Apaga arquivos que nenhuma versão (atual ou do histórico) nem prêmio da raspadinha usa. Arquivos
// enviados há menos de um dia ficam, para não apagar o que alguém acabou de enviar e ainda não salvou.
async function limpar(env) {
  const usados = new Set();
  const marcar = t => { for (const m of String(t || "").matchAll(/m\/(\d{4}\/\d{2}\/[a-f0-9]{24}\.[a-z0-9]{2,4})/g)) usados.add(m[1]); };
  marcar(await env.DADOS.get(CONFIG));
  marcar(await env.DADOS.get("raspadinha")); // arquivos dos prêmios da raspadinha (src/raspadinha.js)
  const { keys: hist } = await env.DADOS.list({ prefix: HIST });
  for (const k of hist) marcar(await env.DADOS.get(k.name));
  const limite = Date.now() - 864e5;
  let cursor, apagados = 0, bytes = 0;
  do {
    const r = await env.DADOS.list({ prefix: ARQ, cursor });
    for (const k of r.keys) {
      const chave = k.name.slice(ARQ.length), md = k.metadata || {};
      if (usados.has(chave) || !(md.d < limite)) continue;
      await env.DADOS.delete(k.name);
      apagados++;
      bytes += +md.n || 0;
    }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return json(200, { apagados, bytes });
}

/* ---------- respostas ---------- */

function json(status, dados, extra) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...(extra || {}) },
  });
}

function texto(status, msg) {
  return new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}
