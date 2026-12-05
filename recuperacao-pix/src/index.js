// Recuperação dos PIX da Sophya pelo WhatsApp, com o número próprio na API oficial da Meta (Cloud API).
//
// 1. A Unico Pag avisa em POST /unico/<WEBHOOK_SECRET> quando um PIX é gerado (transaction.waiting_payment)
//    e quando a venda muda (paga, cancelada...). Cada PIX vai para o D1.
// 2. A cada minuto (cron), quem segue sem pagar recebe a próxima mensagem da sua linha de teste
//    (src/modelos.js), com um botão para /p/<link>: QR Code e botão de copiar (ou o checkout, se venceu).
// 3. /admin/<ADMIN_SECRET> mostra a fila, os resultados por modelo e fala com a API da Meta.
// 4. Contatos: o WhatsApp que a pessoa deixa na tela do PIX da Meu Exclusivo chega do Worker da página em
//    POST /interno/<CONTATO_SECRET>/contato; as mensagens que ela manda para a Sophya chegam da Kapso em
//    POST /whatsapp/<WEBHOOK_SECRET> ("SAIR" tira a pessoa de tudo; "#<pedido>" devolve o Pix dela).
//    Pago com WhatsApp conhecido, sai o modelo de acesso (ACESSO em src/modelos.js) com o link do acesso.
//
// Segredos (Cloudflare → Worker → Settings → Variables and Secrets): KAPSO_API_KEY (ou WHATSAPP_TOKEN,
// token da Meta), WEBHOOK_SECRET, ADMIN_SECRET e UNICO_API_TOKEN (confere a venda antes de enviar).
// Com KAPSO_API_KEY, as chamadas à Meta passam pela Kapso (api.kapso.ai/meta/whatsapp), que repete a API
// da Meta e já tem o número conectado; sem ela, vão direto para graph.facebook.com com WHATSAPP_TOKEN.
// O resto fica em "vars" no wrangler.jsonc. Passo a passo em LEIA-ME.md.

import { ACESSO, HORARIOS, LINHAS, MODELOS, semNome } from "./modelos.js";
import { assistente } from "./assistente.js";

const UNICO_API = "https://api.cloud.unicopag.com.br/public/v1";
const AVATAR = "https://meuexclusivo.mundodesophya.com/img/avatar.jpg";
const PAGINA_PLANOS = "https://meuexclusivo.mundodesophya.com/";
const RECUSADAS = new Set(["refused", "failed", "antifraud"]); // não adianta insistir
const LOTE = 15; // por minuto: até 2 chamadas por PIX, abaixo do limite de 50 do plano grátis
const MIN = 60_000;
// Link e Pix Copia e Cola de exemplo dos modelos: a Meta abre esse link ao revisar o botão.
const LINK_EXEMPLO = "a1b2c3d4e5f6g7h8";
const CODIGO_EXEMPLO =
  "00020101021226840014br.gov.bcb.pix2562pix.exemplo.com.br/qr/v2/cobv/9d36b84fc70b478fb95c12729b90ca255204000053039865802BR5915ASSINATURA DIG6009SAO PAULO62070503***6304A1B2";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const [, a, b, c] = url.pathname.split("/");
    try {
      if (a === "unico" && request.method === "POST") {
        if (!(await confere(b, env.WEBHOOK_SECRET))) return texto("Não encontrado.", 404);
        return await receberUnico(request, env);
      }
      if (a === "p" && b && request.method === "GET") return await paginaPix(b, env, ctx);
      if (a === "interno" && request.method === "POST") {
        if (!env.CONTATO_SECRET || !(await confere(b, env.CONTATO_SECRET))) return texto("Não encontrado.", 404);
        if (c === "contato") return await receberContato(request, env);
        if (c === "visita" || c === "pix" || c === "evento") return await receberFunil(c, request, env);
        return texto("Não encontrado.", 404);
      }
      if (a === "whatsapp" && request.method === "POST") {
        if (!(await confere(b, env.WEBHOOK_SECRET))) return texto("Não encontrado.", 404);
        return await receberWhatsApp(request, env, ctx);
      }
      if (a === "admin") {
        if (!(await confere(b, env.ADMIN_SECRET))) return texto("Não encontrado.", 404);
        return await admin(c || "", request, env);
      }
      if (url.pathname === "/") {
        return pagina(
          "Pagamentos",
          balao("Aqui ficam os dados de pagamento via Pix dos pedidos. O link de cada pedido chega pelo WhatsApp, junto com o aviso do pagamento."),
        );
      }
      return texto("Não encontrado.", 404);
    } catch (erro) {
      console.error("fetch:", erro?.stack || erro);
      return texto("Erro interno.", 500);
    }
  },

  async scheduled(evento, env, ctx) {
    ctx.waitUntil(processarFila(env));
  },
};

// ---------------------------------------------------------------- Unico Pag

// Os avisos não têm assinatura nem reenvio: o segredo no caminho barra chamadas falsas, e o cron
// confere a venda na API (com UNICO_API_TOKEN) antes de mandar cada mensagem.
async function receberUnico(request, env) {
  if (Number(request.headers.get("content-length") || 0) > 2_000_000) return texto("Grande demais.", 413);
  let ev;
  try {
    ev = await request.json();
  } catch {
    return texto("ok");
  }
  const hash = String(ev?.hash || ev?.id || "");
  const metodo = String(ev?.payment_method || "");
  const status = String(ev?.payment_status || "");
  const evento = String(ev?.event || "");
  if (!hash || (metodo !== "pix" && metodo !== "3")) return texto("ok");

  const loja = lojaDe(ev);
  if (env.LOJA && loja && loja !== env.LOJA) return texto("ok");

  const agora = Date.now();
  if (evento === "transaction.waiting_payment" || (status === "waiting_payment" && evento !== "transaction.paid")) {
    const telefone =
      normalizarTelefone(ev.customer?.phone_number, ev.customer?.phone_coutry_code) ||
      (await env.DB.prepare(`SELECT telefone FROM contato_pix WHERE hash = ?`).bind(hash).first())?.telefone ||
      null;
    // O webhook vale para todas as lojas da conta: só produto da Sophya entra na recuperação.
    const produto = (ev.products || []).map((p) => p?.title || p?.variation?.title || "").filter(Boolean).join(" | ").slice(0, 300);
    const daSophia = new RegExp(env.PRODUTO_FILTRO || "soph|assinatura digital", "i").test(produto);
    await env.DB.prepare(
      `INSERT INTO pix (hash, link, telefone, nome, valor, codigo, qr, loja, oferta, produto, criado_em, enviar_em, estado, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (hash) DO NOTHING`,
    )
      .bind(
        hash,
        idAleatorio(),
        telefone,
        String(ev.customer?.name || "").slice(0, 120),
        Number(ev.amount_total ?? ev.amount) || 0,
        String(ev.pix?.pix_qr_code || "").slice(0, 1000) || null,
        qrBase64(ev.pix?.pix_base64),
        loja,
        ofertaDe(ev),
        produto || null,
        agora,
        agora + HORARIOS[0].aposMin * MIN,
        !daSophia ? "outro_produto" : telefone ? "aguardando" : "sem_telefone",
        agora,
      )
      .run();
    console.log(`unico: PIX ${hash} ${daSophia ? (telefone ? "na fila" : "sem telefone") : "de outro produto (ignorado)"}`);
  } else if (evento === "transaction.paid" || status === "paid") {
    // Se o "pago" chegar antes do "aguardando", a linha já nasce paga e o aviso atrasado é ignorado.
    await env.DB.prepare(
      `INSERT INTO pix (hash, link, criado_em, enviar_em, estado, atualizado_em) VALUES (?, ?, ?, ?, 'pago', ?)
       ON CONFLICT (hash) DO UPDATE SET
         estado = CASE WHEN enviadas > 0 THEN 'recuperado' ELSE 'pago' END,
         atualizado_em = excluded.atualizado_em
       WHERE estado NOT IN ('pago', 'recuperado')`,
    )
      .bind(hash, idAleatorio(), agora, agora, agora)
      .run();
    console.log(`unico: PIX ${hash} pago`);
    await acessoPorWhatsApp(env, hash, normalizarTelefone(ev.customer?.phone_number, ev.customer?.phone_coutry_code)).catch((e) =>
      console.error(`acesso: PIX ${hash}`, e),
    );
  } else if (status === "cancelled") {
    // PIX cancelado = código sem valor. As mensagens com código param; a de "gerar outro" ainda sai.
    await env.DB.prepare(`UPDATE pix SET vencido = 1, atualizado_em = ? WHERE hash = ?`).bind(agora, hash).run();
  } else if (RECUSADAS.has(status)) {
    await env.DB.prepare(
      `UPDATE pix SET estado = 'cancelado', atualizado_em = ? WHERE hash = ? AND estado IN ('aguardando', 'erro')`,
    )
      .bind(agora, hash)
      .run();
  }
  return texto("ok");
}

function lojaDe(ev) {
  const s = ev?.store;
  if (!s) return null;
  return String(typeof s === "object" ? s.hash || s.id || "" : s) || null;
}

// O checkout de cada oferta é pay.unicopag.com.br/<hash da variação>.
function ofertaDe(ev) {
  const link = String(ev?.link_checkout || "");
  const m = link.match(/^https:\/\/pay\.unicopag\.com\.br\/([A-Za-z0-9]{4,40})/);
  if (m) return m[1];
  const v = String(ev?.products?.[0]?.variation?.hash || "");
  return /^[A-Za-z0-9]{4,40}$/.test(v) ? v : null;
}

async function kapso(env, caminho, metodo = "GET", corpo) {
  const r = await fetch(`https://api.kapso.ai/platform/v1${caminho}`, {
    method: metodo,
    headers: { "x-api-key": env.KAPSO_API_KEY, accept: "application/json", ...(corpo ? { "content-type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try {
    dados = await r.json();
  } catch {}
  return { status: r.status, dados };
}

async function unico(env, caminho, metodo = "GET", corpo) {
  if (!env.UNICO_API_TOKEN) return { status: 0, dados: { erro: "Falta o segredo UNICO_API_TOKEN" } };
  const r = await fetch(`${UNICO_API}${caminho}`, {
    method: metodo,
    headers: {
      authorization: `Bearer ${env.UNICO_API_TOKEN}`,
      accept: "application/json",
      ...(corpo ? { "content-type": "application/json" } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try {
    dados = await r.json();
  } catch {}
  return { status: r.status, dados };
}

async function statusNaUnico(env, hash) {
  if (!env.UNICO_API_TOKEN) return null;
  try {
    const r = await fetch(`${UNICO_API}/transactions/${encodeURIComponent(hash)}`, {
      headers: { authorization: `Bearer ${env.UNICO_API_TOKEN}`, accept: "application/json" },
    });
    if (!r.ok) {
      console.warn(`unico: GET /transactions/${hash} respondeu ${r.status}`);
      return null;
    }
    const d = await r.json();
    return String(d?.payment_status || d?.data?.payment_status || "") || null;
  } catch (erro) {
    console.warn("unico: falha ao conferir venda", erro);
    return null;
  }
}

// ---------------------------------------------------------------- fila

async function processarFila(env) {
  const agora = Date.now();
  // Situação dos modelos na Meta, no máximo a cada 15 min.
  const ultima = await env.DB.prepare(`SELECT MAX(atualizado_em) AS t FROM modelos`).first();
  if (temWhatsApp(env) && env.WABA_ID && (!ultima?.t || ultima.t < agora - 15 * MIN)) {
    await sincronizarModelos(env).catch((e) => console.error("modelos: falha ao sincronizar", e));
  }
  await testarAprovados(env).catch((e) => console.error("teste: falha", e));
  const aprovados = await modelosAprovados(env);

  // Sem WhatsApp ou sem nenhum modelo aprovado, a fila só espera (quem passar do ponto pula etapas depois).
  const pronto = temWhatsApp(env) && env.PHONE_NUMBER_ID && aprovados.size > 0;
  const { results } = !pronto
    ? { results: [] }
    : await env.DB.prepare(`SELECT * FROM pix WHERE estado = 'aguardando' AND enviar_em <= ? ORDER BY enviar_em LIMIT ?`)
        .bind(agora, LOTE)
        .all();

  let processados = 0;
  for (const pix of results) {
    // Pega a linha para si: se outro cron já pegou, pula.
    const pego = await env.DB.prepare(
      `UPDATE pix SET estado = 'enviando', atualizado_em = ? WHERE hash = ? AND estado = 'aguardando'`,
    )
      .bind(Date.now(), pix.hash)
      .run();
    if (pego.meta?.changes) {
      processados++;
      await avancar(env, pix, aprovados).catch((e) => console.error(`fila: PIX ${pix.hash}`, e));
    }
  }

  // Dados do comprador não ficam guardados à toa: o código some depois de 2 dias e a linha depois de 90.
  await env.DB.batch([
    env.DB.prepare(`UPDATE pix SET codigo = NULL, qr = NULL WHERE criado_em < ? AND (codigo IS NOT NULL OR qr IS NOT NULL)`).bind(
      agora - 2 * 24 * 60 * MIN,
    ),
    env.DB.prepare(`DELETE FROM pix WHERE criado_em < ?`).bind(agora - 90 * 24 * 60 * MIN),
    env.DB.prepare(`DELETE FROM envios WHERE enviado_em < ?`).bind(agora - 90 * 24 * 60 * MIN),
    // Conversas do WhatsApp ficam 30 dias (a assistente só lê as últimas 24 h).
    env.DB.prepare(`DELETE FROM conversa WHERE em < ?`).bind(agora - 30 * 24 * 60 * MIN),
    // Linha presa em "enviando" (o cron caiu no meio): volta para a fila.
    env.DB.prepare(`UPDATE pix SET estado = 'aguardando' WHERE estado = 'enviando' AND atualizado_em < ?`).bind(agora - 10 * MIN),
    // Batimento: prova no /admin de que o cron está rodando e se a fila está ligada.
    env.DB.prepare(
      `INSERT INTO sistema (chave, valor, atualizado_em) VALUES ('cron', ?, ?)
       ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
    ).bind(JSON.stringify({ fila_ligada: Boolean(pronto), modelos_aprovados: aprovados.size, processados }), agora),
  ]);
}

async function avancar(env, pix, aprovados) {
  const agora = Date.now();
  const contato = await env.DB.prepare(`SELECT saiu_em FROM contatos WHERE telefone = ?`).bind(pix.telefone).first();
  if (contato?.saiu_em) return atualizar(env, pix.hash, { estado: "saiu", detalhe: "a pessoa pediu para sair" });
  const status = await statusNaUnico(env, pix.hash);
  if (status === "paid") return atualizar(env, pix.hash, { estado: pix.enviadas > 0 ? "recuperado" : "pago", detalhe: "pago (conferido na Unico Pag)" });
  if (status && RECUSADAS.has(status)) return atualizar(env, pix.hash, { estado: "cancelado", detalhe: `${status} (conferido na Unico Pag)` });

  const codigoVale = !pix.vencido && status !== "cancelled" && agora < pix.criado_em + num(env.VALIDADE_MIN, 360) * MIN - 10 * MIN;
  // Pula a mensagem com código se o código venceu, e qualquer uma que passou mais de 2 h do horário
  // (fila parada, WhatsApp ligado depois): ninguém recebe "seu Pix de ontem" três dias depois.
  const atrasada = (k) => agora > pix.criado_em + (HORARIOS[k].aposMin + 120) * MIN;
  let i = pix.etapa;
  while (i < HORARIOS.length && ((HORARIOS[i].codigo && !codigoVale) || atrasada(i))) i++;
  if (i >= HORARIOS.length) return atualizar(env, pix.hash, { estado: pix.enviadas > 0 ? "enviado" : "expirado", etapa: i });
  if (i !== pix.etapa) {
    const quando = pix.criado_em + HORARIOS[i].aposMin * MIN;
    if (quando > agora) return atualizar(env, pix.hash, { estado: "aguardando", etapa: i, enviar_em: quando, tentativas: 0 });
  }

  const escolha = escolherModelo(pix, i, aprovados);
  if (!escolha) return proxima(env, pix, i, { detalhe: `msg ${i + 1}: nenhum modelo aprovado nesta etapa` });

  const r = await enviarModelo(env, pix, escolha.modelo, i);
  if (r.ok) {
    console.log(`fila: PIX ${pix.hash} mensagem ${i + 1} (${escolha.modelo}) enviada`);
    await env.DB.prepare(`INSERT INTO envios (hash, etapa, linha, modelo, wamid, enviado_em) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(pix.hash, i, escolha.linha, escolha.modelo, r.id, Date.now())
      .run();
    return proxima(env, pix, i, { enviadas: pix.enviadas + 1, linha: escolha.linha, detalhe: `${escolha.modelo} · ${r.id}` });
  }
  if (r.temporario && pix.tentativas < 4) {
    console.warn(`fila: PIX ${pix.hash} mensagem ${i + 1} vai tentar de novo: ${r.erro}`);
    return atualizar(env, pix.hash, { estado: "aguardando", etapa: i, enviar_em: agora + 2 ** pix.tentativas * 2 * MIN, tentativas: pix.tentativas + 1, detalhe: r.erro });
  }
  console.error(`fila: PIX ${pix.hash} mensagem ${i + 1} não enviada: ${r.erro}`);
  // A Meta segurou só esta mensagem (limite de marketing por pessoa) ou o modelo saiu do ar: segue a sequência.
  if (r.pular) return proxima(env, pix, i, { linha: escolha.linha, detalhe: r.erro });
  return atualizar(env, pix.hash, { estado: "erro", etapa: i, detalhe: r.erro });
}

// Linha do PIX (sorteada uma vez, com peso, entre as que têm modelo aprovado agora) e a variação
// dessa etapa (sorteio fixo pelo hash). Sem nada aprovado na linha, usa a reserva dela só nesta etapa.
function escolherModelo(pix, i, aprovados) {
  // Modelo com o código na mensagem só serve para PIX que tem o código guardado.
  const serve = (m) => aprovados.has(m) && (pix.codigo || !MODELOS[m]?.campos.includes("codigo"));
  const naEtapa = (l) => (l?.etapas[i] || []).filter(serve);
  let linha = LINHAS.find((l) => l.nome === pix.linha);
  if (!linha) {
    const elegiveis = LINHAS.filter((l) => l.peso > 0 && naEtapa(l).length);
    const total = elegiveis.reduce((s, l) => s + l.peso, 0);
    let r = total ? sorteio(pix.hash) % total : 0;
    linha = elegiveis.find((l) => (r -= l.peso) < 0);
  }
  let opcoes = naEtapa(linha);
  let nomeLinha = linha?.nome || null;
  if (!opcoes.length) {
    const reserva = (linha?.reserva || []).map((n) => LINHAS.find((l) => l.nome === n)).find((l) => naEtapa(l).length);
    if (!reserva) return null;
    opcoes = naEtapa(reserva);
  }
  return { linha: nomeLinha, modelo: opcoes[sorteio(`${pix.hash}:${i}`) % opcoes.length] };
}

// Agenda a etapa seguinte (nunca menos de 30 min depois da última, para não mandar duas seguidas).
function proxima(env, pix, i, campos) {
  const j = i + 1;
  const enviadas = campos.enviadas ?? pix.enviadas;
  if (j >= HORARIOS.length) return atualizar(env, pix.hash, { ...campos, estado: enviadas > 0 ? "enviado" : "erro", etapa: j, tentativas: 0 });
  const quando = Math.max(pix.criado_em + HORARIOS[j].aposMin * MIN, Date.now() + 30 * MIN);
  return atualizar(env, pix.hash, { ...campos, estado: "aguardando", etapa: j, enviar_em: quando, tentativas: 0 });
}

const CAMPOS = new Set(["estado", "etapa", "enviadas", "enviar_em", "tentativas", "detalhe", "linha"]);
function atualizar(env, hash, campos) {
  const chaves = Object.keys(campos).filter((k) => CAMPOS.has(k));
  const valores = chaves.map((k) => (k === "detalhe" ? String(campos[k] ?? "").slice(0, 500) : campos[k]));
  // Só mexe na linha que este cron pegou (ou no teste): um "pago" que chegou no meio do envio prevalece.
  return env.DB.prepare(
    `UPDATE pix SET ${chaves.map((k) => `${k} = ?`).join(", ")}, atualizado_em = ? WHERE hash = ? AND estado IN ('enviando', 'teste')`,
  )
    .bind(...valores, Date.now(), hash)
    .run();
}

// ---------------------------------------------------------------- WhatsApp (Cloud API)

function temWhatsApp(env) {
  return Boolean(env.KAPSO_API_KEY || env.WHATSAPP_TOKEN);
}

// API da Meta, pela Kapso (com KAPSO_API_KEY) ou direto (com WHATSAPP_TOKEN). Os caminhos são os mesmos.
async function graph(env, caminho, metodo = "GET", corpo, direto = false) {
  const kapso = Boolean(env.KAPSO_API_KEY) && !(direto && env.WHATSAPP_TOKEN);
  const base = env.GRAPH_BASE || (kapso ? "https://api.kapso.ai/meta/whatsapp" : "https://graph.facebook.com");
  const versao = kapso ? env.KAPSO_GRAPH_VERSION || "v24.0" : env.GRAPH_VERSION || "v23.0";
  const r = await fetch(`${base}/${versao}/${caminho}`, {
    method: metodo,
    headers: {
      ...(kapso ? { "x-api-key": env.KAPSO_API_KEY } : { authorization: `Bearer ${env.WHATSAPP_TOKEN}` }),
      ...(corpo ? { "content-type": "application/json" } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try {
    dados = await r.json();
  } catch {}
  return { status: r.status, dados };
}

async function enviarModelo(env, pix, nome, i) {
  const m = MODELOS[nome];
  if (!m) return { ok: false, erro: `modelo ${nome} não existe` };
  if (!temWhatsApp(env) || !env.PHONE_NUMBER_ID) return { ok: false, temporario: true, erro: "WhatsApp ainda não configurado" };
  const valores = {
    nome: primeiroNome(pix.nome) || semNome(nome),
    valor: reais(pix.valor),
    pedido: `#${String(pix.hash).slice(0, 12).toUpperCase()}`,
    validade: validade(env, pix),
    // A Meta não aceita quebra de linha nem 4+ espaços seguidos dentro de uma variável.
    codigo: String(pix.codigo || "").replace(/\s+/g, " ").trim(),
  };
  let r;
  try {
    r = await graph(env, `${env.PHONE_NUMBER_ID}/messages`, "POST", {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: pix.telefone,
      type: "template",
      template: {
        name: nome,
        language: { code: "pt_BR" },
        components: [
          { type: "body", parameters: m.campos.map((c) => ({ type: "text", text: valores[c] })) },
          // .<n> no fim do link diz qual mensagem levou ao clique.
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: `${pix.link}.${i + 1}` }] },
        ],
      },
    });
  } catch (erro) {
    return { ok: false, temporario: true, erro: `rede: ${erro}` };
  }
  const id = r.dados?.messages?.[0]?.id;
  if (r.status === 200 && id) return { ok: true, id };
  const e = r.dados?.error || {};
  const codigo = Number(e.code);
  // 130429/131056/80007: limite de envio; 131000/131016/1/2/4: falha passageira da Meta; 5xx: idem.
  const temporario = r.status >= 500 || [1, 2, 4, 80007, 130429, 131000, 131016, 131056].includes(codigo);
  // 131049: a Meta segurou esta mensagem de marketing para essa pessoa. 132000-132016: problema no modelo
  // (pausado, desativado, parâmetros): o próximo horário pode usar outro.
  const pular = codigo === 131049 || (codigo >= 132000 && codigo <= 132016);
  const detalhe = e.error_data?.details ? ` (${e.error_data.details})` : "";
  return { ok: false, temporario, pular, erro: `msg ${i + 1} · ${nome} · ${codigo || r.status}: ${e.message || "erro"}${detalhe}` };
}

function definicao(env, nome) {
  const m = MODELOS[nome];
  const site = env.SITE || "https://pix.mundodesophya.com";
  const exemplos = {
    nome: "Lucas",
    valor: "R$ 29,90",
    pedido: "#K3J9A8B7C6",
    validade: "30/11 às 21:40",
    codigo: CODIGO_EXEMPLO,
  };
  const componentes = [];
  if (m.cabecalho) componentes.push({ type: "HEADER", format: "TEXT", text: m.cabecalho });
  componentes.push({ type: "BODY", text: m.texto, example: { body_text: [m.campos.map((c) => exemplos[c])] } });
  if (m.rodape) componentes.push({ type: "FOOTER", text: m.rodape });
  componentes.push({
    type: "BUTTONS",
    buttons: [{ type: "URL", text: m.botao, url: `${site}/p/{{1}}`, example: [`${site}/p/${LINK_EXEMPLO}.1`] }],
  });
  return { name: nome, language: "pt_BR", category: m.categoria, components: componentes };
}

async function sincronizarModelos(env) {
  const r = await graph(env, `${env.WABA_ID}/message_templates?fields=name,status,category,rejected_reason,language&limit=250`);
  const lista = r.dados?.data;
  if (!Array.isArray(lista)) throw new Error(`Meta respondeu ${r.status}: ${JSON.stringify(r.dados).slice(0, 300)}`);
  const agora = Date.now();
  const nossos = lista.filter((t) => MODELOS[t.name] && t.language === "pt_BR");
  const vistos = new Set(nossos.map((t) => t.name));
  await env.DB.batch([
    ...nossos.map((t) =>
      env.DB.prepare(
        `INSERT INTO modelos (nome, status, categoria, motivo, atualizado_em) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (nome) DO UPDATE SET status = excluded.status, categoria = excluded.categoria, motivo = excluded.motivo, atualizado_em = excluded.atualizado_em`,
      ).bind(t.name, t.status, t.category, t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null, agora),
    ),
    ...Object.keys(MODELOS)
      .filter((n) => !vistos.has(n))
      .map((n) =>
        env.DB.prepare(
          `INSERT INTO modelos (nome, status, atualizado_em) VALUES (?, 'NAO_CRIADO', ?)
           ON CONFLICT (nome) DO UPDATE SET status = 'NAO_CRIADO', categoria = NULL, motivo = NULL, atualizado_em = excluded.atualizado_em`,
        ).bind(n, agora),
      ),
    // Modelo tirado da biblioteca (texto trocado, nome corrigido) sai do painel também.
    env.DB.prepare(`DELETE FROM modelos WHERE nome NOT IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(Object.keys(MODELOS))),
  ]);
}

async function modelosAprovados(env) {
  const { results } = await env.DB.prepare(`SELECT nome FROM modelos WHERE status = 'APPROVED'`).all();
  return new Set(results.map((l) => l.nome).filter((n) => MODELOS[n]));
}

// Cada modelo que a Meta aprova vai uma vez para o número de teste (segredo TESTE_PARA), sem ninguém
// precisar ficar olhando: é o aviso de que a fila ligou e a prova de como a mensagem chega.
async function testarAprovados(env) {
  const para = normalizarTelefone(env.TESTE_PARA || "");
  if (!para || !temWhatsApp(env) || !env.PHONE_NUMBER_ID) return;
  const { results } = await env.DB.prepare(`SELECT nome FROM modelos WHERE status = 'APPROVED' AND testado_em IS NULL`).all();
  const quais = [];
  for (const { nome } of results) {
    if (!MODELOS[nome]) continue;
    // Pega o modelo para si antes de mandar: dois crons juntos não mandam o mesmo teste duas vezes.
    const pego = await env.DB.prepare(`UPDATE modelos SET testado_em = ? WHERE nome = ? AND testado_em IS NULL`).bind(Date.now(), nome).run();
    if (pego.meta?.changes) quais.push(nome);
  }
  if (!quais.length) return;
  const r = await enviarTeste(env, para, quais, "Lucas");
  for (const x of r.resultado) if (!x.ok) console.error(`teste: ${x.modelo}: ${x.erro}`);
}

async function enviarTeste(env, para, quais, nome) {
  const agora = Date.now();
  const pix = {
    hash: `teste${agora.toString(36)}`,
    link: idAleatorio(),
    telefone: para,
    nome,
    valor: 2990,
    criado_em: agora,
    codigo: "00020126360014br.gov.bcb.pix0114TESTE-NAO-PAGUE5204000053039865802BR5905TESTE6009SAO PAULO6304ABCD",
  };
  await env.DB.prepare(
    `INSERT INTO pix (hash, link, telefone, nome, valor, codigo, oferta, criado_em, enviar_em, estado, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'teste', ?)`,
  )
    .bind(pix.hash, pix.link, pix.telefone, pix.nome, pix.valor, pix.codigo, "9vojh2ujyf", agora, agora, agora)
    .run();
  const saida = [];
  for (const modelo of quais) {
    const i = Math.max(0, LINHAS.flatMap((l) => l.etapas.map((p, k) => (p.includes(modelo) ? k : -1))).find((k) => k >= 0) ?? 0);
    const r = await enviarModelo(env, pix, modelo, i);
    if (r.ok) {
      await env.DB.prepare(`INSERT INTO envios (hash, etapa, modelo, wamid, enviado_em, teste) VALUES (?, ?, ?, ?, ?, 1)`)
        .bind(pix.hash, i, modelo, r.id, Date.now())
        .run();
    }
    saida.push({ modelo, ok: r.ok, ...(r.ok ? {} : { erro: r.erro }) });
  }
  return { resultado: saida, pagina: `${env.SITE || ""}/p/${pix.link}` };
}

// ---------------------------------------------------------------- contatos

// Link do acesso de uma venda paga ({hash} = código da venda), o mesmo que a Meu Exclusivo mostra.
function linkDeAcesso(env, hash) {
  return env.ACESSO_LINK ? env.ACESSO_LINK.replace("{hash}", encodeURIComponent(hash)) : null;
}

// Guarda o contato e liga o WhatsApp ao PIX (a linha pode ainda não existir: o aviso da Unico Pag chega
// depois e pega o número em contato_pix). Pedir para receber o acesso também desfaz um "SAIR" antigo.
async function ligarContato(env, c) {
  const agora = Date.now();
  const comandos = [
    env.DB.prepare(
      `INSERT INTO contatos (telefone, nome, origem, aceita_pedido, aceita_novidades, visitor_id, utm_source, utm_campaign, ultimo_hash, conversou_em, criado_em, atualizado_em)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (telefone) DO UPDATE SET
         nome = COALESCE(excluded.nome, contatos.nome),
         aceita_pedido = 1,
         aceita_novidades = MAX(contatos.aceita_novidades, excluded.aceita_novidades),
         visitor_id = COALESCE(contatos.visitor_id, excluded.visitor_id),
         utm_source = COALESCE(contatos.utm_source, excluded.utm_source),
         utm_campaign = COALESCE(contatos.utm_campaign, excluded.utm_campaign),
         ultimo_hash = COALESCE(excluded.ultimo_hash, contatos.ultimo_hash),
         conversou_em = COALESCE(excluded.conversou_em, contatos.conversou_em),
         saiu_em = NULL,
         atualizado_em = excluded.atualizado_em`,
    ).bind(
      c.telefone,
      c.nome || null,
      c.origem,
      c.novidades ? 1 : 0,
      c.visitor_id || null,
      c.utm_source || null,
      c.utm_campaign || null,
      c.hash || null,
      c.conversou ? agora : null,
      agora,
      agora,
    ),
  ];
  if (c.hash) {
    comandos.push(
      env.DB.prepare(
        `INSERT INTO contato_pix (hash, telefone, criado_em) VALUES (?, ?, ?) ON CONFLICT (hash) DO UPDATE SET telefone = excluded.telefone`,
      ).bind(c.hash, c.telefone, agora),
      env.DB.prepare(
        `UPDATE pix SET telefone = ?, estado = CASE WHEN estado IN ('sem_telefone', 'saiu') THEN 'aguardando' ELSE estado END, atualizado_em = ?
         WHERE hash = ? AND estado IN ('sem_telefone', 'saiu', 'aguardando')`,
      ).bind(c.telefone, agora, c.hash),
    );
  }
  await env.DB.batch(comandos);
}

// Da Meu Exclusivo (Worker da página, que já conferiu que o PIX é de quem está na tela):
// {hash, telefone, novidades, visitor_id, utm_source, utm_campaign}
async function receberContato(request, env) {
  let c;
  try {
    c = await request.json();
  } catch {
    return json({ erro: "corpo inválido" }, 400);
  }
  const telefone = normalizarTelefone(c.telefone);
  if (!telefone) return json({ erro: "telefone inválido" }, 400);
  const hash = /^[A-Za-z0-9]{4,40}$/.test(String(c.hash || "")) ? String(c.hash) : null;
  const curto = (v) => (v == null ? null : String(v).slice(0, 120));
  await ligarContato(env, {
    telefone,
    hash,
    origem: "pix",
    novidades: c.novidades === true,
    visitor_id: curto(c.visitor_id),
    utm_source: curto(c.utm_source),
    utm_campaign: curto(c.utm_campaign),
  });
  // Já pago (a pessoa deixou o número depois de pagar): manda o acesso agora.
  if (hash) await acessoPorWhatsApp(env, hash).catch((e) => console.error(`acesso: PIX ${hash}`, e));
  console.log(`contato: WhatsApp deixado na tela do PIX ${hash || "-"}${c.novidades === true ? " (aceita novidades)" : ""}`);
  return json({ ok: true });
}

// Etapas da página (a mesma lista de src/dinamico.js da Meu Exclusivo; significado no LEIA-ME.md).
const ETAPA = /^(18|assinar|previa|stories|bloqueada|planos|checkout|saiu_gerando|qr_falhou|copiou|falha_[a-z0-9]{1,8})$/;

// Contagem própria do funil, mandada pelo Worker da Meu Exclusivo (src/pix.js): uma visita por visitante
// por dia, e cada PIX gerado na página com o visitante que gerou. visitante = resumo de IP + navegador.
async function receberFunil(tipo, request, env) {
  let c;
  try {
    c = await request.json();
  } catch {
    return json({ erro: "corpo inválido" }, 400);
  }
  const v = String(c.visitante || "");
  if (!/^[0-9a-f]{8,32}$/.test(v)) return json({ erro: "visitante inválido" }, 400);
  const agora = Date.now();
  const dia = new Date(agora).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  if (tipo === "visita") {
    // Abertura automática do app (prefetch) não vira visita de verdade; se a pessoa abrir depois, passa a ser.
    await env.DB.prepare(
      `INSERT INTO visitas (visitante, dia, origem, ref, prefetch, criado_em) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (visitante, dia) DO UPDATE SET prefetch = MIN(visitas.prefetch, excluded.prefetch),
         origem = COALESCE(visitas.origem, excluded.origem), ref = COALESCE(visitas.ref, excluded.ref)`,
    )
      .bind(v, dia, String(c.origem || "").slice(0, 40) || null, c.ref ? String(c.ref).slice(0, 60) : null, c.prefetch ? 1 : 0, agora)
      .run();
    return json({ ok: true });
  }
  if (tipo === "evento") {
    const etapa = String(c.etapa || "");
    if (!ETAPA.test(etapa)) return json({ erro: "etapa inválida" }, 400);
    await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO etapas (visitante, dia, etapa, criado_em) VALUES (?, ?, ?, ?)`).bind(v, dia, etapa, agora),
      // Passou pelo 18+ ou tocou em assinar: é visita de verdade, mesmo que a primeira tenha sido automática.
      env.DB.prepare(
        `INSERT INTO visitas (visitante, dia, prefetch, criado_em) VALUES (?, ?, 0, ?) ON CONFLICT (visitante, dia) DO UPDATE SET prefetch = 0`,
      ).bind(v, dia, agora),
    ]);
    return json({ ok: true });
  }
  if (!/^[A-Za-z0-9]{4,40}$/.test(String(c.hash || ""))) return json({ erro: "hash inválido" }, 400);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO pix_origem (hash, visitante, visitor_id, plano, valor, dia, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(String(c.hash), v, c.visitor_id ? String(c.visitor_id).slice(0, 64) : null, String(c.plano || "").slice(0, 30), Math.round(Number(c.valor) * 100) || null, dia, agora),
    // Quem gera PIX também visitou (a visita pode não ter sido contada, ex.: página aberta antes da meia-noite).
    env.DB.prepare(`INSERT OR IGNORE INTO visitas (visitante, dia, criado_em) VALUES (?, ?, ?)`).bind(v, dia, agora),
  ]);
  return json({ ok: true });
}

// Funil por dia (últimos 14), em pessoas: visitantes (sem as aberturas automáticas), passaram pelo 18+, viram
// prévia ou stories, viram os planos, tocaram em assinar, foram para o checkout, saíram enquanto o PIX era
// gerado, tiveram falha ao gerar, geraram PIX (e quantos), QR que não abriu, copiaram o código, pagaram.
async function funil(env) {
  const { results } = await env.DB.prepare(
    `SELECT v.dia,
            SUM(v.prefetch = 0) AS visitantes,
            SUM(v.prefetch = 1) AS aberturas_automaticas,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa = '18') AS passaram_18,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa IN ('previa', 'stories')) AS viram_previa,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa = 'planos') AS viram_planos,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa = 'assinar') AS tocaram_assinar,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa = 'checkout') AS foram_checkout,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa = 'saiu_gerando') AS sairam_gerando,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa LIKE 'falha%') AS pix_falhou,
            (SELECT GROUP_CONCAT(DISTINCT e.etapa) FROM etapas e WHERE e.dia = v.dia AND e.etapa LIKE 'falha%') AS motivos_falha,
            (SELECT COUNT(DISTINCT o.visitante) FROM pix_origem o WHERE o.dia = v.dia) AS geraram_pix,
            (SELECT COUNT(*) FROM pix_origem o WHERE o.dia = v.dia) AS pix_gerados,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa = 'qr_falhou') AS qr_falhou,
            (SELECT COUNT(DISTINCT e.visitante) FROM etapas e WHERE e.dia = v.dia AND e.etapa = 'copiou') AS copiaram,
            (SELECT COUNT(*) FROM pix_origem o JOIN pix p ON p.hash = o.hash WHERE o.dia = v.dia AND p.estado IN ('pago', 'recuperado')) AS pix_pagos,
            (SELECT COUNT(DISTINCT o.visitante) FROM pix_origem o JOIN pix p ON p.hash = o.hash WHERE o.dia = v.dia AND p.estado IN ('pago', 'recuperado')) AS pagaram
     FROM visitas v GROUP BY v.dia ORDER BY v.dia DESC LIMIT 14`,
  ).all();
  return results.map((l) => ({
    ...l,
    pct_passaram_18: l.visitantes ? +((100 * l.passaram_18) / l.visitantes).toFixed(1) : null,
    pct_geraram_pix: l.visitantes ? +((100 * l.geraram_pix) / l.visitantes).toFixed(1) : null,
    pct_pagaram_de_quem_gerou: l.geraram_pix ? +((100 * l.pagaram) / l.geraram_pix).toFixed(1) : null,
    pix_por_quem_gerou: l.geraram_pix ? +(l.pix_gerados / l.geraram_pix).toFixed(2) : null,
  }));
}

// Pago e com WhatsApp conhecido: manda o acesso uma vez (modelo de ACESSO aprovado; sem ele, fica para depois).
async function acessoPorWhatsApp(env, hash, telefoneDoAviso) {
  if (!linkDeAcesso(env, hash) || !temWhatsApp(env) || !env.PHONE_NUMBER_ID) return;
  const pix = await env.DB.prepare(`SELECT * FROM pix WHERE hash = ?`).bind(hash).first();
  if (!pix || pix.acesso_em || !["pago", "recuperado"].includes(pix.estado)) return;
  const telefone =
    pix.telefone || telefoneDoAviso || (await env.DB.prepare(`SELECT telefone FROM contato_pix WHERE hash = ?`).bind(hash).first())?.telefone;
  if (!telefone) return;
  const contato = await env.DB.prepare(`SELECT saiu_em, conversou_em, nome FROM contatos WHERE telefone = ?`).bind(telefone).first();
  if (contato?.saiu_em) return;
  // A pessoa mandou mensagem nas últimas 24 h ("Me chama no WhatsApp"): o acesso vai como texto livre,
  // sem depender de modelo aprovado.
  if (contato?.conversou_em && Date.now() - contato.conversou_em < 23.5 * 60 * MIN) {
    const pego = await env.DB.prepare(`UPDATE pix SET acesso_em = ?, telefone = ? WHERE hash = ? AND acesso_em IS NULL`).bind(Date.now(), telefone, hash).run();
    if (!pego.meta?.changes) return;
    const nome = primeiroNome(pix.nome) || primeiroNome(contato.nome) || "amor";
    const ok = await enviarTexto(env, telefone, `${nome}, recebi o seu pagamento! ✅💕\n\nSeu acesso tá aqui: ${linkDeAcesso(env, hash)}\n\nGuarda esta mensagem pra entrar de novo quando quiser 😘`);
    if (!ok) return env.DB.prepare(`UPDATE pix SET acesso_em = NULL WHERE hash = ?`).bind(hash).run();
    await guardarConversa(env, telefone, "assistant", `[mandei o link do acesso: pagamento confirmado]`);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO envios (hash, etapa, linha, modelo, wamid, enviado_em) VALUES (?, 8, 'acesso', 'texto_livre', NULL, ?)`).bind(hash, Date.now()),
      env.DB.prepare(`UPDATE contatos SET comprou = 1, atualizado_em = ? WHERE telefone = ?`).bind(Date.now(), telefone),
    ]);
    return console.log(`acesso: PIX ${hash} acesso enviado (texto livre)`);
  }
  const aprovados = await modelosAprovados(env);
  const opcoes = ACESSO.filter((m) => aprovados.has(m));
  if (!opcoes.length) return console.warn(`acesso: PIX ${hash} pago, mas nenhum modelo de acesso aprovado ainda`);
  // Pega o envio para si: dois avisos de "pago" juntos não mandam o acesso duas vezes.
  const pego = await env.DB.prepare(`UPDATE pix SET acesso_em = ?, telefone = ? WHERE hash = ? AND acesso_em IS NULL`)
    .bind(Date.now(), telefone, hash)
    .run();
  if (!pego.meta?.changes) return;
  const modelo = opcoes[sorteio(hash) % opcoes.length];
  const r = await enviarModelo(env, { ...pix, telefone }, modelo, 8);
  if (!r.ok) {
    await env.DB.prepare(`UPDATE pix SET acesso_em = NULL WHERE hash = ?`).bind(hash).run();
    return console.error(`acesso: PIX ${hash}: ${r.erro}`);
  }
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO envios (hash, etapa, linha, modelo, wamid, enviado_em) VALUES (?, 8, 'acesso', ?, ?, ?)`).bind(hash, modelo, r.id, Date.now()),
    env.DB.prepare(`UPDATE contatos SET comprou = 1, atualizado_em = ? WHERE telefone = ?`).bind(Date.now(), telefone),
  ]);
  console.log(`acesso: PIX ${hash} acesso enviado (${modelo})`);
}

// Texto livre (só vale dentro das 24 h depois da última mensagem da pessoa).
async function enviarTexto(env, para, texto) {
  const r = await graph(env, `${env.PHONE_NUMBER_ID}/messages`, "POST", {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "text",
    text: { body: texto, preview_url: true },
  });
  if (r.status !== 200) console.error(`whatsapp: resposta para ${para.slice(0, 4)}… falhou`, r.status, JSON.stringify(r.dados).slice(0, 300));
  return r.status === 200;
}

const PALAVRAS_SAIR = /^\s*(sair|parar|pare|stop|cancelar|descadastrar|remover|nao quero|não quero)\b/i;

// Mensagens que chegam no número da Sophya (Kapso, webhook no formato da Meta). Responde 200 na hora.
async function receberWhatsApp(request, env, ctx) {
  let corpo;
  try {
    corpo = await request.json();
  } catch {
    return texto("ok");
  }
  const mensagens = [];
  for (const entrada of corpo?.entry || []) {
    for (const mudanca of entrada?.changes || []) {
      const v = mudanca?.value || {};
      const nomes = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile?.name]));
      for (const m of v.messages || []) mensagens.push({ ...m, nome: nomes[m.from] });
    }
  }
  if (mensagens.length) ctx.waitUntil(Promise.all(mensagens.map((m) => tratarMensagem(env, m).catch((e) => console.error("whatsapp:", e)))));
  return texto("ok");
}

async function tratarMensagem(env, m) {
  const telefone = normalizarTelefone(m.from);
  if (!telefone || !m.id) return;
  // A mesma mensagem pode chegar de novo (reenvio do webhook): trata uma vez só.
  const nova = await env.DB.prepare(`INSERT OR IGNORE INTO recebidas (wamid, recebida_em) VALUES (?, ?)`).bind(m.id, Date.now()).run();
  if (!nova.meta?.changes) return;
  const corpo = String(m.text?.body || m.button?.text || m.interactive?.button_reply?.title || "").trim();
  const agora = Date.now();
  // Histórico da conversa (o que a assistente lê). Áudio, foto etc. entram como uma nota.
  const tipos = { audio: "um áudio", image: "uma foto", video: "um vídeo", sticker: "uma figurinha", document: "um arquivo", location: "uma localização" };
  await guardarConversa(env, telefone, "user", corpo || `[a pessoa mandou ${tipos[m.type] || "uma mensagem que não é texto"}]`);
  await env.DB.prepare(
    `INSERT INTO contatos (telefone, nome, origem, aceita_pedido, conversou_em, criado_em, atualizado_em) VALUES (?, ?, 'whatsapp', 1, ?, ?, ?)
     ON CONFLICT (telefone) DO UPDATE SET nome = COALESCE(contatos.nome, excluded.nome), conversou_em = excluded.conversou_em, atualizado_em = excluded.atualizado_em`,
  )
    .bind(telefone, m.nome ? String(m.nome).slice(0, 120) : null, agora, agora, agora)
    .run();

  if (PALAVRAS_SAIR.test(corpo)) {
    await env.DB.batch([
      env.DB.prepare(`UPDATE contatos SET saiu_em = ?, aceita_novidades = 0, atualizado_em = ? WHERE telefone = ?`).bind(agora, agora, telefone),
      env.DB.prepare(`UPDATE pix SET estado = 'saiu', detalhe = 'a pessoa pediu para sair', atualizado_em = ? WHERE telefone = ? AND estado IN ('aguardando', 'enviando')`).bind(agora, telefone),
    ]);
    console.log(`whatsapp: ${telefone.slice(0, 4)}… pediu para sair`);
    return enviarTexto(env, telefone, "Tudo bem! Você não vai mais receber mensagens minhas por aqui. Se mudar de ideia, é só me chamar 💕");
  }
  return responderPedidoOuAssistente(env, telefone, m, corpo, agora);
}

async function guardarConversa(env, telefone, papel, texto) {
  await env.DB.prepare(`INSERT INTO conversa (telefone, papel, texto, em) VALUES (?, ?, ?, ?)`).bind(telefone, papel, String(texto).slice(0, 2000), Date.now()).run();
}

// Sai e grava no histórico (a assistente lê o que já foi dito).
async function responder(env, telefone, texto) {
  const ok = await enviarTexto(env, telefone, texto);
  if (ok) await guardarConversa(env, telefone, "assistant", texto);
  return ok;
}

async function responderPedidoOuAssistente(env, telefone, m, corpo, agora) {
  // "Oi, Sophya! Meu pedido é o #K3J9A8B7C6D5" (botão da tela do PIX): liga o número ao PIX e devolve o código.
  const pedido = corpo.match(/#\s*([A-Za-z0-9]{8,16})/)?.[1]?.toUpperCase();
  if (!pedido) return conversarComAssistente(env, telefone, m.nome);
  const pix = await env.DB.prepare(`SELECT * FROM pix WHERE UPPER(SUBSTR(hash, 1, ?)) = ? AND estado != 'teste' ORDER BY criado_em DESC LIMIT 1`)
    .bind(pedido.length, pedido)
    .first();
  const nome = primeiroNome(m.nome) || "amor";
  if (!pix) return responder(env, telefone, `Oi, ${nome}! Aqui é a assistente da Sophya 💕 Não achei esse pedido por aqui. Confere o número pra mim?`);
  await ligarContato(env, { telefone, hash: pix.hash, origem: "whatsapp", conversou: true, nome: m.nome ? String(m.nome).slice(0, 120) : null });
  if (pix.estado === "pago" || pix.estado === "recuperado") {
    const acesso = linkDeAcesso(env, pix.hash);
    return responder(env, telefone, `Oi, ${nome}! Seu pagamento já foi confirmado ✅${acesso ? `\n\nSeu acesso: ${acesso}` : ""}`);
  }
  const vencido = pix.vencido || agora > pix.criado_em + num(env.VALIDADE_MIN, 360) * MIN;
  if (vencido || !pix.codigo) {
    return responder(env, telefone, `Oi, ${nome}! Aqui é a assistente da Sophya 💕 Esse Pix já venceu, mas dá pra gerar outro rapidinho aqui: ${env.SITE || ""}/p/${pix.link}.w`);
  }
  await responder(env, telefone, `Oi, ${nome}! Aqui é a assistente da Sophya 💕 Prontinho, segue o seu Pix Copia e Cola (é só copiar a próxima mensagem e colar no app do banco):`);
  await enviarTexto(env, telefone, pix.codigo);
  return responder(env, telefone, `Se preferir o QR Code: ${env.SITE || ""}/p/${pix.link}.w\n\nAssim que o pagamento cair, eu te mando o acesso por aqui 😊`);
}

// Qualquer outra mensagem: a assistente (src/assistente.js) responde, se estiver ligada.
async function conversarComAssistente(env, telefone, nome) {
  const r = await assistente(env, telefone, nome);
  if (!r) return;
  const agora = Date.now();
  if (r.acao === "humano") {
    await env.DB.prepare(`UPDATE contatos SET humano_ate = ?, atualizado_em = ? WHERE telefone = ?`).bind(agora + 24 * 60 * MIN, agora, telefone).run();
    console.log(`assistente: ${telefone.slice(0, 4)}… pediu alguém da equipe (Kapso)`);
  } else if (r.acao === "sair" || r.acao === "menor_de_idade") {
    await env.DB.batch([
      env.DB.prepare(`UPDATE contatos SET saiu_em = ?, aceita_novidades = 0, atualizado_em = ? WHERE telefone = ?`).bind(agora, agora, telefone),
      env.DB.prepare(`UPDATE pix SET estado = 'saiu', detalhe = ?, atualizado_em = ? WHERE telefone = ? AND estado IN ('aguardando', 'enviando')`).bind(
        r.acao === "sair" ? "a pessoa pediu para sair" : "disse ser menor de idade",
        agora,
        telefone,
      ),
    ]);
    console.log(`assistente: ${telefone.slice(0, 4)}… ${r.acao === "sair" ? "pediu para sair" : "disse ser menor de idade"}`);
  }
  return responder(env, telefone, r.resposta);
}

// ---------------------------------------------------------------- página do Pix

async function paginaPix(caminho, env, ctx) {
  const [link, n] = caminho.split(".");
  const invalido = () => pagina("Link inválido", balao("Esse link não abriu. Confira se ele veio inteiro da mensagem."), 404);
  // O link de exemplo cadastrado nos modelos (definicao): é o que a Meta abre ao revisar o botão, então
  // mostra a mesma página que o cliente vê, com dados de exemplo, em vez de "link inválido".
  if (link === LINK_EXEMPLO) {
    return paginaCodigo(
      { nome: "Lucas", valor: 2990, codigo: CODIGO_EXEMPLO },
      "Exemplo: esta é a página que abre pelo botão da mensagem, com os dados do pedido de quem recebeu.",
    );
  }
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(link)) return invalido();
  const pix = await env.DB.prepare(`SELECT * FROM pix WHERE link = ?`).bind(link).first();
  if (!pix) return invalido();

  const agora = Date.now();
  const marcas = [];
  if (!pix.abriu_em) marcas.push(env.DB.prepare(`UPDATE pix SET abriu_em = ? WHERE hash = ? AND abriu_em IS NULL`).bind(agora, pix.hash));
  if (/^\d{1,2}$/.test(n || "")) {
    marcas.push(env.DB.prepare(`UPDATE envios SET abriu_em = ? WHERE hash = ? AND etapa = ? AND abriu_em IS NULL`).bind(agora, pix.hash, Number(n) - 1));
  }
  if (marcas.length) ctx.waitUntil(env.DB.batch(marcas));

  const nome = primeiroNome(pix.nome) || "amor";
  if (pix.estado === "pago" || pix.estado === "recuperado") {
    const acesso = linkDeAcesso(env, pix.hash);
    if (acesso) return Response.redirect(acesso, 302);
    return pagina("Pagamento confirmado", balao(`Recebi, ${nome}! 😍 Que bom que você veio 💕`));
  }
  const vencido = pix.vencido || agora > pix.criado_em + num(env.VALIDADE_MIN, 360) * MIN;
  if (vencido || !pix.codigo || pix.estado === "cancelado" || pix.estado === "expirado") {
    // Direto para o checkout da mesma oferta, que já gera um PIX novo.
    if (pix.oferta) return Response.redirect(`https://pay.unicopag.com.br/${pix.oferta}`, 302);
    return pagina(
      "Gere um novo Pix",
      balao(`Esse Pix venceu, ${nome} 🥺 Mas é rapidinho gerar outro, vem:`) + `<a class="botao" href="${PAGINA_PLANOS}">Gerar um novo Pix</a>`,
    );
  }

  return paginaCodigo(pix);
}

function paginaCodigo(pix, aviso) {
  const nome = primeiroNome(pix.nome) || "amor";
  const qrSrc = pix.qr ? (pix.qr.startsWith("https://") ? esc(pix.qr) : `data:image/png;base64,${pix.qr}`) : "";
  const qr = qrSrc ? `<img class="qr" alt="QR Code do Pix" src="${qrSrc}" width="200" height="200" onerror="this.remove()">` : "";
  const corpo = `
${aviso ? `<p class="nota">${esc(aviso)}</p>` : ""}
${balao(`Falta só isso, ${nome} 😘 Copia o código aqui embaixo e cola no app do banco. Assim que cair, eu libero tudo pra você na hora.`)}
<p class="valor"><span>Valor</span><strong>${esc(reais(pix.valor))}</strong></p>
${qr}
<textarea id="cod" readonly rows="4" aria-label="Código Pix copia e cola">${esc(pix.codigo)}</textarea>
<button id="copiar" class="botao" type="button">Copiar o código Pix</button>
<ol>
  <li>Abra o app do seu banco e escolha <b>Pix Copia e Cola</b>.</li>
  <li>Cole o código e confira o valor.</li>
  <li>Confirme. O acesso chega no seu WhatsApp assim que o pagamento cair.</li>
</ol>
<p class="nota">Apareceu um alerta de segurança no banco? É comum na primeira compra para um recebedor novo. Confira se o valor é o mesmo desta tela e confirme.</p>
<script>
const b = document.getElementById("copiar"), t = document.getElementById("cod");
b.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(t.value); }
  catch { t.focus(); t.select(); document.execCommand("copy"); }
  b.textContent = "Código copiado ✓";
  setTimeout(() => (b.textContent = "Copiar o código Pix"), 3000);
});
</script>`;
  return pagina("Seu Pix", corpo);
}

function balao(frase) {
  return `<div class="perfil"><img src="${AVATAR}" alt="" width="76" height="76"><p class="quem">Sophya Coutinho</p></div><p class="balao">${esc(frase)}</p>`;
}

function pagina(titulo, corpo, status = 200) {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(titulo)} · Sophya</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#fff8f5;color:#2b1a21;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;justify-content:center;padding:24px 16px}
main{width:100%;max-width:420px;background:#fff;border:1px solid #f2dfe3;border-radius:24px;padding:24px 18px;box-shadow:0 30px 60px -40px rgba(200,40,90,.45);text-align:center;position:relative;overflow:hidden}
main::before{content:"";position:absolute;inset:0 0 auto;height:4px;background:linear-gradient(90deg,#f7b6c8,#ec4f82,#9cc3ef)}
p{margin:0 0 14px}.perfil img{display:block;margin:0 auto;border:4px solid #fff;border-radius:50%;box-shadow:0 0 0 3px #9cc3ef;object-fit:cover;background:#f7b6c8}
.quem{margin:8px 0 10px;font-weight:900;font-size:18px}
.balao{position:relative;margin:0 0 18px;padding:12px 14px;border-radius:4px 18px 18px 18px;background:#fde3ea;color:#2b1a21;text-align:left;font-size:15.5px}
.valor{display:flex;flex-direction:column}.valor span{color:#806a73;font-size:13px}.valor strong{color:#c8285a;font-size:28px}
.qr{width:200px;max-width:100%;padding:8px;border:1.5px solid #f2dfe3;border-radius:18px;margin:0 auto 14px;display:block}
textarea{width:100%;padding:12px;border:1.5px solid #e7c6cf;border-radius:14px;font:13px/1.4 ui-monospace,monospace;color:#4f3b43;resize:none;word-break:break-all;background:#fff}
.botao{display:block;width:100%;min-height:56px;margin:12px 0 18px;border:0;border-radius:99px;background:linear-gradient(135deg,#ec4f82,#c8285a);color:#fff;font:800 17px/56px system-ui,sans-serif;cursor:pointer;text-decoration:none;box-shadow:0 14px 28px -12px rgba(200,40,90,.6)}
ol{text-align:left;padding-left:20px;margin:0 0 14px;color:#4f3b43;font-size:14.5px}li{margin-bottom:6px}
.nota{padding:11px 13px;border:1px solid #b8d4f3;border-radius:14px;background:#e7f1fc;color:#3f6fa8;font-size:12.5px;font-weight:700;text-align:left}
</style></head><body><main>${corpo}</main></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" },
  });
}

// ---------------------------------------------------------------- admin

async function admin(acao, request, env) {
  if (request.method === "GET" && acao === "") return json(await situacao(env));
  if (request.method === "GET" && acao === "mensagens") {
    return json({
      horarios: HORARIOS,
      linhas: LINHAS,
      modelos: Object.entries(MODELOS).map(([nome, m]) => ({ nome, ...m })),
    });
  }
  // Leitura livre na API da Meta com o token do Worker (só GET), para diagnóstico: ?caminho=me/businesses
  if (request.method === "GET" && acao === "graph") {
    const caminho = new URL(request.url).searchParams.get("caminho") || "";
    if (!/^[A-Za-z0-9_\/?=&,.{}()-]{1,300}$/.test(caminho) || caminho.includes("..")) return json({ erro: "caminho inválido" }, 400);
    // &direto=1: vai direto à Meta com WHATSAPP_TOKEN, sem passar pela Kapso.
    return json(await graph(env, caminho, "GET", undefined, new URL(request.url).searchParams.get("direto") === "1"));
  }
  // Detalhe de um número na Kapso (como foi conectado), sem campos de token: ?id=<phone_number_id>
  // (&saude=1: o teste de saúde da Kapso, que diz se ela ainda consegue falar com a Meta por esse número)
  // Webhook da Kapso para as mensagens que chegam no número (formato da Meta): GET lista, POST cria.
  if (acao === "kapso-webhook" && (request.method === "GET" || request.method === "POST")) {
    const caminho = `/whatsapp/phone_numbers/${env.PHONE_NUMBER_ID}/webhooks`;
    if (request.method === "GET") return json(await kapso(env, caminho));
    const url = `${env.SITE}/whatsapp/${env.WEBHOOK_SECRET}`;
    // A Kapso exige uma chave de assinatura; quem protege a rota é o segredo no caminho (como no aviso da Unico Pag).
    const secret_key = idAleatorio() + idAleatorio();
    return json(await kapso(env, caminho, "POST", { whatsapp_webhook: { url, kind: "meta", secret_key, active: true } }));
  }
  if (request.method === "GET" && acao === "kapso-numero") {
    const id = new URL(request.url).searchParams.get("id") || env.PHONE_NUMBER_ID || "";
    if (!/^\d{5,25}$/.test(id)) return json({ erro: "id inválido" }, 400);
    const saude = new URL(request.url).searchParams.get("saude") === "1";
    const r = await kapso(env, `/whatsapp/phone_numbers/${id}${saude ? "/health" : ""}`);
    const limpar = (v) =>
      Array.isArray(v) ? v.map(limpar) : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).filter(([k]) => !/token|secret|key/i.test(k)).map(([k, x]) => [k, limpar(x)]))
        : v;
    return json({ status: r.status, dados: limpar(r.dados) });
  }
  if (request.method === "GET" && acao === "token") {
    const r = await graph(env, `debug_token?input_token=${encodeURIComponent(env.WHATSAPP_TOKEN || "")}`);
    const d = r.dados?.data || {};
    return json({
      valido: d.is_valid,
      tipo: d.type,
      app_id: d.app_id,
      app: d.application,
      expira: d.expires_at ? (d.expires_at === 0 ? "nunca" : new Date(d.expires_at * 1000).toISOString()) : "nunca",
      escopos: d.granular_scopes,
      erro: r.dados?.error?.message,
    });
  }

  // Unico Pag (com UNICO_API_TOKEN): loja do token e assinaturas de webhook criadas pela API.
  if (request.method === "GET" && acao === "unico") {
    const [me, assinaturas] = await Promise.all([unico(env, "/me"), unico(env, "/webhooks/subscriptions")]);
    const d = me.dados?.data || me.dados || {};
    return json({
      token: me.status === 200 ? "ok" : `falhou (${me.status})`,
      loja: d.store || d.hash || d.stores || null,
      usuario: d.email ? String(d.email).replace(/^(.).*@/, "$1***@") : null,
      assinaturas: (assinaturas.dados?.data || assinaturas.dados || []).map?.((a) => ({
        ...a,
        url: String(a.url || "").replace(/\/unico\/[^/]+$/, "/unico/<segredo>"),
      })) ?? assinaturas.dados,
    });
  }
  // Forma (só os nomes dos campos, sem dados de comprador) de um aviso real da conta.
  if (request.method === "GET" && acao === "unico-amostra") {
    const evento = new URL(request.url).searchParams.get("evento") || "transaction.waiting_payment";
    const r = await unico(env, `/webhooks/sample/${encodeURIComponent(evento)}?limit=1`);
    const amostra = [].concat(r.dados?.data ?? r.dados ?? [])[0] || {};
    const forma = (v) =>
      Array.isArray(v) ? [v.length ? forma(v[0]) : []] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, forma(x)])) : v === null ? null : typeof v;
    return json({
      status: r.status,
      forma: forma(amostra),
      leitura: {
        metodo: amostra.payment_method ?? null,
        status: amostra.payment_status ?? null,
        loja: lojaDe(amostra),
        oferta: ofertaDe(amostra),
        telefone_reconhecido: Boolean(normalizarTelefone(amostra.customer?.phone_number)),
        tem_codigo_pix: Boolean(amostra.pix?.pix_qr_code),
        tem_qr: Boolean(qrBase64(amostra.pix?.pix_base64)),
      },
    });
  }

  if (request.method !== "POST") return texto("Use POST.", 405);
  const corpo = await request.json().catch(() => ({}));

  // Assina na Unico Pag os avisos que a recuperação usa, apontando para este Worker (uma vez só).
  if (acao === "unico-webhook") {
    const url = `${env.SITE || "https://pix.mundodesophya.com"}/unico/${env.WEBHOOK_SECRET}`;
    const atuais = await unico(env, "/webhooks/subscriptions");
    const lista = atuais.dados?.data || atuais.dados || [];
    if (Array.isArray(lista) && lista.some((a) => a.url === url)) return json({ ok: true, ja_existia: true });
    const r = await unico(env, "/webhooks/subscriptions", "POST", {
      url,
      events: ["transaction.waiting_payment", "transaction.paid", "transaction.cancelled", "transaction.refused"],
      title: "Recuperação de PIX (WhatsApp)",
      ...(corpo.store ? { store: corpo.store } : {}),
    });
    const a = r.dados?.data || {};
    return json({ status: r.status, id: a.id ?? null, eventos: a.events ?? null, situacao: a.status ?? null, erro: r.status >= 300 ? r.dados : null });
  }

  // Cria na Meta os modelos que ainda não existem lá ({"modelos": [...]} para escolher quais).
  if (acao === "modelos" || acao === "modelo") {
    if (!env.WABA_ID) return json({ erro: "Falta WABA_ID" }, 400);
    await sincronizarModelos(env).catch(() => {});
    const existentes = await env.DB.prepare(`SELECT nome FROM modelos WHERE status != 'NAO_CRIADO'`).all();
    const ja = new Set(existentes.results.map((l) => l.nome));
    const quais = Array.isArray(corpo.modelos) ? corpo.modelos.filter((n) => MODELOS[n]) : Object.keys(MODELOS).filter((n) => !ja.has(n));
    const saida = [];
    for (const nome of quais) {
      const r = await graph(env, `${env.WABA_ID}/message_templates`, "POST", definicao(env, nome));
      saida.push({ modelo: nome, status: r.dados?.status || null, categoria: r.dados?.category || null, erro: r.dados?.error?.error_user_msg || r.dados?.error?.message || null });
    }
    await sincronizarModelos(env).catch(() => {});
    return json({ criados: saida, ja_existiam: [...ja] });
  }
  if (acao === "registrar") {
    if (!/^\d{6}$/.test(String(corpo.pin || ""))) return json({ erro: "Mande {\"pin\":\"123456\"} (6 dígitos)" }, 400);
    return json(await graph(env, `${env.PHONE_NUMBER_ID}/register`, "POST", { messaging_product: "whatsapp", pin: String(corpo.pin) }));
  }
  if (acao === "teste") {
    // {"para":"21999998888", "modelo":"pix_pendente_1"} · "modelo":"linha:sophia" (a sequência da linha)
    // · "modelo":"aprovados" (todos os aprovados) · "modelo":"todos" (todos, aprovados ou não).
    const para = normalizarTelefone(corpo.para);
    if (!para) return json({ erro: "Mande {\"para\":\"21999998888\", \"modelo\":\"...\"}" }, 400);
    const pedido = String(corpo.modelo || "");
    const aprovados = await modelosAprovados(env);
    let quais;
    if (pedido === "todos") quais = Object.keys(MODELOS);
    else if (pedido === "aprovados") quais = Object.keys(MODELOS).filter((n) => aprovados.has(n));
    else if (pedido.startsWith("linha:")) quais = (LINHAS.find((l) => l.nome === pedido.slice(6))?.etapas || []).map((p) => p[0]).filter(Boolean);
    else if (MODELOS[pedido]) quais = [pedido];
    else return json({ erro: "modelo: nome de um modelo, \"linha:<nome>\", \"aprovados\" ou \"todos\"", modelos: Object.keys(MODELOS) }, 400);

    return json(await enviarTeste(env, para, quais, corpo.nome || ""));
  }
  if (acao === "sincronizar") {
    await sincronizarModelos(env);
    return json(await situacaoModelos(env));
  }
  if (acao === "fila") {
    await processarFila(env);
    return json({ ok: true });
  }
  return texto("Não encontrado.", 404);
}

async function situacaoModelos(env) {
  const { results } = await env.DB.prepare(`SELECT nome, status, categoria, motivo, atualizado_em FROM modelos ORDER BY nome`).all();
  const porNome = Object.fromEntries(results.map((l) => [l.nome, l]));
  return Object.keys(MODELOS).map((n) => ({
    modelo: n,
    pedida: MODELOS[n].categoria,
    status: porNome[n]?.status || "?",
    categoria_na_meta: porNome[n]?.categoria || null,
    motivo: porNome[n]?.motivo || null,
  }));
}

async function situacao(env) {
  const desde = Date.now() - 30 * 24 * 60 * MIN;
  const [contagem, porLinha, porModelo, ultimos] = await env.DB.batch([
    env.DB.prepare(`SELECT estado, COUNT(*) AS n FROM pix WHERE criado_em >= ? AND estado != 'teste' GROUP BY estado`).bind(desde),
    env.DB.prepare(
      `SELECT linha, COUNT(*) AS pix, SUM(estado = 'recuperado') AS recuperados, SUM(abriu_em IS NOT NULL) AS abriram
       FROM pix WHERE criado_em >= ? AND linha IS NOT NULL AND estado != 'teste' GROUP BY linha`,
    ).bind(desde),
    // Recuperado "por" um modelo = foi a última mensagem que a pessoa recebeu antes de pagar.
    env.DB.prepare(
      `SELECT e.modelo, e.etapa + 1 AS mensagem, COUNT(*) AS enviados, SUM(e.abriu_em IS NOT NULL) AS clicaram,
              SUM(p.estado = 'recuperado' AND e.id = (SELECT MAX(x.id) FROM envios x WHERE x.hash = e.hash AND x.teste = 0)) AS recuperou
       FROM envios e JOIN pix p ON p.hash = e.hash
       WHERE e.enviado_em >= ? AND e.teste = 0 GROUP BY e.modelo ORDER BY mensagem, e.modelo`,
    ).bind(desde),
    env.DB.prepare(
      `SELECT hash, telefone, nome, valor, estado, linha, etapa, enviadas, tentativas, vencido, detalhe, criado_em, enviar_em, abriu_em
       FROM pix ORDER BY criado_em DESC LIMIT 25`,
    ),
  ]);
  const quando = (ms) => (ms ? new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null);
  const saida = {
    config: {
      numero: env.NUMERO,
      phone_number_id: env.PHONE_NUMBER_ID || null,
      waba_id: env.WABA_ID || null,
      whatsapp: env.KAPSO_API_KEY ? "kapso" : env.WHATSAPP_TOKEN ? "token da Meta" : null,
      unico_api_token: Boolean(env.UNICO_API_TOKEN),
      filtro_loja: env.LOJA || null,
      horarios_min: HORARIOS.map((h) => h.aposMin),
      linhas: Object.fromEntries(LINHAS.map((l) => [l.nome, l.peso])),
    },
    cron: await env.DB.prepare(`SELECT valor, atualizado_em FROM sistema WHERE chave = 'cron'`)
      .first()
      .then((l) => (l ? { ...JSON.parse(l.valor), ultima_execucao: quando(l.atualizado_em) } : null))
      .catch(() => null),
    ultimos_30_dias: Object.fromEntries(contagem.results.map((l) => [l.estado, l.n])),
    por_linha: porLinha.results,
    por_modelo: porModelo.results,
    funil: await funil(env).catch(() => null),
    // De onde vieram as visitas dos últimos 2 dias e quantas passaram pelo 18+.
    origens: await env.DB.prepare(
      `SELECT COALESCE(v.origem, '?') AS origem, COALESCE(v.ref, '-') AS veio_de, SUM(v.prefetch = 0) AS visitantes, SUM(v.prefetch = 1) AS automaticas,
              SUM(EXISTS (SELECT 1 FROM etapas e WHERE e.visitante = v.visitante AND e.dia = v.dia AND e.etapa = '18')) AS passaram_18
       FROM visitas v WHERE v.dia >= date('now', '-1 day', '-3 hours') GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`,
    )
      .all()
      .then((r) => r.results)
      .catch(() => null),
    assistente: await env.DB.prepare(
      `SELECT COUNT(DISTINCT telefone) AS conversas_24h, SUM(papel = 'assistant') AS respostas_24h, SUM(papel = 'user') AS mensagens_recebidas_24h
       FROM conversa WHERE em > ?`,
    )
      .bind(Date.now() - 24 * 60 * MIN)
      .first()
      .then((l) => ({ ligada: env.ASSISTENTE === "on" && Boolean(env.ANTHROPIC_API_KEY), ...l }))
      .catch(() => null),
    contatos: await env.DB.prepare(
      `SELECT COUNT(*) AS total, SUM(aceita_novidades) AS aceitam_novidades, SUM(comprou) AS compraram, SUM(saiu_em IS NOT NULL) AS sairam,
              SUM(origem = 'pix') AS da_tela_do_pix, SUM(origem = 'whatsapp') AS do_whatsapp
       FROM contatos`,
    )
      .first()
      .catch(() => null),
    modelos: await situacaoModelos(env),
    ultimos: ultimos.results.map((l) => ({
      ...l,
      telefone: l.telefone ? l.telefone.slice(0, 4) + "*****" + l.telefone.slice(-4) : null,
      nome: primeiroNome(l.nome) || null,
      criado_em: quando(l.criado_em),
      enviar_em: quando(l.enviar_em),
      abriu_em: quando(l.abriu_em),
    })),
  };
  if (env.KAPSO_API_KEY) {
    // Números conectados na Kapso: daqui saem WABA_ID (business_account_id) e PHONE_NUMBER_ID.
    const r = await kapso(env, "/whatsapp/phone_numbers?per_page=50");
    saida.kapso = { status: r.status, numeros: r.dados?.data ?? r.dados };
    return saida;
  }
  if (!env.WHATSAPP_TOKEN) return saida;

  // Contas de WhatsApp que o token enxerga e os números de cada uma: daqui saem WABA_ID e PHONE_NUMBER_ID.
  const campos = "id,display_phone_number,verified_name,status,name_status,code_verification_status,quality_rating,platform_type,throughput";
  const dbg = await graph(env, `debug_token?input_token=${encodeURIComponent(env.WHATSAPP_TOKEN)}`);
  const escopos = dbg.dados?.data?.granular_scopes || [];
  const wabas = [...new Set(escopos.filter((s) => s.scope?.startsWith("whatsapp_business")).flatMap((s) => s.target_ids || []))];
  if (env.WABA_ID && !wabas.includes(env.WABA_ID)) wabas.push(env.WABA_ID);
  saida.meta = { token_valido: dbg.dados?.data?.is_valid ?? null, escopos: escopos.map((s) => s.scope), contas: [] };
  for (const waba of wabas) {
    const [info, numeros] = await Promise.all([graph(env, `${waba}?fields=name`), graph(env, `${waba}/phone_numbers?fields=${campos}`)]);
    saida.meta.contas.push({ waba_id: waba, nome: info.dados?.name, numeros: numeros.dados?.data || numeros.dados });
  }
  return saida;
}

// ---------------------------------------------------------------- utilidades

// ddi: o phone_coutry_code do checkout (vazio = Brasil).
function normalizarTelefone(bruto, ddi) {
  let d = String(bruto || "").replace(/\D/g, "").replace(/^0+/, "");
  const pais = String(ddi || "").replace(/\D/g, "") || "55";
  if (pais !== "55" && d && !d.startsWith(pais)) d = pais + d;
  else if (d.length === 10 || d.length === 11) d = "55" + d; // DDD + número, sem o 55
  if (telefoneDeMentira(d)) return null;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

// Número digitado só para passar do checkout ((11) 99999-9999, (11) 00000-0000, 1234-5678): mandar para
// ele é mandar para um desconhecido (ou para ninguém), e as denúncias queimam o número da Sophya.
function telefoneDeMentira(d) {
  if (!d.startsWith("55")) return false;
  const ddd = d.slice(2, 4);
  const resto = d.slice(4);
  if (!/^[1-9][1-9]$/.test(ddd)) return true;
  if (!/^(9\d{8}|[2-8]\d{7})$/.test(resto)) return true;
  const assinante = resto.length === 9 ? resto.slice(1) : resto;
  if (/^(\d)\1+$/.test(assinante)) return true;
  return "0123456789".includes(assinante) || "9876543210".includes(assinante);
}

// Primeiro nome com a primeira letra maiúscula, ou "" (cada modelo tem o seu jeito de falar sem nome).
function primeiroNome(nome) {
  const p = String(nome || "").trim().split(/\s+/)[0] || "";
  const limpo = p.replace(/[^\p{L}'-]/gu, "").slice(0, 30);
  return limpo.length >= 2 ? limpo[0].toLocaleUpperCase("pt-BR") + limpo.slice(1).toLocaleLowerCase("pt-BR") : "";
}

function reais(centavos) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((Number(centavos) || 0) / 100).replace(/\s/g, " ");
}

// Quando o código vence, no horário de Brasília: "30/11 às 21:40".
function validade(env, pix) {
  const d = new Date(pix.criado_em + num(env.VALIDADE_MIN, 360) * MIN);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.day}/${p.month} às ${p.hour}:${p.minute}`;
}

// Número estável a partir de um texto (FNV-1a), para sortear sempre igual para o mesmo PIX.
function sorteio(s) {
  let h = 0x811c9dc5;
  for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h;
}

// QR Code do aviso: a Unico Pag manda um link de imagem (desde 02/12/2026) ou, antes, um PNG em base64.
function qrBase64(v) {
  const bruto = String(v || "").trim();
  if (/^https:\/\/[\w.-]+\/\S{1,400}$/.test(bruto)) return bruto;
  const s = bruto.replace(/^data:image\/png;base64,/, "").replace(/\s/g, "");
  return s && s.length < 200_000 && /^[A-Za-z0-9+/]+=*$/.test(s) ? s : null;
}

function idAleatorio() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_");
}

async function confere(recebido, esperado) {
  if (!esperado || !recebido) return false;
  const [a, b] = await Promise.all(
    [recebido, esperado].map((s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s)))),
  );
  return crypto.subtle.timingSafeEqual(a, b);
}

function num(v, padrao) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : padrao;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function texto(t, status = 200) {
  return new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

function json(d, status = 200) {
  return new Response(JSON.stringify(d, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
