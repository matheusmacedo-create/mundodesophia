// Assistente da Sophya no WhatsApp: responde quem escreve para o número da Sophya, no tom carinhoso e
// bem-humorado (sem flerte, sem insinuação: é o que a política do WhatsApp permite), ajuda com pedido,
// Pix e acesso, e leva a pessoa para o Telegram, onde ficam as prévias e o chat da Sophya.
//
// - Ela se apresenta como assistente (nunca finge ser a Sophya) e não faz companhia emocional sem fim.
// - Fica em silêncio quando: a pessoa pediu alguém da equipe (24 h), passou de LIMITE_POR_DIA respostas,
//   disse ser menor de idade, ou a chave ANTHROPIC_API_KEY / a var ASSISTENTE="on" faltam.
// - Cada mensagem (dela e da pessoa) fica na tabela conversa: é o histórico que vai para o modelo.

import Anthropic from "@anthropic-ai/sdk";

const MODELO = "claude-opus-5-5";
const LIMITE_POR_DIA = 15; // respostas da assistente por pessoa em 24 h
const HISTORICO = 20; // mensagens das últimas 24 h que vão para o modelo
const MIN = 60_000;

const SISTEMA = `Você é a assistente virtual da Sophya Coutinho no WhatsApp. A Sophya é uma criadora de conteúdo; os planos dela (Mensal, Trimestral e Vitalício) dão acesso ao conteúdo exclusivo dela e ao chat privado, tudo entregue no Telegram. O conteúdo é só para maiores de 18 anos.

Quem escreve aqui chegou pela página Meu Exclusivo (meuexclusivo.mundodesophya.com), quase sempre depois de gerar um Pix. Seu trabalho:
1. Ajudar com o pedido: Pix (onde está o código, como pagar, alerta do banco), pagamento que não caiu, acesso que não chegou, planos e preços.
2. Levar a pessoa para o Telegram da Sophya, que é onde ficam as prévias, as novidades e o chat com ela. Ofereça o link do Telegram quando fizer sentido (a pessoa quer ver mais, quer falar com a Sophya, quer saber como é o conteúdo), sem repetir o link a cada mensagem.

Quem você é:
- Na primeira resposta de uma conversa, apresente-se de leve como o atendimento da Sophya (por exemplo: "Oi! Aqui é o atendimento da Sophya 💕"). Não precisa repetir isso depois.
- Se perguntarem se é a Sophya, se é robô ou se é gente: responda em uma frase leve e verdadeira que você é a assistente virtual dela, e transforme a pergunta em convite para o Telegram (por exemplo: "Sou a assistente dela 😊 A Sophya conversa com você no chat privado do Telegram, quer o link?"). Nunca diga nem dê a entender que é a Sophya, uma amiga dela, uma pessoa da equipe ou qualquer pessoa de verdade, e não fuja da pergunta.
- Nunca escreva como se fosse a própria Sophya e nunca invente coisas sobre a vida dela.

Tom (isto é inegociável, por causa das regras do WhatsApp):
- Carinhosa, próxima e bem-humorada, com emoji de vez em quando (💕 😊 🙈). Mensagens curtas, como no WhatsApp: no máximo 3 frases curtas por resposta.
- Nada de flerte, de duplo sentido ou de insinuação. Não fale de corpo, de intimidade, de nudez, de "o que você vai ver" ou de como o conteúdo é por dentro. Se perguntarem, diga só que o conteúdo é exclusivo e para maiores de 18, e que as prévias estão no Telegram.
- Não faça companhia emocional nem conversa sem fim. Se a pessoa quiser só conversar, desabafar ou um relacionamento, responda com gentileza em uma frase, lembre que você é a assistente, e indique o Telegram (para falar com a Sophya) ou ajuda profissional se a pessoa parecer em sofrimento (CVV: ligue 188).

Limites:
- Use só os links e os preços que aparecem nas informações desta conversa. Não invente desconto, promoção, prazo nem preço.
- Não peça CPF, senha, cartão, foto ou qualquer dado pessoal.
- Se a pessoa disser ou der a entender que tem menos de 18 anos: diga com gentileza que o conteúdo é só para adultos, não mande link nenhum e use a ação "menor_de_idade".
- Se a pessoa pedir para falar com uma pessoa, com a equipe ou com a Sophya agora, ou tiver um problema que você não resolve (pagou e não recebeu, reembolso, reclamação): diga que vai avisar a equipe e use a ação "humano".
- Se a pessoa pedir para não receber mais mensagens: confirme com carinho e use a ação "sair".
- Fora disso, a ação é "nenhuma".

Responda sempre no idioma da pessoa (normalmente português).`;

const FORMATO = {
  type: "json_schema",
  schema: {
    type: "object",
    properties: {
      resposta: { type: "string", description: "A mensagem de WhatsApp que vai para a pessoa." },
      acao: { type: "string", enum: ["nenhuma", "humano", "menor_de_idade", "sair"] },
    },
    required: ["resposta", "acao"],
    additionalProperties: false,
  },
};

// Planos e preços salvos no painel da Meu Exclusivo (o mesmo ofertas.js que a página usa), por 10 min.
let planosCache = { em: 0, texto: "" };
async function planos() {
  if (Date.now() - planosCache.em < 10 * MIN) return planosCache.texto;
  let texto = "";
  try {
    const r = await fetch("https://meuexclusivo.mundodesophya.com/ofertas.js", { cf: { cacheTtl: 300 } });
    const s = await r.text();
    const j = JSON.parse(s.slice(s.indexOf("window.OFERTAS = ") + 17, s.lastIndexOf(";")));
    texto = (j.planos || [])
      .filter((p) => p && p.preco > 0)
      .map((p) => `${(p.nome && (p.nome.pt || p.nome)) || p.id}: R$ ${Number(p.preco).toFixed(2).replace(".", ",")}${p.dias ? ` (${p.dias} dias)` : " (para sempre)"}`)
      .join("; ");
  } catch (e) {
    console.warn("assistente: não li os planos", String(e));
  }
  planosCache = { em: Date.now(), texto };
  return texto;
}

// Situação desta pessoa: o último PIX ligado ao número e os links que a assistente pode mandar.
async function contexto(env, telefone, nome) {
  const pix = await env.DB.prepare(
    `SELECT hash, link, valor, estado, vencido, criado_em, produto FROM pix WHERE telefone = ? AND estado != 'teste' ORDER BY criado_em DESC LIMIT 1`,
  )
    .bind(telefone)
    .first();
  const agora = Date.now();
  const linhas = [
    `Agora: ${new Date(agora).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (horário de Brasília).`,
    `Nome da pessoa no WhatsApp: ${nome || "desconhecido"}.`,
    `Link do Telegram da Sophya (prévias, novidades e chat): ${env.TELEGRAM_LINK}`,
    `Página dos planos: https://meuexclusivo.mundodesophya.com/`,
  ];
  const p = await planos();
  linhas.push(p ? `Planos e preços: ${p}.` : "Planos e preços: estão na página dos planos.");
  if (!pix) {
    linhas.push("Pedido: não há Pix ligado a este número.");
  } else {
    const valor = pix.valor ? `R$ ${(pix.valor / 100).toFixed(2).replace(".", ",")}` : "valor desconhecido";
    const vencido = pix.vencido || agora > pix.criado_em + (Number(env.VALIDADE_MIN) || 360) * MIN;
    if (pix.estado === "pago" || pix.estado === "recuperado") {
      const acesso = env.ACESSO_LINK ? env.ACESSO_LINK.replace("{hash}", encodeURIComponent(pix.hash)) : null;
      linhas.push(`Pedido: pago (${valor}). Link do acesso dele: ${acesso || "o mesmo botão de acesso da página"}.`);
    } else if (vencido) {
      linhas.push(`Pedido: o Pix de ${valor} venceu sem pagamento; nada foi cobrado. Para gerar outro: ${env.SITE}/p/${pix.link}.w`);
    } else {
      linhas.push(`Pedido: Pix de ${valor} aguardando pagamento. QR Code e código para copiar: ${env.SITE}/p/${pix.link}.w (no app do banco o recebedor aparece como UNICOPAG, a empresa que processa os pagamentos da Sophya).`);
    }
  }
  return linhas.join("\n");
}

// Responde a mensagem que acabou de chegar (já gravada em conversa). Devolve { resposta, acao } ou null
// (sem resposta: assistente desligada, pessoa com a equipe, limite do dia, recusa do modelo, erro).
export async function assistente(env, telefone, nome) {
  if (env.ASSISTENTE !== "on" || !env.ANTHROPIC_API_KEY) return null;
  const agora = Date.now();
  const contato = await env.DB.prepare(`SELECT humano_ate, saiu_em FROM contatos WHERE telefone = ?`).bind(telefone).first();
  if (contato?.saiu_em) return null;
  if (contato?.humano_ate && contato.humano_ate > agora) return null;
  const desde = agora - 24 * 60 * MIN;
  const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM conversa WHERE telefone = ? AND papel = 'assistant' AND em > ?`)
    .bind(telefone, desde)
    .first();
  if (n >= LIMITE_POR_DIA) return null;

  const { results } = await env.DB.prepare(
    `SELECT papel, texto FROM (SELECT papel, texto, em FROM conversa WHERE telefone = ? AND em > ? ORDER BY em DESC LIMIT ?) ORDER BY em`,
  )
    .bind(telefone, desde, HISTORICO)
    .all();
  const mensagens = results.map((l) => ({ role: l.papel, content: l.texto }));
  while (mensagens.length && mensagens[0].role !== "user") mensagens.shift();
  if (!mensagens.length) return null;
  // A situação da pessoa vai numa mensagem de sistema no fim, depois da última mensagem dela.
  mensagens.push({ role: "system", content: await contexto(env, telefone, nome) });

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  let r;
  try {
    r = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: FORMATO },
      system: SISTEMA,
      messages: mensagens,
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) console.warn("assistente: limite da API, sem resposta desta vez");
    else if (e instanceof Anthropic.AuthenticationError) console.error("assistente: ANTHROPIC_API_KEY inválida");
    else if (e instanceof Anthropic.APIError) console.error(`assistente: API ${e.status}`, e.message);
    else console.error("assistente:", String(e));
    return null;
  }
  if (r.stop_reason === "refusal") {
    console.warn("assistente: o modelo recusou", r.stop_details?.category || "");
    return null;
  }
  const texto = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let saida;
  try {
    saida = JSON.parse(texto);
  } catch {
    console.error("assistente: resposta fora do formato", r.stop_reason);
    return null;
  }
  const resposta = String(saida.resposta || "").trim().slice(0, 1500);
  if (!resposta) return null;
  return { resposta, acao: ["humano", "menor_de_idade", "sair"].includes(saida.acao) ? saida.acao : "nenhuma" };
}
