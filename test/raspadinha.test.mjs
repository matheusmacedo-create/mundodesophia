// Testes da raspadinha (src/raspadinha.js) e do PIX direto que ela usa (src/pix.js).
// Rodar da raiz do repositório: node --test test/
// Sem dependências e sem rede: KV, cache da Cloudflare e API da Unico Pag são dublês em memória.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

// Extensão da Cloudflare que o Node não tem (usada no login do painel, src/dinamico.js).
if (!crypto.subtle.timingSafeEqual) {
  crypto.subtle.timingSafeEqual = (a, b) => {
    const x = new Uint8Array(a), y = new Uint8Array(b);
    return x.length === y.length && x.every((v, i) => v === y[i]);
  };
}

const BASE = "https://meuexclusivo.mundodesophya.com";
const SENHA = "senha-de-teste";

// ---------------------------------------------------------------- dublês

function criarKV() {
  const dados = new Map();
  return {
    dados,
    async get(k, o) {
      const v = dados.get(k);
      if (!v) return null;
      const tipo = typeof o === "string" ? o : o && o.type;
      return tipo === "json" ? JSON.parse(v.valor) : v.valor;
    },
    async getWithMetadata(k) { const v = dados.get(k); return { value: v ? v.valor : null, metadata: v ? v.metadata : null }; },
    async put(k, valor, o) { dados.set(k, { valor: typeof valor === "string" ? valor : String(valor), metadata: (o && o.metadata) || null, ttl: (o && o.expirationTtl) || null }); },
    async delete(k) { dados.delete(k); },
    async list({ prefix = "" } = {}) {
      return { keys: [...dados.keys()].filter(k => k.startsWith(prefix)).sort().map(name => ({ name, metadata: dados.get(name).metadata })), list_complete: true };
    },
  };
}

function criarCache() {
  const m = new Map();
  return {
    async match(req) { const e = m.get(req.url); return e && e.ate > Date.now() ? e.res.clone() : undefined; },
    async put(req, res) {
      const idade = +((res.headers.get("cache-control") || "").match(/max-age=(\d+)/) || [])[1] || 0;
      m.set(req.url, { res: res.clone(), ate: Date.now() + idade * 1000 });
    },
    async delete(req) { return m.delete(req.url); },
    limpar() { m.clear(); },
  };
}

// API Pública da Unico Pag falsa: guarda os pagamentos criados e deixa o teste marcar como pago.
function criarUnico() {
  const pagamentos = new Map();
  let n = 0;
  const precoDaOferta = {}; // hash da oferta → preço que a Unico Pag usaria no lugar do enviado
  async function responder(url, init) {
    const u = new URL(url);
    const caminho = u.pathname.replace("/public/v1", "");
    const metodo = (init && init.method) || "GET";
    const corpo = init && init.body ? JSON.parse(init.body) : null;
    if (caminho === "/me") return Response.json({ user: { email: "loja@exemplo.com" }, document: "" });
    if (caminho === "/payments" && metodo === "POST") {
      const hash = "tx" + ++n + "abc";
      // Como a Unico Pag real (teste de 30/11): o desconto por "amount" é ignorado.
      const subtotal = corpo.cart.reduce((s, i) => s + (precoDaOferta[i.hash] || i.price) * i.quantity, 0);
      const total = subtotal;
      pagamentos.set(hash, { corpo, status: "waiting_payment" });
      return Response.json({ hash, payment_status: "waiting_payment", amount: subtotal, amount_total: total, pix: { pix_qr_code: "00020126PIX" + hash, pix_base64: "iVBORw0KGgo=" } }, { status: 201 });
    }
    const m = /^\/transactions\/(\w+)$/.exec(caminho);
    if (m && pagamentos.has(m[1])) return Response.json({ hash: m[1], payment_status: pagamentos.get(m[1]).status });
    return Response.json({ error: "não encontrado" }, { status: 404 });
  }
  return { pagamentos, responder, precoDaOferta, pagar: h => { pagamentos.get(h).status = "paid"; } };
}

let env, cache, unico, pend;
beforeEach(() => {
  cache = criarCache();
  globalThis.caches = { default: cache };
  unico = criarUnico();
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.cloud.unicopag.com.br/")) return unico.responder(String(url), init);
    throw new Error("rede desligada nos testes: " + url);
  };
  env = {
    DADOS: criarKV(),
    UNICO_API_TOKEN: "token-de-teste",
    UNICO_CLIENTE_DOC: "12345678909",
    ADMIN_SENHA: SENHA,
    ASSETS: { fetch: async () => new Response("arquivo estático") },
  };
  pend = [];
});

async function chamar(caminho, { method = "GET", corpo, ip = "1.1.1.1", headers = {} } = {}) {
  const init = { method, headers: { "cf-connecting-ip": ip, ...headers } };
  if (corpo !== undefined) { init.body = JSON.stringify(corpo); init.headers["content-type"] = "application/json"; }
  const ctx = { waitUntil: p => pend.push(p) };
  const r = await worker.fetch(new Request(BASE + caminho, init), env, ctx);
  await Promise.all(pend.splice(0));
  let dados = null;
  try { dados = await r.clone().json(); } catch (e) {}
  return { status: r.status, dados, headers: r.headers };
}

async function entrarNoPainel() {
  const r = await chamar("/api/admin/login", { method: "POST", corpo: { senha: SENHA }, headers: { "x-admin": "1", origin: BASE } });
  assert.equal(r.status, 200);
  return r.headers.get("set-cookie").split(";")[0];
}
async function painel(caminho, { method = "GET", corpo, cookie } = {}) {
  return chamar("/api/admin/" + caminho, { method, corpo, headers: { "x-admin": "1", origin: BASE, cookie } });
}

const PACK = { id: "pack-1", nome: "Pack com 5 fotos", descricao: "", tipo: "pack", link: "https://exemplo.com/pack-secreto", onde: "pago", peso: 1, ativo: true };
async function configurarComPack(extra = {}) {
  const cookie = await entrarNoPainel();
  const { dados } = await painel("raspadinha", { cookie });
  const cfg = { ...dados.padrao, ...extra, premios: [...dados.padrao.premios, PACK] };
  const r = await painel("raspadinha", { method: "PUT", corpo: { config: cfg }, cookie });
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  cache.limpar();
  return cookie;
}

// ---------------------------------------------------------------- testes

describe("página", () => {
  test("sem nada salvo: só a grátis, com descontos e sem links", async () => {
    const r = await chamar("/api/raspadinha");
    assert.equal(r.status, 200);
    assert.equal(r.dados.gratis, true);
    assert.equal(r.dados.pago, false, "sem conteúdo cadastrado a paga fica escondida");
    assert.equal(r.dados.preco, 2);
    assert.equal(r.dados.premios.length, 3);
    for (const p of r.dados.premios) {
      assert.equal(p.tipo, "desconto");
      assert.ok(p.preco < p.de, "desconto mais barato que o plano");
      assert.equal(p.link, undefined);
    }
    assert.deepEqual(r.dados.depoimentos, []);
  });

  test("com um conteúdo salvo, a paga aparece e o link continua escondido", async () => {
    await configurarComPack();
    const r = await chamar("/api/raspadinha");
    assert.equal(r.dados.pago, true);
    const pack = r.dados.premios.find(p => p.id === "pack-1");
    assert.ok(pack);
    assert.equal(pack.link, undefined);
    assert.ok(!JSON.stringify(r.dados).includes("pack-secreto"));
  });

  test("sem o token da Unico Pag a paga fica escondida", async () => {
    await configurarComPack();
    delete env.UNICO_API_TOKEN;
    const r = await chamar("/api/raspadinha");
    assert.equal(r.dados.pago, false);
  });
});

describe("1ª grátis", () => {
  test("sorteia um desconto e limita a 3 por IP por dia", async () => {
    const r = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    assert.equal(r.status, 200);
    assert.match(r.dados.ref, /^g[a-f0-9]{18}\.[a-z0-9-]+\.\d{13}\.[A-Za-z0-9_-]{24}$/);
    assert.equal(r.dados.premio.tipo, "desconto");
    assert.ok(r.dados.premio.de > r.dados.premio.preco);
    assert.ok(r.dados.validade > Date.now());
    await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    const quarta = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    assert.equal(quarta.status, 429);
    const outroIP = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {}, ip: "2.2.2.2" });
    assert.equal(outroIP.status, 200);
  });

  test("desligada no painel: 409", async () => {
    await configurarComPack({ gratis: false });
    const r = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    assert.equal(r.status, 409);
  });
});

describe("raspadinha paga", () => {
  test("cria o PIX de R$ 2 com o produto da raspadinha e o comprador fixo", async () => {
    await configurarComPack();
    const r = await chamar("/api/raspadinha/pix", { method: "POST", corpo: { preco: 2, tracking: { utm_source: "instagram" } } });
    assert.equal(r.status, 201, JSON.stringify(r.dados));
    assert.ok(r.dados.hash && r.dados.t && r.dados.codigo);
    assert.equal(r.dados.valor, 2);
    const { corpo } = unico.pagamentos.get(r.dados.hash);
    assert.deepEqual(corpo.cart, [{ hash: "raspadinha-sophya", title: "Conteúdo Digital", price: 200, quantity: 1 }]);
    assert.equal(corpo.customer.document, "12345678909");
    assert.equal(corpo.tracking.utm_source, "instagram");
    assert.match(corpo.postback_url, /^https:\/\/meuexclusivo\.mundodesophya\.com\/api\/pix\/aviso\/[a-f0-9]{32}$/);
    const reg = JSON.parse(env.DADOS.dados.get("pix:" + r.dados.hash).valor);
    assert.equal(reg.tipo, "raspadinha");
  });

  test("sem conteúdo cadastrado não gera PIX", async () => {
    const r = await chamar("/api/raspadinha/pix", { method: "POST", corpo: { preco: 2 } });
    assert.equal(r.status, 409);
    assert.equal(unico.pagamentos.size, 0);
  });

  test("preço diferente do que a página mostrou: 409 com o preço novo", async () => {
    await configurarComPack({ preco: 3 });
    const r = await chamar("/api/raspadinha/pix", { method: "POST", corpo: { preco: 2 } });
    assert.equal(r.status, 409);
    assert.equal(r.dados.preco, 3);
  });

  test("pago: sorteia uma vez só e devolve o conteúdo com o link", async () => {
    await configurarComPack();
    const { dados: px } = await chamar("/api/raspadinha/pix", { method: "POST", corpo: { preco: 2 } });
    const q = `/api/raspadinha/status?h=${px.hash}&t=${px.t}`;
    assert.equal((await chamar(q)).dados.status, "aguardando");
    unico.pagar(px.hash);
    // aviso da Unico Pag no caminho secreto: confere na API e grava como pago
    const reg0 = JSON.parse(env.DADOS.dados.get("pix:" + px.hash).valor);
    assert.equal(reg0.pago, false);
    const aviso = unico.pagamentos.get(px.hash).corpo.postback_url.replace(BASE, "");
    await chamar(aviso, { method: "POST", corpo: { hash: px.hash } });
    const r = await chamar(q);
    assert.equal(r.dados.status, "pago");
    assert.equal(r.dados.premio.tipo, "pack");
    assert.equal(r.dados.premio.link, PACK.link);
    const de_novo = await chamar(q);
    assert.deepEqual(de_novo.dados.premio, r.dados.premio);
    // t errado não vê nada
    assert.equal((await chamar(`/api/raspadinha/status?h=${px.hash}&t=errado`)).status, 404);
  });

  test("PIX da raspadinha não devolve link de acesso de plano em /api/pix/status", async () => {
    await configurarComPack();
    const { dados: px } = await chamar("/api/raspadinha/pix", { method: "POST", corpo: { preco: 2 } });
    unico.pagar(px.hash);
    const r = await chamar(`/api/pix/status?h=${px.hash}&t=${px.t}`);
    assert.equal(r.dados.status, "pago");
    assert.equal(r.dados.acesso, undefined);
  });
});

describe("desconto ganho", () => {
  test("cria o PIX do plano com o desconto e vale uma vez só", async () => {
    const { dados: g } = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    const r = await chamar("/api/raspadinha/resgatar", { method: "POST", corpo: { ref: g.ref } });
    assert.equal(r.status, 201, JSON.stringify(r.dados));
    assert.equal(r.dados.valor, g.premio.preco);
    assert.equal(r.dados.plano, g.premio.plano);
    const { corpo } = unico.pagamentos.get(r.dados.hash);
    assert.equal(corpo.cart[0].price, Math.round(g.premio.preco * 100), "preço com desconto no item");
    assert.match(corpo.cart[0].hash, /^[a-z0-9]{10}$/, "oferta do plano na Unico Pag");
    // pago: a página do plano recebe o acesso, como uma assinatura comum
    unico.pagar(r.dados.hash);
    const st = await chamar(`/api/pix/status?h=${r.dados.hash}&t=${r.dados.t}`);
    assert.equal(st.dados.status, "pago");
    assert.match(st.dados.acesso, /^https:\/\/telegram\.me\/mundodesophya_bot\?start=pago_/);
    const de_novo = await chamar("/api/raspadinha/resgatar", { method: "POST", corpo: { ref: g.ref } });
    assert.equal(de_novo.status, 410);
  });

  test("se a Unico Pag cobrar outro valor, o PIX não aparece", async () => {
    const { dados: g } = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    const ofertas = { mensal: "9vojh2ujyf", trimestral: "fwfaray9lc", vitalicio: "m4w6jm378v" };
    unico.precoDaOferta[ofertas[g.premio.plano]] = Math.round(g.premio.de * 100);
    const r = await chamar("/api/raspadinha/resgatar", { method: "POST", corpo: { ref: g.ref } });
    assert.equal(r.status, 502);
    assert.equal(r.dados.cobrado, g.premio.de);
    assert.equal(r.dados.codigo, undefined, "sem código PIX para pagar");
  });

  test("vale adulterado ou vencido não vale", async () => {
    const { dados: g } = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    const partes = g.ref.split(".");
    const outroPremio = [partes[0], "vitalicio-off", partes[2], partes[3]].join(".");
    if (partes[1] !== "vitalicio-off") assert.equal((await chamar("/api/raspadinha/resgatar", { method: "POST", corpo: { ref: outroPremio } })).status, 404);
    const maisTempo = [partes[0], partes[1], String(+partes[2] + 1e9), partes[3]].join(".");
    assert.equal((await chamar("/api/raspadinha/resgatar", { method: "POST", corpo: { ref: maisTempo } })).status, 404);
    assert.equal((await chamar("/api/raspadinha/resgatar", { method: "POST", corpo: { ref: "lixo" } })).status, 404);
  });
});

describe("depoimentos", () => {
  test("só quem raspou envia; aparece depois de aprovado no painel", async () => {
    assert.equal((await chamar("/api/raspadinha/depoimento", { method: "POST", corpo: { texto: "oi" } })).status, 403);
    const { dados: g } = await chamar("/api/raspadinha/gratis", { method: "POST", corpo: {} });
    const r = await chamar("/api/raspadinha/depoimento", { method: "POST", corpo: { ref: g.ref, nome: "Rafa <b>", texto: "Amei a raspadinha", estrelas: 5 } });
    assert.equal(r.status, 200);
    assert.deepEqual((await chamar("/api/raspadinha")).dados.depoimentos, [], "pendente não aparece");
    const cookie = await entrarNoPainel();
    const p = await painel("raspadinha", { cookie });
    assert.equal(p.dados.pendentes.length, 1);
    assert.equal(p.dados.pendentes[0].nome, "Rafa b", "sem < >");
    const ok = await painel("raspadinha/depoimento", { method: "POST", corpo: { acao: "aprovar", id: p.dados.pendentes[0].id, texto: "Amei a raspadinha!" }, cookie });
    assert.equal(ok.status, 200);
    cache.limpar();
    const pag = await chamar("/api/raspadinha");
    assert.equal(pag.dados.depoimentos.length, 1);
    assert.equal(pag.dados.depoimentos[0].texto, "Amei a raspadinha!");
    assert.equal((await painel("raspadinha", { cookie })).dados.pendentes.length, 0);
  });

  test("painel sem login: 401", async () => {
    const r = await painel("raspadinha", {});
    assert.equal(r.status, 401);
  });
});

describe("painel: validação", () => {
  async function salvar(premios) {
    const cookie = await entrarNoPainel();
    const { dados } = await painel("raspadinha", { cookie });
    return painel("raspadinha", { method: "PUT", corpo: { config: { ...dados.padrao, premios } }, cookie });
  }
  test("desconto não pode sair na paga", async () => {
    const r = await salvar([{ ...PACK }, { id: "d", nome: "Mensal", tipo: "desconto", plano: "mensal", preco: 10, onde: "pago", peso: 1, ativo: true }]);
    assert.equal(r.status, 400);
    assert.match(r.dados.erro, /só sai na grátis/);
  });
  test("conteúdo precisa de link https", async () => {
    const r = await salvar([{ ...PACK, link: "javascript:alert(1)" }]);
    assert.equal(r.status, 400);
  });
  test("desconto precisa ser mais barato que o plano", async () => {
    const r = await salvar([{ id: "d", nome: "Mensal", tipo: "desconto", plano: "mensal", preco: 19.9, onde: "gratis", peso: 1, ativo: true }]);
    assert.equal(r.status, 400);
  });
});

describe("PIX dos planos continua igual", () => {
  test("cria o PIX do plano com o aviso no mesmo caminho", async () => {
    const r = await chamar("/api/pix", { method: "POST", corpo: { plano: "mensal", preco: 19.9 } });
    assert.equal(r.status, 201, JSON.stringify(r.dados));
    const { corpo } = unico.pagamentos.get(r.dados.hash);
    assert.match(corpo.postback_url, /^https:\/\/meuexclusivo\.mundodesophya\.com\/api\/pix\/aviso\/[a-f0-9]{32}$/);
    assert.equal(corpo.amount, undefined);
  });
});

describe("cartela de fidelidade", () => {
  const FID = { ativa: true, meta: 5, nome: "Vídeo exclusivo", descricao: "", link: "https://exemplo.com/video-secreto" };
  // Raspadinha paga e raspada (o prêmio sorteado grava o PIX por mais tempo, como selo).
  async function raspadinhaPaga(i) {
    const { dados: px } = await chamar("/api/raspadinha/pix", { method: "POST", corpo: { preco: 2 }, ip: "10.0.0." + i });
    unico.pagar(px.hash);
    const st = await chamar(`/api/raspadinha/status?h=${px.hash}&t=${px.t}`);
    assert.equal(st.dados.status, "pago");
    return { h: px.hash, t: px.t };
  }
  const resgatar = (cartelas, ip = "3.3.3.3") => chamar("/api/raspadinha/fidelidade", { method: "POST", corpo: { cartelas }, ip });

  test("sem link do prêmio a cartela fica escondida", async () => {
    await configurarComPack();
    const r = await chamar("/api/raspadinha");
    assert.equal(r.dados.pago, true);
    assert.equal(r.dados.fidelidade, null);
  });

  test("com prêmio: aparece sem o link, e 5 raspadinhas pagas resgatam uma vez só", async () => {
    await configurarComPack({ fidelidade: FID });
    const info = await chamar("/api/raspadinha");
    assert.deepEqual(info.dados.fidelidade, { meta: 5, nome: "Vídeo exclusivo", descricao: "" });
    assert.ok(!JSON.stringify(info.dados).includes("video-secreto"));

    const selos = [];
    for (let i = 0; i < 5; i++) selos.push(await raspadinhaPaga(i));
    const reg = env.DADOS.dados.get("pix:" + selos[0].h);
    assert.equal(reg.ttl, 180 * 86400, "raspadinha paga fica guardada como selo");

    assert.equal((await resgatar(selos.slice(0, 4))).status, 400, "faltando selo");
    assert.equal((await resgatar([...selos.slice(0, 4), selos[0]])).status, 400, "selo repetido");
    const errado = await resgatar([...selos.slice(0, 4), { h: selos[4].h, t: "errado" }]);
    assert.equal(errado.status, 409);
    assert.deepEqual(errado.dados.invalidos, [selos[4].h]);

    const ok = await resgatar(selos);
    assert.equal(ok.status, 200, JSON.stringify(ok.dados));
    assert.equal(ok.dados.premio.link, FID.link);
    const de_novo = await resgatar(selos);
    assert.equal(de_novo.status, 409);
    assert.equal(de_novo.dados.usados.length, 5);
  });

  test("raspadinha paga que ainda não foi raspada (sem prêmio) e PIX não pago não valem", async () => {
    await configurarComPack({ fidelidade: FID });
    const selos = [];
    for (let i = 0; i < 4; i++) selos.push(await raspadinhaPaga(i));
    const { dados: px } = await chamar("/api/raspadinha/pix", { method: "POST", corpo: { preco: 2 }, ip: "10.0.1.1" });
    const r = await resgatar([...selos, { h: px.hash, t: px.t }]);
    assert.equal(r.status, 409);
    assert.deepEqual(r.dados.invalidos, [px.hash]);
  });

  test("desligada ou sem link: 409", async () => {
    await configurarComPack();
    assert.equal((await resgatar([])).status, 409);
  });

  test("painel recusa link sem https e meta fora de 2 a 20", async () => {
    const cookie = await entrarNoPainel();
    const { dados } = await painel("raspadinha", { cookie });
    const salvar = fidelidade => painel("raspadinha", { method: "PUT", corpo: { config: { ...dados.padrao, premios: [PACK], fidelidade } }, cookie });
    assert.equal((await salvar({ ...FID, link: "javascript:alert(1)" })).status, 400);
    assert.equal((await salvar({ ...FID, meta: 1 })).status, 400);
    const ok = await salvar({ ...FID, meta: 3 });
    assert.equal(ok.status, 200);
    assert.equal(ok.dados.config.fidelidade.meta, 3);
  });
});
