// Worker "sophya-app" (app.mundodesophya.com): o app de atendimento da Meta.
// - Páginas que o painel da Meta pede: /, /privacidade, /termos, /exclusao-de-dados (textos em paginas.js).
// - /webhook: a Meta confirma o endereço (GET) e manda as DMs e os comentários (POST), que vão para o D1.
// - /meta/exclusao e /meta/desautorizar: avisos da Meta quando alguém pede exclusão ou remove o app.
// - Quem escreve "apagar meus dados" (PALAVRA_APAGAR) por DM ou comentário tem tudo apagado na hora.
// - Rotina diária (cron em wrangler.jsonc): apaga os eventos mais antigos que RETENCAO_DIAS.
// Segredos do Worker (nunca no repositório): META_VERIFY_TOKEN, META_APP_SECRET e, opcional, META_IG_APP_SECRET.
import { paginaInicial, privacidade, termos, exclusao, PALAVRA_APAGAR } from "./paginas.js";

const BASE = "https://app.mundodesophya.com";
// A Meta junta até 1000 atualizações num aviso; com links de anexos isso passa de 1 MB. Um 413
// faria a Meta reenviar o mesmo lote por até 36 h. Corpo sem assinatura válida nunca é gravado.
const LIMITE_WEBHOOK = 10 * 1024 * 1024;
const LIMITE_CALLBACK = 64 * 1024; // o signed_request tem algumas centenas de bytes
const JANELA_PEDIDO = 7 * 24 * 60 * 60; // aceita signed_request emitido até 7 dias atrás (em segundos)
const STATUS_CONCLUIDO = "concluída";
const ALFABETO_CODIGO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // 32 símbolos, sem I, L, O e U
const TAMANHO_CODIGO = 12;
const FORMATO_CODIGO = new RegExp(`^[${ALFABETO_CODIGO}]{${TAMANHO_CODIGO}}$`);

const CABECALHOS_HTML = {
  "content-type": "text/html; charset=utf-8",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "cache-control": "public, max-age=300",
};

// Caminho → método → função. HEAD é aceito onde houver GET (robôs que conferem se a página existe).
const ROTAS = {
  "/": { GET: (req, env, ctx, cfg) => html(paginaInicial(cfg)) },
  "/privacidade": { GET: (req, env, ctx, cfg) => html(privacidade(cfg)) },
  "/termos": { GET: (req, env, ctx, cfg) => html(termos(cfg)) },
  "/exclusao-de-dados": { GET: statusExclusao },
  "/webhook": { GET: verificarWebhook, POST: receberWebhook },
  "/meta/exclusao": { POST: pedidoExclusao },
  "/meta/desautorizar": { POST: desautorizar },
};

const enc = new TextEncoder();

// Os nomes não são "fetch"/"scheduled" para não esconder o fetch global quando o Worker
// passar a chamar a API da Meta.
export default { fetch: atender, scheduled: limpar };

async function atender(request, env, ctx) {
  const url = new URL(request.url);
  const caminho = url.pathname === "/" ? "/" : url.pathname.replace(/\/+$/, "");
  const rota = Object.hasOwn(ROTAS, caminho) ? ROTAS[caminho] : null;
  if (!rota) return texto("Página não encontrada.", 404);

  const soCabecalho = request.method === "HEAD";
  const metodo = soCabecalho ? "GET" : request.method;
  const acao = Object.hasOwn(rota, metodo) ? rota[metodo] : null;
  if (!acao) {
    const permitidos = Object.keys(rota);
    if (rota.GET) permitidos.push("HEAD");
    return texto(
      rota.GET
        ? "Método não permitido."
        : `Este endereço só recebe avisos automáticos da Meta. Para pedir a exclusão dos seus dados, veja ${BASE}/exclusao-de-dados`,
      405,
      { allow: permitidos.join(", ") },
    );
  }

  try {
    const resposta = await acao(request, env, ctx, configuracao(env), url);
    return soCabecalho ? new Response(null, { status: resposta.status, headers: resposta.headers }) : resposta;
  } catch (erro) {
    console.error(`erro inesperado em ${request.method} ${caminho}:`, erro);
    return texto("Erro interno.", 500);
  }
}

// Rotina diária: apaga o que passou do prazo de guarda.
async function limpar(controller, env) {
  const limite = new Date(Date.now() - diasRetencao(env) * 86_400_000).toISOString();
  const r = await env.DB.prepare("DELETE FROM eventos WHERE recebido_em < ?").bind(limite).run();
  console.log(`limpeza: ${r?.meta?.changes ?? 0} eventos anteriores a ${limite} apagados`);
}

function configuracao(env) {
  return {
    nome: env.CONTROLADOR_NOME ?? "",
    doc: env.CONTROLADOR_DOC ?? "",
    email: env.CONTATO_EMAIL ?? "",
    instagram: env.INSTAGRAM ?? "",
    retencaoDias: diasRetencao(env),
    base: BASE,
  };
}

function diasRetencao(env) {
  const dias = Math.floor(Number(env.RETENCAO_DIAS));
  return dias >= 1 ? dias : 90;
}

// ---------------------------------------------------------------- páginas

// /exclusao-de-dados?codigo=XXXX mostra a situação de um pedido. Sem código: só as instruções.
// Código no formato certo mas desconhecido vai para a página como { codigo, inexistente: true }.
// Fora do formato que gerarCodigo produz, a página não repete o que veio na URL ({ inexistente: true }):
// senão qualquer um montaria um link do domínio oficial exibindo uma frase própria (phishing).
async function statusExclusao(request, env, ctx, cfg, url) {
  const pedido = url.searchParams.get("codigo")?.trim();
  if (!pedido) return html(exclusao(cfg, null));

  const codigo = pedido.toUpperCase();
  let status = { inexistente: true };
  if (FORMATO_CODIGO.test(codigo)) {
    status = { codigo, inexistente: true };
    try {
      const linha = await env.DB.prepare("SELECT codigo, pedido_em, status FROM exclusoes WHERE codigo = ?")
        .bind(codigo)
        .first();
      if (linha) status = { codigo: linha.codigo, pedido_em: linha.pedido_em, status: linha.status };
    } catch (erro) {
      console.error("exclusão: falha ao consultar o código", erro);
      return texto("Não foi possível consultar o pedido agora. Tente de novo em alguns minutos.", 503);
    }
  }
  return html(exclusao(cfg, status), 200, { "cache-control": "no-store" });
}

// ---------------------------------------------------------------- webhook

// GET: a Meta confirma o endereço quando ele é salvo no painel (Webhooks → URL de callback).
// Exige também META_APP_SECRET: sem ela todo aviso voltaria 503 depois de a URL ser aceita (a Meta
// reenviaria e acabaria desligando o webhook). Assim o painel recusa a URL enquanto a chave faltar.
async function verificarWebhook(request, env, ctx, cfg, url) {
  if (!env.META_VERIFY_TOKEN || !env.META_APP_SECRET) return texto("Webhook ainda não configurado.", 503);
  const p = url.searchParams;
  const tokenConfere = await iguais(p.get("hub.verify_token") ?? "", env.META_VERIFY_TOKEN);
  if (p.get("hub.mode") !== "subscribe" || !tokenConfere) return texto("Token de verificação inválido.", 403);
  const desafio = p.get("hub.challenge");
  if (!desafio) return texto("Falta hub.challenge.", 400);
  return texto(desafio);
}

// POST: avisos de mensagens e comentários. Responde 200 na hora e grava no D1 em segundo plano
// (a Meta espera resposta em poucos segundos e reenvia o que não recebeu 200).
async function receberWebhook(request, env, ctx) {
  if (!env.META_APP_SECRET) return texto("Webhook ainda não configurado.", 503);

  // A assinatura é calculada sobre os bytes exatos que chegaram: ler antes de qualquer parse.
  const corpo = await lerCorpo(request, LIMITE_WEBHOOK);
  if (corpo === null) return texto("Corpo grande demais.", 413);

  const assinatura = /^sha256=([0-9a-f]{64})$/i.exec(request.headers.get("x-hub-signature-256")?.trim() ?? "");
  const segredo = assinatura && (await qualSegredoConfere(segredosDoApp(env), hexParaBytes(assinatura[1]), corpo));
  if (!segredo) return texto("Assinatura inválida.", 401);
  // Não está documentado se o "login do Instagram" assina com a chave do app do Instagram:
  // o registro mostra quando isso acontece, para depois deixar só a chave certa.
  if (segredo !== "META_APP_SECRET") console.log(`webhook: assinatura conferida com ${segredo}`);

  let dados;
  try {
    dados = JSON.parse(new TextDecoder().decode(corpo));
  } catch {
    // Assinado pela Meta mas ilegível: responder erro só faria a Meta reenviar o mesmo aviso.
    console.error("webhook: corpo assinado mas não é JSON válido");
    return texto("EVENT_RECEIVED");
  }

  // A chave do app do Instagram só pode valer para avisos do Instagram: os da Página são sempre
  // assinados com a Chave secreta do app.
  if (segredo !== "META_APP_SECRET" && dados?.object !== "instagram") {
    console.warn(`webhook: aviso "${String(dados?.object).slice(0, 40)}" assinado com ${segredo} recusado`);
    return texto("Assinatura inválida.", 401);
  }

  // Falha ao gravar não muda a resposta (erro faria a Meta reenviar e, insistindo, desligar o webhook).
  ctx.waitUntil(gravarEventos(env, dados).catch((erro) => console.error("webhook: falha ao gravar eventos", erro)));
  return texto("EVENT_RECEIVED");
}

// ON CONFLICT DO NOTHING (e não INSERT OR IGNORE): só ignora o aviso repetido (índice eventos_ref);
// uma linha que fure outra regra do schema dá erro e aparece no registro em vez de sumir.
const SQL_INSERIR =
  "INSERT INTO eventos (recebido_em, canal, tipo, conta_id, usuario_id, usuario_nome, texto, ref_id, bruto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING";
const SQL_APAGAR_REF = "DELETE FROM eventos WHERE canal = ? AND tipo = ? AND ref_id = ?";
// Reação desfeita (unreact): apaga a reação guardada daquela pessoa naquela mensagem.
const SQL_APAGAR_REACAO =
  "DELETE FROM eventos WHERE canal = ? AND tipo = 'outro' AND usuario_id = ? AND json_extract(bruto, '$.reaction.mid') = ?";

async function gravarEventos(env, dados) {
  const { eventos, apagar } = normalizar(dados, env.INSTAGRAM ?? "");

  // Quem escreveu "apagar meus dados" (DM ou comentário): nada dessa pessoa é gravado e tudo o que
  // já havia é apagado logo abaixo, com registro em exclusoes. A resposta confirmando é manual
  // enquanto a lógica de respostas não existir (CRIAR-APP-META.md, seção 7).
  const pedidos = new Set(
    eventos.filter((e) => (e.tipo === "mensagem" || e.tipo === "comentario") && pedeExclusao(e.texto)).map((e) => e.usuario_id),
  );
  const gravar = eventos.filter((e) => !pedidos.has(e.usuario_id));

  // Sem id da Meta (reação, referral, postback do Messenger sem mid...): o hash do evento serve de
  // ref_id, para o índice único segurar os reenvios da Meta.
  for (const e of gravar) if (!e.ref_id) e.ref_id = `h:${await sha256Hex(JSON.stringify(e.bruto))}`;

  if (gravar.length || apagar.length) {
    const agora = new Date().toISOString();
    await env.DB.batch([
      ...gravar.map((e) =>
        env.DB.prepare(SQL_INSERIR).bind(
          agora, e.canal, e.tipo, e.conta_id, e.usuario_id, e.usuario_nome, e.texto, e.ref_id, JSON.stringify(e.bruto),
        ),
      ),
      ...apagar.map((a) =>
        a.reacao
          ? env.DB.prepare(SQL_APAGAR_REACAO).bind(a.canal, a.usuario_id, a.reacao)
          : env.DB.prepare(SQL_APAGAR_REF).bind(a.canal, a.tipo, a.ref_id),
      ),
    ]);
  }

  for (const usuario of pedidos) {
    const { codigo, apagados } = await excluirUsuario(env, usuario);
    console.log(`exclusão ${codigo} (pedido por mensagem): ${apagados} evento(s) apagado(s)`);
  }
}

// "apagar meus dados" em qualquer parte do texto, sem diferença de maiúsculas, acentos ou espaços.
function pedeExclusao(texto) {
  return typeof texto === "string" && simplificar(texto).includes(simplificar(PALAVRA_APAGAR));
}

function simplificar(texto) {
  return texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

// Transforma o aviso da Meta em linhas da tabela eventos.
//   object "instagram" → canal instagram; object "page" → canal messenger (DM) ou facebook (comentário no feed).
//   entry[].messaging[] e entry[].standby[]: DMs, toques em botões (postback), reações.
//   entry[].changes[]: comentários (Instagram "comments"/"live_comments", Página "feed").
//   A página de exemplos da Meta também mostra field/value direto no entry: os dois formatos são lidos.
// O que NÃO é guardado:
//   - eco (message.is_echo), mensagem para si mesma (is_self) e qualquer coisa enviada pela própria
//     conta, inclusive comentários dela: não é dado de quem escreveu e, se fosse lido como mensagem
//     nova, o bot responderia a si mesmo;
//   - confirmações de leitura e de entrega (read, delivery): sem conteúdo útil.
// Mensagem apagada pela pessoa (is_deleted), reação desfeita (unreact) e comentário removido no
// Facebook apagam a linha guardada.
function normalizar(dados, instagramProprio) {
  const eventos = [];
  const apagar = [];
  const canal = { instagram: "instagram", page: "messenger" }[dados?.object];
  if (!canal) {
    if (dados?.object) console.warn(`webhook: objeto "${String(dados.object).slice(0, 40)}" ignorado`);
    return { eventos, apagar };
  }

  for (const entrada of lista(dados.entry)) {
    const conta = id(entrada?.id);
    for (const ev of [...lista(entrada?.messaging), ...lista(entrada?.standby)]) {
      lerMensageria(ev, canal, conta, eventos, apagar);
    }
    let mudancas = lista(entrada?.changes);
    if (!mudancas.length && entrada?.field) mudancas = [{ field: entrada.field, value: entrada.value }];
    for (const mudanca of mudancas) lerMudanca(mudanca, canal, conta, instagramProprio, eventos, apagar);
  }

  const validos = eventos.filter((e) => e.usuario_id && e.conta_id);
  if (validos.length < eventos.length) console.warn(`webhook: ${eventos.length - validos.length} evento(s) sem remetente ignorado(s)`);
  return { eventos: validos, apagar };
}

function lerMensageria(ev, canal, contaEntrada, eventos, apagar) {
  if (!ev || typeof ev !== "object") return;
  if (ev.message?.is_echo || ev.message?.is_self) return;
  const usuario = id(ev.sender?.id);
  const conta = id(ev.recipient?.id) || contaEntrada;
  if (usuario && (usuario === conta || usuario === contaEntrada)) return; // enviado pela própria conta
  if (ev.read || ev.delivery) return;
  if (ev.reaction?.action === "unreact") {
    const mid = id(ev.reaction.mid);
    if (usuario && mid) apagar.push({ canal, usuario_id: usuario, reacao: mid });
    return;
  }

  const linha = { canal, conta_id: conta, usuario_id: usuario, usuario_nome: null, ref_id: null, bruto: ev };
  if (ev.message) {
    const mid = id(ev.message.mid) || null;
    if (ev.message.is_deleted) {
      if (mid) apagar.push({ canal, tipo: "mensagem", ref_id: mid });
      return;
    }
    eventos.push({ ...linha, tipo: "mensagem", texto: textoOuNulo(ev.message.text), ref_id: mid });
  } else if (ev.postback) {
    const p = ev.postback;
    eventos.push({ ...linha, tipo: "postback", texto: textoOuNulo(p.title ?? p.payload), ref_id: id(p.mid) || null });
  } else {
    // Reação, referral (link ig.me ou anúncio), optin, edição de mensagem e o que mais vier.
    // ref_id fica vazio aqui (o mid de uma reação é o da mensagem reagida, que está no bruto):
    // gravarEventos usa o hash do evento no lugar.
    const t = ev.reaction?.emoji ?? ev.reaction?.reaction ?? ev.message_edit?.text ?? ev.referral?.ref;
    eventos.push({ ...linha, tipo: "outro", texto: textoOuNulo(t) });
  }
}

function lerMudanca(mudanca, canal, conta, instagramProprio, eventos, apagar) {
  const campo = mudanca?.field;
  const v = mudanca?.value;
  if (!v || typeof v !== "object") return;

  if (canal === "instagram" && (campo === "comments" || campo === "live_comments")) {
    const de = v.from ?? {};
    const autor = id(de.id);
    const nome = typeof de.username === "string" ? de.username : null;
    const daPropriaConta =
      de.self_ig_scoped_id != null ||
      (autor && autor === conta) ||
      (nome && instagramProprio && nome.toLowerCase() === instagramProprio.toLowerCase());
    if (daPropriaConta) return;
    eventos.push({
      canal, tipo: "comentario", conta_id: conta, usuario_id: autor, usuario_nome: nome,
      texto: textoOuNulo(v.text), ref_id: id(v.id ?? v.comment_id) || null, bruto: mudanca,
    });
  } else if (canal === "messenger" && campo === "feed" && v.item === "comment") {
    const autor = id(v.from?.id);
    const ref = id(v.comment_id) || null;
    if (v.verb === "add" && autor !== conta) {
      eventos.push({
        canal: "facebook", tipo: "comentario", conta_id: conta, usuario_id: autor,
        usuario_nome: typeof v.from?.name === "string" ? v.from.name : null,
        texto: textoOuNulo(v.message), ref_id: ref, bruto: mudanca,
      });
    } else if (v.verb === "remove" && ref) {
      apagar.push({ canal: "facebook", tipo: "comentario", ref_id: ref });
    }
  }
}

// ---------------------------------------------------------------- exclusão e desautorização

// Callback de exclusão de dados (Configurações → Básico → URL de exclusão de dados).
// Limitação: o user_id que a Meta manda aqui é o id "do app" de quem fez login no app (na prática,
// a própria conta da Sophia), não o IGSID/PSID de quem escreveu para a conta. Para quem só mandou
// mensagem ou comentou, este DELETE quase sempre não acha nada: esses pedidos chegam por DM ou
// comentário com PALAVRA_APAGAR (gravarEventos apaga pelo IGSID/PSID) ou por e-mail (manual).
async function pedidoExclusao(request, env, ctx, cfg) {
  if (!env.META_APP_SECRET) return json({ error: "exclusão ainda não configurada" }, 503);
  const dados = await lerSignedRequest(request, segredosDoApp(env));
  if (!dados) return json({ error: "signed_request inválido" }, 400);

  let codigo;
  try {
    const r = await excluirUsuario(env, dados.user_id);
    codigo = r.codigo;
    console.log(`exclusão ${codigo}: ${r.apagados} evento(s) apagado(s)`);
  } catch (erro) {
    console.error("exclusão: falha no banco", erro);
    return json({ error: "falha temporária, tente de novo" }, 500);
  }
  // Formato exigido pela Meta: { url, confirmation_code }.
  return json({ url: `${cfg.base}/exclusao-de-dados?codigo=${codigo}`, confirmation_code: codigo });
}

// Apaga todos os eventos de um usuario_id e registra o pedido em exclusoes (sem o id puro).
async function excluirUsuario(env, usuarioId) {
  const codigo = gerarCodigo();
  const r = await env.DB.prepare("DELETE FROM eventos WHERE usuario_id = ?").bind(usuarioId).run();
  const apagados = Number(r?.meta?.changes) || 0;
  await env.DB.prepare("INSERT INTO exclusoes (codigo, pedido_em, usuario_hash, status, apagados) VALUES (?, ?, ?, ?, ?)")
    .bind(codigo, new Date().toISOString(), await pseudonimo(env, usuarioId), STATUS_CONCLUIDO, apagados)
    .run();
  return { codigo, apagados };
}

// Callback de desautorização (alguém removeu o app). Ainda não guardamos tokens de usuárias,
// então não há o que desligar: só registramos (com o pseudônimo, nunca o id puro).
async function desautorizar(request, env) {
  if (!env.META_APP_SECRET) return texto("Não configurado.", 503);
  const dados = await lerSignedRequest(request, segredosDoApp(env));
  if (!dados) return texto("signed_request inválido.", 400);
  console.log(`desautorização recebida (usuário ${(await pseudonimo(env, dados.user_id)).slice(0, 12)})`);
  return new Response(null, { status: 200 });
}

// signed_request chega como campo de formulário (urlencoded ou multipart); aceita também na URL.
async function lerSignedRequest(request, segredos) {
  const corpo = await lerCorpo(request, LIMITE_CALLBACK);
  if (corpo === null) return null;
  const tipo = request.headers.get("content-type") ?? "";
  let valor = null;
  try {
    if (tipo.includes("multipart/form-data")) {
      valor = (await new Response(corpo, { headers: { "content-type": tipo } }).formData()).get("signed_request");
    } else if (corpo.length) {
      valor = new URLSearchParams(new TextDecoder().decode(corpo)).get("signed_request");
    }
  } catch {
    valor = null;
  }
  valor ??= new URL(request.url).searchParams.get("signed_request");
  return validarSignedRequest(typeof valor === "string" ? valor : null, segredos);
}

// Formato "<assinatura>.<payload>", os dois em base64url. A assinatura é o HMAC-SHA256 do payload
// AINDA codificado, com a chave secreta do app. Devolve o payload ou null.
async function validarSignedRequest(valor, segredos) {
  if (!valor || valor.length > 8192) return null;
  const partes = valor.split(".");
  if (partes.length !== 2) return null;
  const assinatura = base64urlParaBytes(partes[0]);
  if (!assinatura || assinatura.length !== 32) return null;
  if (!(await qualSegredoConfere(segredos, assinatura, enc.encode(partes[1])))) return null;

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64urlParaBytes(partes[1]) ?? new Uint8Array()));
  } catch {
    return null;
  }
  if (String(payload?.algorithm).toUpperCase() !== "HMAC-SHA256") return null;
  const agora = Date.now() / 1000;
  const emitido = Number(payload.issued_at);
  if (!Number.isFinite(emitido) || emitido < agora - JANELA_PEDIDO || emitido > agora + 300) return null;
  const usuario = payload.user_id == null ? "" : String(payload.user_id);
  if (!usuario || usuario.length > 128) return null;
  return { ...payload, user_id: usuario };
}

// ---------------------------------------------------------------- utilidades

function html(corpo, status = 200, extras = {}) {
  return new Response(corpo, { status, headers: { ...CABECALHOS_HTML, ...extras } });
}

function texto(corpo, status = 200, extras = {}) {
  return new Response(corpo, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store", ...extras },
  });
}

function json(dados, status = 200) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" },
  });
}

// Lê o corpo inteiro, parando assim que passar do limite. Devolve null se passou.
async function lerCorpo(request, limite) {
  if (Number(request.headers.get("content-length")) > limite) return null;
  if (!request.body) return new Uint8Array(0);
  const leitor = request.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      await leitor.cancel().catch(() => {});
      return null;
    }
    partes.push(value);
  }
  const corpo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    corpo.set(p, pos);
    pos += p.byteLength;
  }
  return corpo;
}

function segredosDoApp(env) {
  return [
    ["META_APP_SECRET", env.META_APP_SECRET],
    ["META_IG_APP_SECRET", env.META_IG_APP_SECRET],
  ].filter(([, valor]) => typeof valor === "string" && valor);
}

// Nome do segredo cujo HMAC-SHA256 de `dados` é igual a `assinatura`, ou null.
// crypto.subtle.verify compara em tempo constante.
async function qualSegredoConfere(segredos, assinatura, dados) {
  for (const [nome, valor] of segredos) {
    const chave = await crypto.subtle.importKey("raw", enc.encode(valor), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (await crypto.subtle.verify("HMAC", chave, assinatura, dados)) return nome;
  }
  return null;
}

// Compara dois textos sem vazar, pelo tempo, quantos caracteres batem (compara os hashes, de tamanho fixo).
async function iguais(a, b) {
  const [ha, hb] = await Promise.all([sha256(a), sha256(b)]);
  let diferenca = 0;
  for (let i = 0; i < ha.length; i++) diferenca |= ha[i] ^ hb[i];
  return diferenca === 0;
}

async function sha256(valor) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(valor)));
}

async function sha256Hex(valor) {
  return paraHex(await sha256(valor));
}

// Identificador pseudonimizado de quem pediu exclusão ou removeu o app: HMAC-SHA256 do id com a
// Chave secreta do app. Um SHA-256 puro não serviria: o id da Meta tem 15 a 17 dígitos e sairia por
// força bruta. Sem a chave, este não sai. Pela LGPD continua sendo dado pessoal (pseudonimizado).
async function pseudonimo(env, usuarioId) {
  const chave = await crypto.subtle.importKey("raw", enc.encode(env.META_APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return paraHex(new Uint8Array(await crypto.subtle.sign("HMAC", chave, enc.encode(`sophya-app/usuario:${usuarioId}`))));
}

function paraHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function gerarCodigo() {
  // 256 é múltiplo de 32: "& 31" não favorece nenhum símbolo.
  return Array.from(crypto.getRandomValues(new Uint8Array(TAMANHO_CODIGO)), (b) => ALFABETO_CODIGO[b & 31]).join("");
}

function hexParaBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function base64urlParaBytes(valor) {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(valor)) return null;
  const b64 = valor.replace(/=+$/, "").replace(/-/g, "+").replace(/_/g, "/");
  try {
    return Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function lista(valor) {
  return Array.isArray(valor) ? valor : [];
}

function id(valor) {
  return valor == null ? "" : String(valor);
}

function textoOuNulo(valor) {
  return typeof valor === "string" ? valor : null;
}
