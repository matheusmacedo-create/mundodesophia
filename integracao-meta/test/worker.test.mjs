// Testes do Worker sophya-app. Rodar da raiz do repositório, de qualquer um destes jeitos:
//   node --test integracao-meta/test/
//   node --test integracao-meta/test/*.test.mjs
// (no Node 22, a pasta sozinha só funciona por causa do package.json desta pasta, que aponta
// "main" para este arquivo: o Node trata a pasta como um módulo e roda o "main")
// Sem dependências: D1 falso em memória e ctx que junta as promessas do waitUntil.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import worker from "../src/index.js";

const BASE = "https://app.mundodesophya.com";
const SEGREDO = "segredo-do-app-de-teste";
const SEGREDO_IG = "segredo-do-app-instagram-de-teste";
const TOKEN = "token-de-verificacao-de-teste";

// ---------------------------------------------------------------- dublês

// D1 falso: entende só os comandos que o Worker usa e registra todas as chamadas.
function criarD1({ falhar = false } = {}) {
  const chamadas = [];
  const eventos = [];
  const exclusoes = new Map();
  let proximoId = 1;

  function executar(sql, params) {
    if (falhar) throw new Error("D1 fora do ar (simulado)");
    const s = sql.replace(/\s+/g, " ").trim();
    if (s.startsWith("INSERT INTO eventos") && s.endsWith("ON CONFLICT DO NOTHING")) {
      const [recebido_em, canal, tipo, conta_id, usuario_id, usuario_nome, texto, ref_id, bruto] = params;
      // Igual ao índice único parcial do schema.sql: (canal, tipo, ref_id) WHERE ref_id IS NOT NULL.
      if (ref_id != null && eventos.some((e) => e.canal === canal && e.tipo === tipo && e.ref_id === ref_id)) {
        return { changes: 0 };
      }
      eventos.push({ id: proximoId++, recebido_em, canal, tipo, conta_id, usuario_id, usuario_nome, texto, ref_id, bruto });
      return { changes: 1 };
    }
    if (s === "DELETE FROM eventos WHERE usuario_id = ?") return apagarSe((e) => e.usuario_id === params[0]);
    if (s === "DELETE FROM eventos WHERE canal = ? AND tipo = ? AND ref_id = ?") {
      return apagarSe((e) => e.canal === params[0] && e.tipo === params[1] && e.ref_id === params[2]);
    }
    if (s === "DELETE FROM eventos WHERE recebido_em < ?") return apagarSe((e) => e.recebido_em < params[0]);
    if (s === "DELETE FROM eventos WHERE canal = ? AND tipo = 'outro' AND usuario_id = ? AND json_extract(bruto, '$.reaction.mid') = ?") {
      return apagarSe((e) => e.canal === params[0] && e.tipo === "outro" && e.usuario_id === params[1] && JSON.parse(e.bruto)?.reaction?.mid === params[2]);
    }
    if (s.startsWith("INSERT INTO exclusoes")) {
      const [codigo, pedido_em, usuario_hash, status, apagados] = params;
      if (exclusoes.has(codigo)) throw new Error("UNIQUE constraint failed: exclusoes.codigo");
      exclusoes.set(codigo, { codigo, pedido_em, usuario_hash, status, apagados });
      return { changes: 1 };
    }
    if (s === "SELECT codigo, pedido_em, status FROM exclusoes WHERE codigo = ?") {
      const linha = exclusoes.get(params[0]);
      return { linha: linha ? { codigo: linha.codigo, pedido_em: linha.pedido_em, status: linha.status } : null };
    }
    throw new Error(`SQL inesperado no teste: ${s}`);
  }

  function apagarSe(condicao) {
    let changes = 0;
    for (let i = eventos.length - 1; i >= 0; i--) {
      if (condicao(eventos[i])) {
        eventos.splice(i, 1);
        changes++;
      }
    }
    return { changes };
  }

  function comando(sql, params = []) {
    return {
      sql,
      params,
      bind: (...novos) => comando(sql, novos),
      async run() {
        chamadas.push({ sql, params, metodo: "run" });
        const r = executar(sql, params);
        return { success: true, meta: { changes: r.changes ?? 0 } };
      },
      async first() {
        chamadas.push({ sql, params, metodo: "first" });
        return executar(sql, params).linha ?? null;
      },
      async all() {
        chamadas.push({ sql, params, metodo: "all" });
        const r = executar(sql, params);
        return { success: true, results: r.linha ? [r.linha] : [] };
      },
    };
  }

  return {
    chamadas,
    eventos,
    exclusoes,
    prepare: (sql) => comando(sql),
    async batch(lista) {
      chamadas.push({ sql: "(batch)", params: lista.length, metodo: "batch" });
      const resultados = [];
      for (const c of lista) resultados.push(await c.run());
      return resultados;
    },
  };
}

function criarCtx() {
  const promessas = [];
  return {
    promessas,
    waitUntil: (p) => promessas.push(p),
    esperar: () => Promise.all(promessas),
  };
}

function criarEnv(extras = {}) {
  return {
    DB: criarD1(),
    META_VERIFY_TOKEN: TOKEN,
    META_APP_SECRET: SEGREDO,
    CONTROLADOR_NOME: "Mundo de Sophya",
    CONTROLADOR_DOC: "",
    CONTATO_EMAIL: "",
    INSTAGRAM: "sophia.coutinhofsp",
    RETENCAO_DIAS: "90",
    ...extras,
  };
}

// ---------------------------------------------------------------- ajudantes

function chamar(env, caminho, init = {}, ctx = criarCtx()) {
  return worker.fetch(new Request(BASE + caminho, init), env, ctx);
}

function assinar(corpo, segredo = SEGREDO) {
  return "sha256=" + createHmac("sha256", segredo).update(corpo).digest("hex");
}

async function postarWebhook(env, dados, { segredo = SEGREDO, assinatura } = {}) {
  const corpo = typeof dados === "string" ? dados : JSON.stringify(dados);
  const ctx = criarCtx();
  const headers = { "content-type": "application/json" };
  const sig = assinatura === undefined ? assinar(corpo, segredo) : assinatura;
  if (sig !== null) headers["x-hub-signature-256"] = sig;
  const resposta = await chamar(env, "/webhook", { method: "POST", body: corpo, headers }, ctx);
  await ctx.esperar();
  return resposta;
}

// O que o Worker grava em exclusoes.usuario_hash: HMAC-SHA256 do id com META_APP_SECRET.
function pseudonimo(usuarioId, segredo = SEGREDO) {
  return createHmac("sha256", segredo).update(`sophya-app/usuario:${usuarioId}`).digest("hex");
}

function signedRequest(payload, segredo = SEGREDO) {
  const corpo = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const assinatura = createHmac("sha256", segredo).update(corpo).digest("base64url");
  return `${assinatura}.${corpo}`;
}

function payloadExclusao(extras = {}) {
  return { algorithm: "HMAC-SHA256", issued_at: Math.floor(Date.now() / 1000), user_id: "1234567890", ...extras };
}

function escapeHtml(valor) {
  return valor.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function postarForm(env, caminho, campos) {
  return chamar(env, caminho, {
    method: "POST",
    body: new URLSearchParams(campos).toString(),
    headers: { "content-type": "application/x-www-form-urlencoded" },
  });
}

const IG_ID = "17841400000000001";
const IGSID = "987654321012345";
const PAGE_ID = "1137870122749263";
const PSID = "555000111222333";

const dmInstagram = (extras = {}) => ({
  object: "instagram",
  entry: [
    {
      id: IG_ID,
      time: 1732950000,
      messaging: [
        {
          sender: { id: IGSID },
          recipient: { id: IG_ID },
          timestamp: 1732950000123,
          message: { mid: "mid.ig.1", text: "oi, cadê o link?", ...extras },
        },
      ],
    },
  ],
});

const comentarioInstagram = (from = { id: IGSID, username: "fulana" }) => ({
  object: "instagram",
  entry: [
    {
      id: IG_ID,
      time: 1732950000,
      changes: [
        {
          field: "comments",
          value: { id: "18000000000000001", text: "que linda!", from, media: { id: "17900000000000001", media_product_type: "FEED" } },
        },
      ],
    },
  ],
});

const mensagemMessenger = (mensagem = { mid: "m_msg_1", text: "olá" }) => ({
  object: "page",
  entry: [
    {
      id: PAGE_ID,
      time: 1732950000,
      messaging: [{ sender: { id: PSID }, recipient: { id: PAGE_ID }, timestamp: 1732950000123, message: mensagem }],
    },
  ],
});

// ---------------------------------------------------------------- verificação (GET /webhook)

describe("GET /webhook (verificação)", () => {
  const query = (token, modo = "subscribe") =>
    `/webhook?hub.mode=${modo}&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=1158201444`;

  test("token certo → 200 com o hub.challenge em texto puro", async () => {
    const r = await chamar(criarEnv(), query(TOKEN));
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "1158201444");
    assert.match(r.headers.get("content-type"), /^text\/plain/);
  });

  test("token errado ou hub.mode diferente → 403", async () => {
    assert.equal((await chamar(criarEnv(), query("outro-token"))).status, 403);
    assert.equal((await chamar(criarEnv(), query(TOKEN.slice(0, -1)))).status, 403);
    assert.equal((await chamar(criarEnv(), query(TOKEN, "unsubscribe"))).status, 403);
    assert.equal((await chamar(criarEnv(), "/webhook")).status, 403);
  });

  test("sem META_VERIFY_TOKEN configurado → 503", async () => {
    const r = await chamar(criarEnv({ META_VERIFY_TOKEN: undefined }), query(TOKEN));
    assert.equal(r.status, 503);
  });

  test("sem META_APP_SECRET → 503 (o painel não aceita a URL enquanto a chave faltar)", async () => {
    const r = await chamar(criarEnv({ META_APP_SECRET: undefined }), query(TOKEN));
    assert.equal(r.status, 503);
  });

  test("token certo sem hub.challenge → 400", async () => {
    const r = await chamar(criarEnv(), `/webhook?hub.mode=subscribe&hub.verify_token=${TOKEN}`);
    assert.equal(r.status, 400);
  });
});

// ---------------------------------------------------------------- avisos (POST /webhook)

describe("POST /webhook (avisos)", () => {
  let env;
  beforeEach(() => {
    env = criarEnv();
  });

  test("assinatura válida → 200 EVENT_RECEIVED e DM do Instagram gravada", async () => {
    const r = await postarWebhook(env, dmInstagram());
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "EVENT_RECEIVED");
    assert.equal(env.DB.eventos.length, 1);
    const e = env.DB.eventos[0];
    assert.equal(e.canal, "instagram");
    assert.equal(e.tipo, "mensagem");
    assert.equal(e.conta_id, IG_ID);
    assert.equal(e.usuario_id, IGSID);
    assert.equal(e.usuario_nome, null);
    assert.equal(e.texto, "oi, cadê o link?");
    assert.equal(e.ref_id, "mid.ig.1");
    assert.deepEqual(JSON.parse(e.bruto).message.mid, "mid.ig.1");
    assert.match(e.recebido_em, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(env.DB.chamadas.some((c) => c.metodo === "batch"));
  });

  test("assinatura inválida ou ausente → 401 e nada gravado", async () => {
    assert.equal((await postarWebhook(env, dmInstagram(), { segredo: "segredo-errado" })).status, 401);
    assert.equal((await postarWebhook(env, dmInstagram(), { assinatura: null })).status, 401);
    assert.equal((await postarWebhook(env, dmInstagram(), { assinatura: "sha256=abc" })).status, 401);
    assert.equal((await postarWebhook(env, dmInstagram(), { assinatura: "sha1=" + "0".repeat(40) })).status, 401);
    assert.equal(env.DB.eventos.length, 0);
    assert.equal(env.DB.chamadas.length, 0);
  });

  test("corpo alterado depois de assinado → 401", async () => {
    const corpo = JSON.stringify(dmInstagram());
    const r = await postarWebhook(env, corpo.replace("oi", "OI"), { assinatura: assinar(corpo) });
    assert.equal(r.status, 401);
  });

  test("assinatura sobre os bytes brutos (unicode escapado como a Meta manda) → 200", async () => {
    const corpo = JSON.stringify(dmInstagram()).replace("cadê", "cad\\u00ea");
    const r = await postarWebhook(env, corpo);
    assert.equal(r.status, 200);
    assert.equal(env.DB.eventos[0].texto, "oi, cadê o link?");
  });

  test("sem META_APP_SECRET → 503", async () => {
    const r = await postarWebhook(criarEnv({ META_APP_SECRET: undefined }), dmInstagram());
    assert.equal(r.status, 503);
  });

  test("assinatura com META_IG_APP_SECRET (login do Instagram) também vale", async (t) => {
    t.mock.method(console, "log", () => {});
    const envIg = criarEnv({ META_IG_APP_SECRET: SEGREDO_IG });
    const r = await postarWebhook(envIg, dmInstagram(), { segredo: SEGREDO_IG });
    assert.equal(r.status, 200);
    assert.equal(envIg.DB.eventos.length, 1);
    // sem META_IG_APP_SECRET configurado, a mesma assinatura não vale
    assert.equal((await postarWebhook(env, dmInstagram(), { segredo: SEGREDO_IG })).status, 401);
  });

  test("META_IG_APP_SECRET não vale para avisos da Página (object page) → 401 e nada gravado", async (t) => {
    t.mock.method(console, "log", () => {});
    t.mock.method(console, "warn", () => {});
    const envIg = criarEnv({ META_IG_APP_SECRET: SEGREDO_IG });
    const r = await postarWebhook(envIg, mensagemMessenger(), { segredo: SEGREDO_IG });
    assert.equal(r.status, 401);
    assert.equal(envIg.DB.eventos.length, 0);
    // a mesma mensagem assinada com a Chave secreta do app é aceita
    assert.equal((await postarWebhook(envIg, mensagemMessenger())).status, 200);
    assert.equal(envIg.DB.eventos.length, 1);
  });

  test("lote grande (1000 eventos, mais de 1 MB) é aceito; corpo maior que 10 MB → 413", async () => {
    const lote = dmInstagram();
    const modelo = lote.entry[0].messaging[0];
    lote.entry[0].messaging = Array.from({ length: 1000 }, (_, i) => ({
      ...modelo,
      message: { mid: `mid.lote.${i}`, attachments: [{ type: "image", payload: { url: "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=" + "9".repeat(1000) } }] },
    }));
    const corpoLote = JSON.stringify(lote);
    assert.ok(corpoLote.length > 1024 * 1024);
    assert.equal((await postarWebhook(env, corpoLote)).status, 200);
    assert.equal(env.DB.eventos.length, 1000);

    const grande = JSON.stringify({ object: "instagram", entry: [], lixo: "x".repeat(10 * 1024 * 1024) });
    const r = await postarWebhook(env, grande);
    assert.equal(r.status, 413);
    const comTamanho = await chamar(env, "/webhook", {
      method: "POST",
      body: "{}",
      headers: { "content-length": String(20 * 1024 * 1024), "x-hub-signature-256": assinar("{}") },
    }).catch(() => null);
    // Alguns ambientes recusam content-length falso no Request; quando aceitam, a resposta é 413.
    if (comTamanho) assert.equal(comTamanho.status, 413);
  });

  test("comentário do Instagram normalizado", async () => {
    await postarWebhook(env, comentarioInstagram());
    assert.equal(env.DB.eventos.length, 1);
    const e = env.DB.eventos[0];
    assert.equal(e.canal, "instagram");
    assert.equal(e.tipo, "comentario");
    assert.equal(e.conta_id, IG_ID);
    assert.equal(e.usuario_id, IGSID);
    assert.equal(e.usuario_nome, "fulana");
    assert.equal(e.texto, "que linda!");
    assert.equal(e.ref_id, "18000000000000001");
    assert.equal(JSON.parse(e.bruto).field, "comments");
  });

  test("comentário no formato alternativo (field/value no entry, comment_id) também é lido", async () => {
    await postarWebhook(env, {
      object: "instagram",
      entry: [{ id: IG_ID, time: 1, field: "comments", value: { comment_id: "18000000000000002", text: "oi", from: { id: IGSID, username: "fulana" } } }],
    });
    assert.equal(env.DB.eventos.length, 1);
    assert.equal(env.DB.eventos[0].ref_id, "18000000000000002");
    assert.equal(env.DB.eventos[0].tipo, "comentario");
  });

  test("comentário da própria conta é ignorado (evita o bot responder a si mesmo)", async () => {
    await postarWebhook(env, comentarioInstagram({ id: IG_ID, username: "sophia.coutinhofsp" }));
    await postarWebhook(env, comentarioInstagram({ id: "111", username: "Sophia.Coutinhofsp" }));
    await postarWebhook(env, comentarioInstagram({ id: "222", username: "x", self_ig_scoped_id: "333" }));
    assert.equal(env.DB.eventos.length, 0);
  });

  test("mensagem do Messenger normalizada", async () => {
    await postarWebhook(env, mensagemMessenger());
    assert.equal(env.DB.eventos.length, 1);
    const e = env.DB.eventos[0];
    assert.equal(e.canal, "messenger");
    assert.equal(e.tipo, "mensagem");
    assert.equal(e.conta_id, PAGE_ID);
    assert.equal(e.usuario_id, PSID);
    assert.equal(e.texto, "olá");
    assert.equal(e.ref_id, "m_msg_1");
  });

  test("eco (mensagem enviada pela própria conta) e leitura não são gravados", async () => {
    await postarWebhook(env, {
      object: "page",
      entry: [
        {
          id: PAGE_ID,
          time: 1,
          messaging: [
            { sender: { id: PAGE_ID }, recipient: { id: PSID }, timestamp: 1, message: { mid: "m_eco", text: "resposta", is_echo: true, app_id: 1 } },
            { sender: { id: PSID }, recipient: { id: PAGE_ID }, timestamp: 1, read: { watermark: 1 } },
            { sender: { id: PSID }, recipient: { id: PAGE_ID }, timestamp: 1, delivery: { watermark: 1 } },
          ],
        },
      ],
    });
    assert.equal(env.DB.eventos.length, 0);
  });

  test("eco do Instagram no formato real (sender = conta, recipient = pessoa) e is_self não são gravados", async () => {
    const ig = (evento) => ({ object: "instagram", entry: [{ id: IG_ID, time: 1, messaging: [evento] }] });
    // eco real: remetente e destinatário invertidos
    await postarWebhook(env, ig({ sender: { id: IG_ID }, recipient: { id: IGSID }, timestamp: 1, message: { mid: "mid.eco", text: "resposta", is_echo: true } }));
    // mesmo sem is_echo, o que sai da própria conta não é gravado
    await postarWebhook(env, ig({ sender: { id: IG_ID }, recipient: { id: IGSID }, timestamp: 1, message: { mid: "mid.eco2", text: "resposta" } }));
    // mensagem para si mesma
    await postarWebhook(env, ig({ sender: { id: IG_ID }, recipient: { id: IG_ID }, timestamp: 1, message: { mid: "mid.self", text: "nota", is_echo: true, is_self: true } }));
    await postarWebhook(env, ig({ sender: { id: IGSID }, recipient: { id: IG_ID }, timestamp: 1, message: { mid: "mid.self2", text: "nota", is_self: true } }));
    // leitura no Instagram (messaging_seen)
    await postarWebhook(env, ig({ sender: { id: IGSID }, recipient: { id: IG_ID }, timestamp: 1, read: { mid: "mid.ig.1" } }));
    assert.equal(env.DB.eventos.length, 0);
  });

  test("postback e reação viram 'postback' e 'outro'", async () => {
    await postarWebhook(env, {
      object: "instagram",
      entry: [
        {
          id: IG_ID,
          time: 1,
          messaging: [
            { sender: { id: IGSID }, recipient: { id: IG_ID }, timestamp: 1, postback: { mid: "mid.pb", title: "Ver link", payload: "VER_LINK" } },
            { sender: { id: IGSID }, recipient: { id: IG_ID }, timestamp: 1, reaction: { mid: "mid.ig.1", action: "react", reaction: "love", emoji: "❤️" } },
          ],
        },
      ],
    });
    assert.deepEqual(
      env.DB.eventos.map((e) => [e.tipo, e.texto, e.ref_id?.startsWith("h:") ? "hash" : e.ref_id]),
      [
        ["postback", "Ver link", "mid.pb"],
        ["outro", "❤️", "hash"],
      ],
    );
  });

  test("reação reenviada pela Meta não duplica; unreact apaga a reação guardada", async () => {
    const reacao = (acao, usuario = IGSID) => ({
      object: "instagram",
      entry: [{ id: IG_ID, time: 1, messaging: [{ sender: { id: usuario }, recipient: { id: IG_ID }, timestamp: 1732950000999, reaction: acao === "react" ? { mid: "mid.ig.1", action: "react", reaction: "love", emoji: "❤️" } : { mid: "mid.ig.1", action: "unreact" } }] }],
    });
    await postarWebhook(env, reacao("react"));
    await postarWebhook(env, reacao("react"));
    await postarWebhook(env, reacao("react", "outra-pessoa"));
    assert.equal(env.DB.eventos.length, 2);
    await postarWebhook(env, reacao("unreact"));
    assert.deepEqual(env.DB.eventos.map((e) => e.usuario_id), ["outra-pessoa"]);
    // o unreact em si não vira linha
    assert.ok(env.DB.eventos.every((e) => JSON.parse(e.bruto).reaction.action === "react"));
  });

  test("postback do Messenger sem mid também não duplica no reenvio", async () => {
    const pb = {
      object: "page",
      entry: [{ id: PAGE_ID, time: 1, messaging: [{ sender: { id: PSID }, recipient: { id: PAGE_ID }, timestamp: 1732950000555, postback: { title: "Começar", payload: "GET_STARTED" } }] }],
    };
    await postarWebhook(env, pb);
    await postarWebhook(env, pb);
    assert.equal(env.DB.eventos.length, 1);
    assert.equal(env.DB.eventos[0].tipo, "postback");
    assert.match(env.DB.eventos[0].ref_id, /^h:[0-9a-f]{64}$/);
  });

  test("lote com várias entry[] grava todas", async () => {
    const dados = dmInstagram();
    dados.entry.push({
      id: IG_ID,
      time: 2,
      messaging: [{ sender: { id: "outro-igsid" }, recipient: { id: IG_ID }, timestamp: 2, message: { mid: "mid.ig.2", text: "segunda" } }],
    });
    await postarWebhook(env, dados);
    assert.deepEqual(env.DB.eventos.map((e) => e.ref_id), ["mid.ig.1", "mid.ig.2"]);
  });

  test("live_comments, resposta a outro comentário (parent_id) e REELS são gravados", async () => {
    const mudanca = (field, value) => ({ object: "instagram", entry: [{ id: IG_ID, time: 1, changes: [{ field, value }] }] });
    await postarWebhook(env, mudanca("live_comments", { id: "18000000000000010", text: "ao vivo", from: { id: IGSID, username: "fulana" }, media: { id: "1", media_product_type: "LIVE" } }));
    await postarWebhook(env, mudanca("comments", { id: "18000000000000011", parent_id: "18000000000000001", text: "resposta", from: { id: IGSID, username: "fulana" }, media: { id: "2", media_product_type: "REELS" } }));
    assert.deepEqual(
      env.DB.eventos.map((e) => [e.tipo, e.ref_id, e.texto]),
      [
        ["comentario", "18000000000000010", "ao vivo"],
        ["comentario", "18000000000000011", "resposta"],
      ],
    );
  });

  test("comentário editado no feed da Página (verb edited) não vira linha nova", async () => {
    await postarWebhook(env, {
      object: "page",
      entry: [{ id: PAGE_ID, time: 1, changes: [{ field: "feed", value: { item: "comment", verb: "edited", comment_id: "post_c", from: { id: PSID, name: "Fulana" }, message: "editado" } }] }],
    });
    assert.equal(env.DB.eventos.length, 0);
  });

  test("'apagar meus dados' por DM apaga tudo da pessoa e registra o pedido", async (t) => {
    const logs = t.mock.method(console, "log", () => {});
    await postarWebhook(env, dmInstagram());
    await postarWebhook(env, comentarioInstagram());
    await postarWebhook(env, mensagemMessenger());
    assert.equal(env.DB.eventos.length, 3);

    const pedido = dmInstagram({ mid: "mid.ig.apagar", text: "Oi! Quero  APAGAR meus   dados, por favor" });
    await postarWebhook(env, pedido);
    // sobra só a mensagem da outra pessoa (Messenger); o pedido em si também não é gravado
    assert.deepEqual(env.DB.eventos.map((e) => e.usuario_id), [PSID]);
    assert.equal(env.DB.exclusoes.size, 1);
    const [registro] = env.DB.exclusoes.values();
    assert.match(registro.codigo, /^[0-9A-HJKMNP-TV-Z]{12}$/);
    assert.equal(registro.apagados, 2);
    assert.equal(registro.usuario_hash, pseudonimo(IGSID));
    assert.ok(registro.status);
    assert.ok(logs.mock.calls.some((c) => String(c.arguments[0]).includes(registro.codigo)));
    assert.ok(!logs.mock.calls.some((c) => String(c.arguments[0]).includes(IGSID)), "o id puro não vai para o log");

    // sem acento também vale, e no Messenger
    await postarWebhook(env, mensagemMessenger({ mid: "m_apagar", text: "apagar meus dados" }));
    assert.equal(env.DB.eventos.length, 0);
    assert.equal(env.DB.exclusoes.size, 2);
  });

  test("comentário em post da Página (feed) vira canal 'facebook'; remoção apaga", async () => {
    const feed = (verb, from = { id: PSID, name: "Fulana" }) => ({
      object: "page",
      entry: [{ id: PAGE_ID, time: 1, changes: [{ field: "feed", value: { item: "comment", verb, comment_id: "post_coment", post_id: "pg_post", from, message: "linda" } }] }],
    });
    await postarWebhook(env, feed("add"));
    await postarWebhook(env, feed("add", { id: PAGE_ID, name: "Mundo de Sophya" }));
    assert.equal(env.DB.eventos.length, 1);
    assert.deepEqual(
      [env.DB.eventos[0].canal, env.DB.eventos[0].tipo, env.DB.eventos[0].usuario_nome, env.DB.eventos[0].texto],
      ["facebook", "comentario", "Fulana", "linda"],
    );
    await postarWebhook(env, feed("remove"));
    assert.equal(env.DB.eventos.length, 0);
  });

  test("aviso repetido pela Meta não duplica a linha", async () => {
    await postarWebhook(env, dmInstagram());
    await postarWebhook(env, dmInstagram());
    assert.equal(env.DB.eventos.length, 1);
  });

  test("mensagem apagada pela pessoa (is_deleted) apaga a linha guardada", async () => {
    await postarWebhook(env, dmInstagram());
    await postarWebhook(env, dmInstagram({ is_deleted: true, text: undefined }));
    assert.equal(env.DB.eventos.length, 0);
  });

  test("objeto desconhecido e JSON inválido: 200 sem gravar", async (t) => {
    t.mock.method(console, "warn", () => {});
    t.mock.method(console, "error", () => {});
    assert.equal((await postarWebhook(env, { object: "whatsapp_business_account", entry: [] })).status, 200);
    assert.equal((await postarWebhook(env, "isto não é json")).status, 200);
    assert.equal(env.DB.eventos.length, 0);
  });

  test("falha no D1 não muda a resposta (200) e vai para console.error", async (t) => {
    const erros = t.mock.method(console, "error", () => {});
    const envFalho = criarEnv({ DB: criarD1({ falhar: true }) });
    const r = await postarWebhook(envFalho, dmInstagram());
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "EVENT_RECEIVED");
    assert.equal(erros.mock.callCount(), 1);
  });

  test("responde antes de gravar (gravação vai para ctx.waitUntil)", async () => {
    const ctx = criarCtx();
    const corpo = JSON.stringify(dmInstagram());
    const r = await chamar(env, "/webhook", { method: "POST", body: corpo, headers: { "x-hub-signature-256": assinar(corpo) } }, ctx);
    assert.equal(r.status, 200);
    assert.equal(ctx.promessas.length, 1);
    await ctx.esperar();
    assert.equal(env.DB.eventos.length, 1);
  });
});

// ---------------------------------------------------------------- exclusão de dados

describe("POST /meta/exclusao (callback de exclusão)", () => {
  test("pedido válido → JSON { url, confirmation_code }, DELETE executado e pedido registrado", async (t) => {
    t.mock.method(console, "log", () => {});
    const env = criarEnv();
    // dois eventos da pessoa e um de outra
    env.DB.eventos.push(
      { id: 1, usuario_id: "1234567890", canal: "instagram", tipo: "mensagem", recebido_em: "2026-11-01T00:00:00.000Z" },
      { id: 2, usuario_id: "1234567890", canal: "messenger", tipo: "mensagem", recebido_em: "2026-11-01T00:00:00.000Z" },
      { id: 3, usuario_id: "999", canal: "instagram", tipo: "mensagem", recebido_em: "2026-11-01T00:00:00.000Z" },
    );
    const r = await postarForm(env, "/meta/exclusao", { signed_request: signedRequest(payloadExclusao()) });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /^application\/json/);
    const corpo = await r.json();
    assert.deepEqual(Object.keys(corpo), ["url", "confirmation_code"]);
    assert.match(corpo.confirmation_code, /^[0-9A-Z]{12}$/);
    assert.equal(corpo.url, `${BASE}/exclusao-de-dados?codigo=${corpo.confirmation_code}`);

    const del = env.DB.chamadas.find((c) => c.sql === "DELETE FROM eventos WHERE usuario_id = ?");
    assert.ok(del, "DELETE não executado");
    assert.deepEqual(del.params, ["1234567890"]);
    assert.deepEqual(env.DB.eventos.map((e) => e.id), [3]);

    const pedido = env.DB.exclusoes.get(corpo.confirmation_code);
    assert.equal(pedido.apagados, 2);
    // pseudonimizado com chave (HMAC), não o id puro nem um SHA-256 simples, que sairia por força bruta
    assert.equal(pedido.usuario_hash, pseudonimo("1234567890"));
    assert.notEqual(pedido.usuario_hash, pseudonimo("1234567890", "outra-chave"));
    assert.ok(pedido.status);
  });

  test("também aceita multipart/form-data e códigos diferentes a cada pedido", async (t) => {
    t.mock.method(console, "log", () => {});
    const env = criarEnv();
    const codigos = new Set();
    for (let i = 0; i < 3; i++) {
      const form = new FormData();
      form.append("signed_request", signedRequest(payloadExclusao()));
      const r = await chamar(env, "/meta/exclusao", { method: "POST", body: form });
      assert.equal(r.status, 200);
      codigos.add((await r.json()).confirmation_code);
    }
    assert.equal(codigos.size, 3);
  });

  test("signed_request adulterado, antigo, sem user_id ou com algoritmo errado → 400", async () => {
    const env = criarEnv();
    const valido = signedRequest(payloadExclusao());
    const [sig, corpo] = valido.split(".");
    const outroCorpo = Buffer.from(JSON.stringify(payloadExclusao({ user_id: "outra-pessoa" }))).toString("base64url");
    const casos = [
      `${sig}.${outroCorpo}`, // payload trocado
      `${sig.slice(0, -2)}AA.${corpo}`, // assinatura mexida
      signedRequest(payloadExclusao(), "segredo-errado"),
      signedRequest(payloadExclusao({ issued_at: Math.floor(Date.now() / 1000) - 30 * 86400 })),
      signedRequest(payloadExclusao({ issued_at: undefined })),
      signedRequest(payloadExclusao({ user_id: undefined })),
      signedRequest(payloadExclusao({ algorithm: "none" })),
      "sem-ponto",
      "",
    ];
    for (const caso of casos) {
      const r = await postarForm(env, "/meta/exclusao", { signed_request: caso });
      assert.equal(r.status, 400, `esperava 400 para ${caso.slice(0, 30)}`);
    }
    assert.equal((await chamar(env, "/meta/exclusao", { method: "POST" })).status, 400);
    assert.equal(env.DB.chamadas.length, 0);
  });

  test("signed_request assinado com META_IG_APP_SECRET vale quando ela está configurada", async (t) => {
    t.mock.method(console, "log", () => {});
    const sr = signedRequest(payloadExclusao(), SEGREDO_IG);
    assert.equal((await postarForm(criarEnv(), "/meta/exclusao", { signed_request: sr })).status, 400);
    const r = await postarForm(criarEnv({ META_IG_APP_SECRET: SEGREDO_IG }), "/meta/exclusao", { signed_request: sr });
    assert.equal(r.status, 200);
  });

  test("sem META_APP_SECRET → 503", async () => {
    const r = await postarForm(criarEnv({ META_APP_SECRET: undefined }), "/meta/exclusao", {
      signed_request: signedRequest(payloadExclusao()),
    });
    assert.equal(r.status, 503);
  });

  test("falha no banco → 500 (a Meta não recebe um código que não existe)", async (t) => {
    t.mock.method(console, "error", () => {});
    const r = await postarForm(criarEnv({ DB: criarD1({ falhar: true }) }), "/meta/exclusao", {
      signed_request: signedRequest(payloadExclusao()),
    });
    assert.equal(r.status, 500);
  });
});

describe("GET /exclusao-de-dados (instruções e status)", () => {
  test("com código existente: página mostra o pedido", async (t) => {
    t.mock.method(console, "log", () => {});
    const env = criarEnv();
    const r1 = await postarForm(env, "/meta/exclusao", { signed_request: signedRequest(payloadExclusao()) });
    const { url, confirmation_code } = await r1.json();
    const r = await worker.fetch(new Request(url), env, criarCtx());
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /^text\/html/);
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.ok((await r.text()).includes(confirmation_code));
    assert.ok(env.DB.chamadas.some((c) => c.metodo === "first" && c.params[0] === confirmation_code));
  });

  test("código minúsculo é procurado em maiúsculas", async (t) => {
    t.mock.method(console, "log", () => {});
    const env = criarEnv();
    const { confirmation_code } = await (await postarForm(env, "/meta/exclusao", { signed_request: signedRequest(payloadExclusao()) })).json();
    await chamar(env, `/exclusao-de-dados?codigo=${confirmation_code.toLowerCase()}`);
    assert.ok(env.DB.chamadas.some((c) => c.metodo === "first" && c.params[0] === confirmation_code));
  });

  test("código no formato certo mas inexistente → 200 e o código aparece na página", async () => {
    const env = criarEnv();
    const r = await chamar(env, "/exclusao-de-dados?codigo=ABCDEFGH2345");
    assert.equal(r.status, 200);
    const corpo = await r.text();
    assert.ok(corpo.includes("<code>ABCDEFGH2345</code>"));
    assert.ok(corpo.includes("Código não encontrado"));
    assert.equal(env.DB.chamadas.filter((c) => c.metodo === "first").length, 1);
  });

  test("texto fora do formato do código não é repetido na página nem chega ao banco", async () => {
    const env = criarEnv();
    const frases = [
      "Ligue 0800 000 000 p/ recuperar seus dados",
      "LIGUE0800000", // 12 símbolos, mas com L e U (fora do alfabeto)
      "NAOEXISTE123", // tem O e I
      "<script>alert(1)</script>",
      "ABCDEFGH23456", // 13 símbolos
    ];
    for (const frase of frases) {
      const r = await chamar(env, "/exclusao-de-dados?codigo=" + encodeURIComponent(frase));
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("cache-control"), "no-store");
      const corpo = await r.text();
      assert.ok(corpo.includes("Código inválido"), frase);
      assert.ok(!corpo.toUpperCase().includes(frase.toUpperCase().replace(/[<>]/g, "")), `a página repetiu: ${frase}`);
      assert.ok(!corpo.toUpperCase().includes(escapeHtml(frase).toUpperCase()), `a página repetiu: ${frase}`);
    }
    assert.equal(env.DB.chamadas.length, 0);
  });

  test("sem código: só as instruções, sem consultar o banco", async () => {
    const env = criarEnv();
    const r = await chamar(env, "/exclusao-de-dados");
    assert.equal(r.status, 200);
    assert.equal(env.DB.chamadas.length, 0);
  });
});

describe("POST /meta/desautorizar", () => {
  test("signed_request válido → 200 e registro no console", async (t) => {
    const logs = t.mock.method(console, "log", () => {});
    const r = await postarForm(criarEnv(), "/meta/desautorizar", { signed_request: signedRequest(payloadExclusao()) });
    assert.equal(r.status, 200);
    assert.equal(logs.mock.callCount(), 1);
    assert.ok(!String(logs.mock.calls[0].arguments[0]).includes("1234567890"), "o id puro não deve ir para o log");
  });

  test("signed_request adulterado → 400", async () => {
    const [sig] = signedRequest(payloadExclusao()).split(".");
    const outro = Buffer.from(JSON.stringify(payloadExclusao({ user_id: "x" }))).toString("base64url");
    const r = await postarForm(criarEnv(), "/meta/desautorizar", { signed_request: `${sig}.${outro}` });
    assert.equal(r.status, 400);
  });
});

// ---------------------------------------------------------------- páginas e rotas

describe("páginas e rotas", () => {
  for (const caminho of ["/", "/privacidade", "/termos", "/exclusao-de-dados"]) {
    test(`GET ${caminho} → HTML com os cabeçalhos de segurança`, async () => {
      const r = await chamar(criarEnv(), caminho);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("content-type"), "text/html; charset=utf-8");
      assert.equal(r.headers.get("x-content-type-options"), "nosniff");
      assert.equal(r.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
      const csp = r.headers.get("content-security-policy");
      for (const parte of ["default-src 'none'", "style-src 'unsafe-inline'", "img-src 'self' data: https:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"]) {
        assert.ok(csp.includes(parte), `CSP sem ${parte}`);
      }
      const corpo = await r.text();
      assert.match(corpo, /^<!doctype html>/i);
    });
  }

  test("barra no fim do caminho também funciona", async () => {
    assert.equal((await chamar(criarEnv(), "/privacidade/")).status, 200);
  });

  test("HEAD nas páginas → 200 sem corpo", async () => {
    const r = await chamar(criarEnv(), "/privacidade", { method: "HEAD" });
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "");
    assert.equal(r.headers.get("content-type"), "text/html; charset=utf-8");
  });

  test("rota desconhecida → 404", async () => {
    for (const caminho of ["/nada", "/webhook/extra", "/meta", "/__proto__", "/constructor"]) {
      assert.equal((await chamar(criarEnv(), caminho)).status, 404, caminho);
    }
  });

  test("método errado → 405 com Allow", async () => {
    const env = criarEnv();
    const casos = [
      ["/privacidade", "POST", "GET, HEAD"],
      ["/", "DELETE", "GET, HEAD"],
      ["/webhook", "PUT", "GET, POST, HEAD"],
      ["/meta/exclusao", "GET", "POST"],
      ["/meta/desautorizar", "GET", "POST"],
    ];
    for (const [caminho, metodo, allow] of casos) {
      const r = await chamar(env, caminho, { method: metodo });
      assert.equal(r.status, 405, `${metodo} ${caminho}`);
      assert.equal(r.headers.get("allow"), allow);
    }
  });
});

// ---------------------------------------------------------------- rotina diária

describe("scheduled (limpeza)", () => {
  test("apaga eventos mais antigos que RETENCAO_DIAS", async (t) => {
    t.mock.method(console, "log", () => {});
    const env = criarEnv({ RETENCAO_DIAS: "30" });
    const dias = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
    env.DB.eventos.push({ id: 1, recebido_em: dias(31) }, { id: 2, recebido_em: dias(29) }, { id: 3, recebido_em: dias(400) });
    await worker.scheduled({ cron: "17 6 * * *", scheduledTime: Date.now() }, env, criarCtx());
    assert.deepEqual(env.DB.eventos.map((e) => e.id), [2]);
    const chamada = env.DB.chamadas.find((c) => c.sql === "DELETE FROM eventos WHERE recebido_em < ?");
    const limite = Date.parse(chamada.params[0]);
    assert.ok(Math.abs(limite - (Date.now() - 30 * 86_400_000)) < 5000);
  });

  test("RETENCAO_DIAS inválido usa 90 dias", async (t) => {
    t.mock.method(console, "log", () => {});
    const env = criarEnv({ RETENCAO_DIAS: "abc" });
    await worker.scheduled({}, env, criarCtx());
    const limite = Date.parse(env.DB.chamadas[0].params[0]);
    assert.ok(Math.abs(limite - (Date.now() - 90 * 86_400_000)) < 5000);
  });
});
