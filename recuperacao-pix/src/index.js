// Recuperação dos PIX da Sophya pelo WhatsApp, com o número próprio na API oficial da Meta (Cloud API).
//
// 1. A Unico Pag avisa em POST /unico/<WEBHOOK_SECRET> quando um PIX é gerado (transaction.waiting_payment)
//    e quando a venda muda (paga, cancelada...). Cada PIX vai para o D1.
// 2. A cada minuto (cron), quem está há ATRASO_MIN minutos sem pagar recebe o modelo MODELO no WhatsApp,
//    com um botão para /p/<link>: página com o QR Code e o botão de copiar o código.
// 3. /admin/<ADMIN_SECRET> mostra a fila e fala com a API da Meta (o token só existe aqui, como segredo).
//
// Segredos (Cloudflare → Worker → Settings → Variables and Secrets): WHATSAPP_TOKEN, WEBHOOK_SECRET,
// ADMIN_SECRET e, opcional, UNICO_API_TOKEN (confere na Unico Pag se a venda ainda está aberta antes de enviar).
// O resto fica em "vars" no wrangler.jsonc. Passo a passo em LEIA-ME.md.

const UNICO_API = "https://api.cloud.unicopag.com.br/public/v1";
const FECHADAS = new Set(["refused", "cancelled", "failed", "refunded", "chargeback", "antifraud"]);
const LOTE = 15; // por minuto: até 2 chamadas por PIX, abaixo do limite de 50 do plano grátis
const MIN = 60_000;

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
      if (a === "admin") {
        if (!(await confere(b, env.ADMIN_SECRET))) return texto("Não encontrado.", 404);
        return await admin(c || "", request, env);
      }
      if (url.pathname === "/") return Response.redirect("https://bio.mundodesophya.com/", 302);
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
// confere a venda na API (com UNICO_API_TOKEN) antes de mandar a mensagem.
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
    const telefone = normalizarTelefone(ev.customer?.phone_number);
    const qr = qrBase64(ev.pix?.pix_base64);
    await env.DB.prepare(
      `INSERT INTO pix (hash, link, telefone, nome, valor, codigo, qr, loja, criado_em, enviar_em, estado, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (hash) DO NOTHING`,
    )
      .bind(
        hash,
        idAleatorio(),
        telefone,
        String(ev.customer?.name || "").slice(0, 120),
        Number(ev.amount_total ?? ev.amount) || 0,
        String(ev.pix?.pix_qr_code || "").slice(0, 1000) || null,
        qr,
        loja,
        agora,
        agora + num(env.ATRASO_MIN, 10) * MIN,
        telefone ? "aguardando" : "sem_telefone",
        agora,
      )
      .run();
    console.log(`unico: PIX ${hash} na fila${telefone ? "" : " (sem telefone)"}`);
  } else if (evento === "transaction.paid" || status === "paid") {
    // Se o "pago" chegar antes do "aguardando", a linha já nasce paga e o aviso atrasado é ignorado.
    await env.DB.prepare(
      `INSERT INTO pix (hash, link, criado_em, enviar_em, estado, atualizado_em) VALUES (?, ?, ?, ?, 'pago', ?)
       ON CONFLICT (hash) DO UPDATE SET
         estado = CASE WHEN estado IN ('enviado', 'enviando') THEN 'recuperado' ELSE 'pago' END,
         atualizado_em = excluded.atualizado_em
       WHERE estado NOT IN ('pago', 'recuperado')`,
    )
      .bind(hash, idAleatorio(), agora, agora, agora)
      .run();
    console.log(`unico: PIX ${hash} pago`);
  } else if (FECHADAS.has(status)) {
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
  const validade = num(env.VALIDADE_MIN, 360) * MIN;
  // Sem WhatsApp configurado, a fila só espera (quem vencer nesse meio-tempo vira "expirado" depois).
  const pronto = env.WHATSAPP_TOKEN && env.PHONE_NUMBER_ID;
  const { results } = !pronto ? { results: [] } : await env.DB.prepare(
    `SELECT * FROM pix WHERE estado = 'aguardando' AND enviar_em <= ? ORDER BY enviar_em LIMIT ?`,
  )
    .bind(agora, LOTE)
    .all();

  for (const pix of results) {
    // Pega a linha para si: se outro cron já pegou, pula.
    const pego = await env.DB.prepare(
      `UPDATE pix SET estado = 'enviando', atualizado_em = ? WHERE hash = ? AND estado = 'aguardando'`,
    )
      .bind(Date.now(), pix.hash)
      .run();
    if (!pego.meta?.changes) continue;

    if (Date.now() > pix.criado_em + validade - 10 * MIN) {
      await marcar(env, pix.hash, "expirado", "PIX venceu antes do envio");
      continue;
    }
    const status = await statusNaUnico(env, pix.hash);
    if (status === "paid") {
      await marcar(env, pix.hash, "pago", "pago (conferido na Unico Pag)");
      continue;
    }
    if (status && FECHADAS.has(status)) {
      await marcar(env, pix.hash, "cancelado", `${status} (conferido na Unico Pag)`);
      continue;
    }

    const r = await enviarModelo(env, pix);
    if (r.ok) {
      await marcar(env, pix.hash, "enviado", r.id);
      console.log(`fila: PIX ${pix.hash} enviado`);
    } else if (r.temporario && pix.tentativas < 4) {
      await env.DB.prepare(
        `UPDATE pix SET estado = 'aguardando', tentativas = tentativas + 1, enviar_em = ?, detalhe = ?, atualizado_em = ? WHERE hash = ?`,
      )
        .bind(Date.now() + 2 ** pix.tentativas * 2 * MIN, r.erro, Date.now(), pix.hash)
        .run();
      console.warn(`fila: PIX ${pix.hash} vai tentar de novo: ${r.erro}`);
    } else {
      await marcar(env, pix.hash, "erro", r.erro);
      console.error(`fila: PIX ${pix.hash} não enviado: ${r.erro}`);
    }
  }

  // Dados do comprador não ficam guardados à toa: o código some depois de 2 dias e a linha depois de 90.
  await env.DB.batch([
    env.DB.prepare(`UPDATE pix SET codigo = NULL, qr = NULL WHERE criado_em < ? AND (codigo IS NOT NULL OR qr IS NOT NULL)`).bind(
      agora - 2 * 24 * 60 * MIN,
    ),
    env.DB.prepare(`DELETE FROM pix WHERE criado_em < ?`).bind(agora - 90 * 24 * 60 * MIN),
  ]);
}

function marcar(env, hash, estado, detalhe) {
  return env.DB.prepare(`UPDATE pix SET estado = ?, detalhe = ?, atualizado_em = ? WHERE hash = ?`)
    .bind(estado, String(detalhe ?? "").slice(0, 500), Date.now(), hash)
    .run();
}

// ---------------------------------------------------------------- WhatsApp (Cloud API)

async function graph(env, caminho, metodo = "GET", corpo) {
  const versao = env.GRAPH_VERSION || "v23.0";
  const r = await fetch(`https://graph.facebook.com/${versao}/${caminho}`, {
    method: metodo,
    headers: {
      authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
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

async function enviarModelo(env, pix) {
  if (!env.WHATSAPP_TOKEN || !env.PHONE_NUMBER_ID) return { ok: false, temporario: true, erro: "WhatsApp ainda não configurado" };
  let r;
  try {
    r = await graph(env, `${env.PHONE_NUMBER_ID}/messages`, "POST", {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: pix.telefone,
      type: "template",
      template: {
        name: env.MODELO || "pix_aguardando",
        language: { code: "pt_BR" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: primeiroNome(pix.nome) },
              { type: "text", text: reais(pix.valor) },
            ],
          },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: pix.link }] },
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
  // 130429/131056/80007: limite de envio; 131000/131016/2/1: falha passageira da Meta; 5xx: idem.
  const temporario = r.status >= 500 || [1, 2, 4, 80007, 130429, 131000, 131016, 131056].includes(codigo);
  const detalhe = e.error_data?.details ? ` (${e.error_data.details})` : "";
  return { ok: false, temporario, erro: `${codigo || r.status}: ${e.message || "erro"}${detalhe}` };
}

// Corpo do modelo. Mudou o texto? Crie um modelo com outro nome (MODELO) em POST /admin/<segredo>/modelo.
function modeloPix(env) {
  const site = env.SITE || "https://pix.mundodesophya.com";
  return {
    name: env.MODELO || "pix_aguardando",
    language: "pt_BR",
    category: "UTILITY",
    components: [
      {
        type: "BODY",
        text:
          "Oi, {{1}}! O Pix de {{2}} da sua Assinatura Digital foi gerado, mas o pagamento ainda não foi confirmado.\n\n" +
          "Toque no botão abaixo para ver o QR Code e copiar o código Pix. Assim que o pagamento for confirmado, o seu acesso é liberado na hora.\n\n" +
          "Se você já pagou, pode desconsiderar esta mensagem.",
        example: { body_text: [["Ana", "R$ 29,90"]] },
      },
      {
        type: "BUTTONS",
        buttons: [{ type: "URL", text: "Copiar código Pix", url: `${site}/p/{{1}}`, example: [`${site}/p/a1b2c3d4e5f6g7h8`] }],
      },
    ],
  };
}

// ---------------------------------------------------------------- página do Pix

async function paginaPix(link, env, ctx) {
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(link)) return pagina("Link inválido", "<p>Confira o link da mensagem.</p>", 404);
  const pix = await env.DB.prepare(`SELECT * FROM pix WHERE link = ?`).bind(link).first();
  if (!pix) return pagina("Link inválido", "<p>Confira o link da mensagem.</p>", 404);

  if (!pix.abriu_em) {
    ctx.waitUntil(env.DB.prepare(`UPDATE pix SET abriu_em = ? WHERE hash = ? AND abriu_em IS NULL`).bind(Date.now(), pix.hash).run());
  }
  const voltar = `<a class="sec" href="https://meuexclusivo.mundodesophya.com/">Voltar para a página</a>`;
  if (pix.estado === "pago" || pix.estado === "recuperado") {
    return pagina("Pagamento confirmado", `<p class="ok">✓ Recebemos o seu Pix. O acesso já foi liberado no WhatsApp que você informou.</p>`);
  }
  const vencido = Date.now() > pix.criado_em + num(env.VALIDADE_MIN, 360) * MIN;
  if (vencido || !pix.codigo || pix.estado === "cancelado" || pix.estado === "expirado") {
    return pagina("Este Pix venceu", `<p>O código deste pagamento não vale mais. É só gerar um novo, leva poucos segundos.</p>${voltar}`);
  }

  const qr = pix.qr ? `<img class="qr" alt="QR Code do Pix" src="data:image/png;base64,${pix.qr}">` : "";
  const corpo = `
<p class="valor"><span>Valor</span><strong>${esc(reais(pix.valor))}</strong></p>
${qr}
<textarea id="cod" readonly rows="4" aria-label="Código Pix copia e cola">${esc(pix.codigo)}</textarea>
<button id="copiar" type="button">Copiar código Pix</button>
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
  setTimeout(() => (b.textContent = "Copiar código Pix"), 3000);
});
</script>`;
  return pagina("Pague com Pix", corpo);
}

function pagina(titulo, corpo, status = 200) {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(titulo)} · Assinatura Digital</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#fff8f5;color:#2b1a21;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;justify-content:center;padding:24px 16px}
main{width:100%;max-width:420px;background:#fff;border:1px solid #f2dfe3;border-radius:24px;padding:24px 18px;box-shadow:0 30px 60px -40px rgba(200,40,90,.45);text-align:center;position:relative;overflow:hidden}
main::before{content:"";position:absolute;inset:0 0 auto;height:4px;background:linear-gradient(90deg,#f7b6c8,#ec4f82,#9cc3ef)}
h1{margin:4px 0 14px;font-size:23px}p{margin:0 0 14px}.valor{display:flex;flex-direction:column}.valor span{color:#806a73;font-size:13px}.valor strong{color:#c8285a;font-size:28px}
.qr{width:200px;max-width:100%;padding:8px;border:1.5px solid #f2dfe3;border-radius:18px;margin:0 auto 14px;display:block}
textarea{width:100%;padding:12px;border:1.5px solid #e7c6cf;border-radius:14px;font:13px/1.4 ui-monospace,monospace;color:#4f3b43;resize:none;word-break:break-all;background:#fff}
button,.sec{display:block;width:100%;min-height:56px;margin:12px 0 18px;border:0;border-radius:99px;background:linear-gradient(135deg,#ec4f82,#c8285a);color:#fff;font:800 17px/56px system-ui,sans-serif;cursor:pointer;text-decoration:none;box-shadow:0 14px 28px -12px rgba(200,40,90,.6)}
ol{text-align:left;padding-left:20px;margin:0 0 14px;color:#4f3b43;font-size:14.5px}li{margin-bottom:6px}
.nota{padding:11px 13px;border:1px solid #b8d4f3;border-radius:14px;background:#e7f1fc;color:#3f6fa8;font-size:12.5px;font-weight:700;text-align:left}
.ok{padding:14px;border-radius:14px;background:#e6f6ed;color:#1d9255;font-weight:700}
</style></head><body><main><h1>${esc(titulo)}</h1>${corpo}</main></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex" },
  });
}

// ---------------------------------------------------------------- admin

async function admin(acao, request, env) {
  if (request.method === "GET" && acao === "") return json(await situacao(env));
  if (request.method !== "POST") return texto("Use POST.", 405);
  const corpo = await request.json().catch(() => ({}));

  if (acao === "modelo") {
    if (!env.WABA_ID) return json({ erro: "Falta WABA_ID" }, 400);
    return json(await graph(env, `${env.WABA_ID}/message_templates`, "POST", modeloPix(env)));
  }
  if (acao === "registrar") {
    if (!/^\d{6}$/.test(String(corpo.pin || ""))) return json({ erro: "Mande {\"pin\":\"123456\"} (6 dígitos)" }, 400);
    return json(await graph(env, `${env.PHONE_NUMBER_ID}/register`, "POST", { messaging_product: "whatsapp", pin: String(corpo.pin) }));
  }
  if (acao === "teste") {
    const para = normalizarTelefone(corpo.para);
    if (!para) return json({ erro: "Mande {\"para\":\"21999998888\"}" }, 400);
    const agora = Date.now();
    const pix = {
      hash: `teste-${agora}`,
      link: idAleatorio(),
      telefone: para,
      nome: corpo.nome || "Teste",
      valor: 100,
      codigo: "00020126360014br.gov.bcb.pix0114TESTE-NAO-PAGUE5204000053039865802BR5905TESTE6009SAO PAULO6304ABCD",
      criado_em: agora,
    };
    await env.DB.prepare(
      `INSERT INTO pix (hash, link, telefone, nome, valor, codigo, criado_em, enviar_em, estado, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'teste', ?)`,
    )
      .bind(pix.hash, pix.link, pix.telefone, pix.nome, pix.valor, pix.codigo, agora, agora, agora)
      .run();
    const r = await enviarModelo(env, pix);
    await marcar(env, pix.hash, "teste", r.ok ? r.id : r.erro);
    return json({ ...r, pagina: `${env.SITE || ""}/p/${pix.link}` });
  }
  if (acao === "fila") {
    await processarFila(env);
    return json({ ok: true });
  }
  return texto("Não encontrado.", 404);
}

async function situacao(env) {
  const desde = Date.now() - 7 * 24 * 60 * MIN;
  const [contagem, ultimos] = await env.DB.batch([
    env.DB.prepare(`SELECT estado, COUNT(*) AS n FROM pix WHERE criado_em >= ? GROUP BY estado`).bind(desde),
    env.DB.prepare(
      `SELECT hash, telefone, nome, valor, estado, tentativas, detalhe, criado_em, enviar_em, abriu_em, loja FROM pix ORDER BY criado_em DESC LIMIT 25`,
    ),
  ]);
  const quando = (ms) => (ms ? new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null);
  const saida = {
    config: {
      numero: env.NUMERO,
      phone_number_id: env.PHONE_NUMBER_ID || null,
      waba_id: env.WABA_ID || null,
      modelo: env.MODELO,
      atraso_min: num(env.ATRASO_MIN, 10),
      whatsapp_token: Boolean(env.WHATSAPP_TOKEN),
      unico_api_token: Boolean(env.UNICO_API_TOKEN),
      filtro_loja: env.LOJA || null,
    },
    ultimos_7_dias: Object.fromEntries(contagem.results.map((l) => [l.estado, l.n])),
    ultimos: ultimos.results.map((l) => ({
      ...l,
      telefone: l.telefone ? l.telefone.slice(0, 4) + "*****" + l.telefone.slice(-4) : null,
      nome: primeiroNome(l.nome),
      criado_em: quando(l.criado_em),
      enviar_em: quando(l.enviar_em),
      abriu_em: quando(l.abriu_em),
    })),
  };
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
  if (env.WABA_ID) {
    const m = await graph(env, `${env.WABA_ID}/message_templates?name=${encodeURIComponent(env.MODELO || "pix_aguardando")}&fields=name,status,category,language,rejected_reason`);
    saida.meta.modelo = m.dados?.data || m.dados;
  }
  return saida;
}

// ---------------------------------------------------------------- utilidades

function normalizarTelefone(bruto) {
  let d = String(bruto || "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = "55" + d; // DDD + número, sem o 55
  return d.length >= 12 && d.length <= 15 ? d : null;
}

function primeiroNome(nome) {
  const p = String(nome || "").trim().split(/\s+/)[0] || "";
  const limpo = p.replace(/[^\p{L}'-]/gu, "").slice(0, 30);
  return limpo ? limpo[0].toLocaleUpperCase("pt-BR") + limpo.slice(1).toLocaleLowerCase("pt-BR") : "tudo bem";
}

function reais(centavos) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((Number(centavos) || 0) / 100).replace(/\s/g, " ");
}

function qrBase64(v) {
  const s = String(v || "").replace(/^data:image\/png;base64,/, "").replace(/\s/g, "");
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
