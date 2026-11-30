// Páginas públicas do Worker "sophya-app" (app.mundodesophya.com): início, privacidade, termos e
// exclusão de dados. O painel da Meta pede essas URLs e a equipe de revisão (e o robô dela) abre
// cada uma, por isso: HTML simples, sem JavaScript, sem fontes de fora, sem login, sem aviso de
// idade e sem nenhum conteúdo adulto ou link para ele (nada de Telegram, Meu Exclusivo ou bio).
//
// cfg vem das variáveis do wrangler.jsonc: { nome, doc, email, instagram, retencaoDias, base }.
// Campo vazio some do texto. Sem e-mail, o contato é a DM no Instagram.
// Tudo o que vem de cfg ou do banco passa por escapeHtml antes de entrar no HTML.

// Quem aparece nas páginas. O responsável pelos dados (controlador) é cfg.nome.
const CRIADORA = "Sophia Coutinho";
const MARCA = "Mundo de Sophya";
const ATUALIZADO_EM = "30 de novembro de 2026";

// Palavras que a pessoa escreve na conversa. A lógica de respostas precisa respeitar as três.
// PALAVRA_APAGAR já funciona hoje: o Worker apaga os dados de quem a escreve (index.js, gravarEventos).
// PALAVRA_PARAR: a lógica futura também deve aceitar variações (pare, sair, stop) e o bloqueio.
const PALAVRA_ATENDENTE = "atendente";
export const PALAVRA_APAGAR = "apagar meus dados";
const PALAVRA_PARAR = "parar";

// Prazo adotado para todo pedido de titular. Para confirmação e acesso é o do art. 19, II da LGPD;
// para os demais pedidos a lei não fixa prazo (art. 18, § 5º remete a regulamento).
const PRAZO_DIAS = 15;

// Ícone da aba: o "S" da bio, embutido (o Worker não tem arquivos estáticos).
const ICONE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E" +
  "%3Ccircle cx='32' cy='32' r='32' fill='%23d9a48c'/%3E" +
  "%3Ctext x='32' y='44' font-family='Arial,sans-serif' font-size='34' font-weight='700' " +
  "text-anchor='middle' fill='%23fff'%3ES%3C/text%3E%3C/svg%3E";

// Cores da bio (public/bio/index.html): tinta, rosados e vinho.
const CSS = `
:root{
  --ink:#141110;--texto:#3d3430;--muted:#8a7a72;--line:rgba(20,17,16,.10);
  --blush:#f4e1d6;--blush-2:#e8c3b0;--clay:#d9a48c;--rose:#e0336f;--wine:#7a1747;
  --fundo:#fdf8f5;--focus:#ff8a1f;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{
  margin:0;background:#fff;color:var(--texto);
  font:16.5px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  -webkit-font-smoothing:antialiased;overflow-wrap:break-word;
}
.topo{
  background:
    radial-gradient(90% 140% at 8% 0%,#fbeee6 0%,transparent 60%),
    radial-gradient(80% 120% at 100% 100%,#e6bba6 0%,transparent 65%),
    linear-gradient(135deg,var(--blush),var(--blush-2));
}
.faixa,.menu,.folha,.rodape{max-width:720px;margin:0 auto}
.faixa{padding:22px 20px 12px}
.marca{display:inline-flex;align-items:center;gap:12px;color:var(--ink);text-decoration:none}
.selo{
  width:46px;height:46px;flex:none;border-radius:50%;border:3px solid #fff;background:var(--clay);
  display:grid;place-items:center;color:#fff;font-weight:800;font-size:21px;
  box-shadow:0 6px 16px -8px rgba(120,70,45,.6);
}
.marca b{display:block;font-size:17px;line-height:1.2}
.marca small{display:block;font-size:13.5px;line-height:1.3;color:#6f5b52}
.menu{display:flex;flex-wrap:wrap;gap:6px;padding:4px 14px 14px}
.menu a{
  padding:6px 13px;border-radius:99px;background:rgba(255,255,255,.55);
  color:var(--ink);text-decoration:none;font-size:14.5px;line-height:1.5;
}
.menu a:hover{background:rgba(255,255,255,.85)}
.menu a[aria-current=page]{background:#fff;font-weight:700;box-shadow:0 2px 8px rgba(120,70,45,.16)}
.folha{padding:30px 20px 40px}
h1{margin:0 0 6px;color:var(--ink);font-size:clamp(27px,6.4vw,35px);line-height:1.15;letter-spacing:-.015em}
.chapeu{margin:0 0 6px;color:var(--clay);font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.data{margin:0 0 22px;color:var(--muted);font-size:14px}
.lead{color:var(--ink);font-size:18px;line-height:1.6}
h1+.lead{margin-top:12px}
h2{margin:38px 0 8px;color:var(--ink);font-size:20px;line-height:1.3}
h2 .n{margin-right:8px;color:var(--clay);font-variant-numeric:tabular-nums}
h3{margin:22px 0 4px;color:var(--ink);font-size:16.5px}
p,ul,ol,dl{margin:0 0 14px}
ul,ol{padding-left:22px}
li{margin:5px 0}
strong,b{color:var(--ink)}
a{color:var(--wine);text-decoration-thickness:1px;text-underline-offset:3px}
a:hover{color:var(--rose)}
a:focus-visible{outline:3px solid var(--focus);outline-offset:2px;border-radius:4px}
code{
  padding:1px 6px;border-radius:6px;background:#f6ece6;color:var(--ink);
  font:500 .9em/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;word-break:break-all;
}
.caixa{margin:20px 0;padding:16px 18px;border:1px solid var(--line);border-radius:16px;background:var(--fundo)}
.caixa h2{margin-top:2px}
.caixa>:last-child{margin-bottom:0}
.resumo{border-color:transparent;background:linear-gradient(135deg,#fdf3ee,#f7e2d6)}
.resumo h2{margin:0 0 8px;font-size:17px}
.ok{border-color:rgba(46,125,80,.28);background:#f3faf5}
.espera{border-color:rgba(217,164,140,.55);background:#fdf6f1}
.alerta{border-color:rgba(224,51,111,.30);background:#fff5f8}
.etiqueta{display:inline-block;padding:1px 10px;border-radius:99px;background:var(--ink);color:#fff;font-size:13.5px;font-weight:700}
.ok .etiqueta{background:#2e7d50}
.espera .etiqueta{background:#9a5237}
.ficha{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;align-items:baseline}
.ficha dt{color:var(--muted);font-size:14.5px}
.ficha dd{margin:0}
.sumario{columns:2 240px;column-gap:24px;margin:0 0 8px;padding-left:22px;font-size:15px}
.sumario li{margin:3px 0;break-inside:avoid}
.cartoes{display:grid;gap:12px;margin:26px 0;padding:0;list-style:none}
.cartoes li{margin:0}
.cartoes a{
  display:block;height:100%;padding:16px 18px;border:1px solid var(--line);border-radius:16px;
  background:#fff;color:var(--ink);text-decoration:none;box-shadow:0 2px 10px rgba(20,17,16,.05);
  transition:transform .16s ease,box-shadow .16s ease,border-color .16s ease;
}
.cartoes a:hover{transform:translateY(-2px);border-color:rgba(20,17,16,.16);box-shadow:0 12px 26px -12px rgba(120,70,45,.35)}
.cartoes b{display:block;font-size:17px;line-height:1.3}
.cartoes span{display:block;margin-top:3px;color:var(--muted);font-size:14.5px;line-height:1.45}
.passos{counter-reset:p;list-style:none;padding:0}
.passos>li{position:relative;margin:12px 0;padding-left:40px}
.passos>li::before{
  counter-increment:p;content:counter(p);position:absolute;left:0;top:1px;
  width:28px;height:28px;border-radius:50%;background:var(--blush);color:#9a5237;
  display:grid;place-items:center;font-size:14px;font-weight:800;
}
.ingles{margin-top:40px;color:#5d514b;font-size:15px}
.ingles summary{cursor:pointer;color:var(--ink);font-weight:700}
.rodape{padding:20px 20px 44px;border-top:1px solid var(--line);color:#9f8f86;font-size:13px;line-height:1.6}
.rodape p{margin:0 0 6px}
.rodape a{color:inherit}
@media (min-width:640px){.cartoes{grid-template-columns:repeat(3,1fr)}}
@media (prefers-reduced-motion:reduce){.cartoes a{transition:none}}
`;

const MENU = [
  ["/", "Início"],
  ["/privacidade", "Privacidade"],
  ["/termos", "Termos de uso"],
  ["/exclusao-de-dados", "Exclusão de dados"],
];

function escapeHtml(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

// Lê cfg com segurança: textos aparados, @ tirado do Instagram, prazo sempre um número.
function lerCfg(cfg) {
  const t = (v) => String(v ?? "").trim();
  const dias = Number(cfg?.retencaoDias);
  return {
    nome: t(cfg?.nome) || MARCA,
    doc: t(cfg?.doc),
    email: t(cfg?.email),
    instagram: t(cfg?.instagram).replace(/^@+/, ""),
    retencaoDias: Number.isFinite(dias) && dias > 0 ? Math.round(dias) : 90,
    base: t(cfg?.base).replace(/\/+$/, "") || "https://app.mundodesophya.com",
  };
}

// CPF ou CNPJ só com números ganha o rótulo; texto com rótulo próprio fica como está.
function documento(doc) {
  if (!doc) return "";
  if (/[a-z]/i.test(doc)) return doc;
  const n = doc.replace(/\D/g, "").length;
  return n === 14 ? `CNPJ ${doc}` : n === 11 ? `CPF ${doc}` : doc;
}

function linkInstagram(c) {
  if (!c.instagram) return "";
  const url = `https://www.instagram.com/${encodeURIComponent(c.instagram)}/`;
  return `<a href="${escapeHtml(url)}" rel="noopener">@${escapeHtml(c.instagram)}</a>`;
}

function linkEmail(c) {
  return c.email ? `<a href="mailto:${escapeHtml(c.email)}">${escapeHtml(c.email)}</a>` : "";
}

// "por e-mail, em x@y, ou por mensagem direta (DM) no Instagram @z" — só com o que existir.
function contato(c) {
  const dm = c.instagram ? `por mensagem direta (DM) no Instagram ${linkInstagram(c)}` : "";
  const email = c.email ? `por e-mail, em ${linkEmail(c)}` : "";
  if (email && dm) return `${email}, ou ${dm}`;
  return email || dm || "por mensagem direta para as nossas contas no Instagram ou no Facebook";
}

// Onde a conta aparece no texto corrido: "no Instagram (@x)".
function noInstagram(c) {
  return c.instagram ? `no Instagram (${linkInstagram(c)})` : "no Instagram";
}

function controlador(c) {
  const doc = documento(c.doc);
  return `<strong>${escapeHtml(c.nome)}</strong>${doc ? `, ${escapeHtml(doc)}` : ""}`;
}

function quando(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return escapeHtml(iso || "não informado");
  try {
    const texto = new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "long", timeStyle: "short", timeZone: "America/Sao_Paulo",
    }).format(d);
    return `${escapeHtml(texto)} (horário de Brasília)`;
  } catch {
    return escapeHtml(d.toISOString());
  }
}

function pagina(cfg, { caminho, titulo, descricao, conteudo, indexar = true }) {
  const c = lerCfg(cfg);
  const menu = MENU.map(([href, rotulo]) =>
    `<a href="${href}"${href === caminho ? ' aria-current="page"' : ""}>${rotulo}</a>`).join("\n    ");
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escapeHtml(titulo)} · ${escapeHtml(MARCA)}</title>
<meta name="description" content="${escapeHtml(descricao)}">
<link rel="canonical" href="${escapeHtml(c.base + caminho)}">
${indexar ? "" : '<meta name="robots" content="noindex">\n'}<meta name="color-scheme" content="light">
<meta name="theme-color" content="#f4e1d6">
<link rel="icon" href="${ICONE}">
<style>${CSS}</style>
</head>
<body>
<header class="topo">
  <div class="faixa">
    <a class="marca" href="/">
      <span class="selo" aria-hidden="true">S</span>
      <span><b>Atendimento</b><small>${escapeHtml(CRIADORA)} · ${escapeHtml(MARCA)}</small></span>
    </a>
  </div>
  <nav class="menu" aria-label="Páginas">
    ${menu}
  </nav>
</header>
<main class="folha">
${conteudo}
</main>
<footer class="rodape">
  <p><a href="/privacidade">Política de Privacidade</a> · <a href="/termos">Termos de Uso</a> ·
  <a href="/exclusao-de-dados">Exclusão de dados</a></p>
  <p>Mantido por ${escapeHtml(c.nome)}. Contato: ${contato(c)}.</p>
  <p>Instagram, Facebook e Messenger são marcas da Meta Platforms, Inc. Esta ferramenta é
  independente: não pertence à Meta e não é operada por ela.</p>
</footer>
</body>
</html>
`;
}

export function paginaInicial(cfg) {
  const c = lerCfg(cfg);
  return pagina(cfg, {
    caminho: "/",
    titulo: "Atendimento",
    descricao: `Ferramenta de atendimento das contas de ${CRIADORA} (${MARCA}) no Instagram e no Facebook.`,
    conteudo: `
<p class="chapeu">${escapeHtml(MARCA)}</p>
<h1>Ferramenta de atendimento</h1>
<p class="lead">Esta é a ferramenta de atendimento das contas de ${escapeHtml(CRIADORA)} /
${escapeHtml(MARCA)} ${noInstagram(c)} e no Facebook. Ela recebe as mensagens diretas e os
comentários enviados a essas contas e ajuda a respondê-los, inclusive com respostas
automáticas escritas com ajuda de inteligência artificial. ${escapeHtml(CRIADORA)} é uma
personagem virtual criada com inteligência artificial.</p>

<ul class="cartoes">
  <li><a href="/privacidade"><b>Política de Privacidade</b><span>Quais dados recebemos, para quê, por quanto tempo e quais são os seus direitos.</span></a></li>
  <li><a href="/termos"><b>Termos de Uso</b><span>Regras do atendimento e das respostas automáticas.</span></a></li>
  <li><a href="/exclusao-de-dados"><b>Exclusão de dados</b><span>Como pedir para apagar seus dados e acompanhar o pedido.</span></a></li>
</ul>

<h2>Como funciona</h2>
<ol class="passos">
  <li>Você manda uma mensagem para a conta ou comenta numa publicação dela.</li>
  <li>O Instagram ou o Facebook avisa esta ferramenta, que guarda a mensagem por até
  ${c.retencaoDias} dias para poder responder.</li>
  <li>A resposta vem de uma pessoa da equipe ou de forma automática. Quando for automática, a
  conversa avisa. Para falar com uma pessoa, escreva <strong>${PALAVRA_ATENDENTE}</strong>.</li>
</ol>
<p>A ferramenta só responde a quem escreveu primeiro e nunca pede senhas, dados de cartão ou
documentos pela conversa.</p>

<h2>Fale com a gente</h2>
<p>Dúvidas sobre o atendimento ou sobre os seus dados: ${contato(c)}.</p>
`,
  });
}

export function privacidade(cfg) {
  const c = lerCfg(cfg);
  const secoes = [
    ["quem", "Quem cuida dos seus dados"],
    ["dados", "Quais dados recebemos"],
    ["origem", "De onde vêm os dados"],
    ["finalidades", "Para que usamos"],
    ["base-legal", "Base legal"],
    ["automaticas", "Respostas automáticas e inteligência artificial"],
    ["compartilhamento", "Com quem compartilhamos"],
    ["internacional", "Transferência para outros países"],
    ["prazo", "Por quanto tempo guardamos"],
    ["direitos", "Seus direitos"],
    ["exclusao", "Como pedir a exclusão"],
    ["seguranca", "Segurança"],
    ["menores", "Menores de 18 anos"],
    ["alteracoes", "Alterações desta política"],
  ];
  const sumario = secoes.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("\n  ");
  const h2 = (id) => {
    const i = secoes.findIndex(([s]) => s === id);
    return `<h2 id="${id}"><span class="n">${i + 1}.</span>${secoes[i][1]}</h2>`;
  };

  return pagina(cfg, {
    caminho: "/privacidade",
    titulo: "Política de Privacidade",
    descricao: `Como a ferramenta de atendimento de ${CRIADORA} (${MARCA}) trata os dados de quem escreve para as contas no Instagram e no Facebook.`,
    conteudo: `
<p class="chapeu">${escapeHtml(MARCA)}</p>
<h1>Política de Privacidade</h1>
<p class="data">Última atualização: ${ATUALIZADO_EM}</p>

<p class="lead">Esta política explica como a ferramenta de atendimento das contas de
${escapeHtml(CRIADORA)} / ${escapeHtml(MARCA)} ${noInstagram(c)} e no Facebook trata os dados de
quem manda mensagens ou comentários para essas contas. Ela segue a Lei Geral de Proteção de
Dados (LGPD, Lei nº 13.709/2018).</p>

<div class="caixa resumo">
  <h2>Em resumo</h2>
  <ul>
    <li>Recebemos o que você escreve para a conta (mensagens diretas e comentários), seu
    identificador e seu nome de usuário, para responder e para as finalidades da
    <a href="#finalidades">seção ${secoes.findIndex(([s]) => s === "finalidades") + 1}</a>.</li>
    <li>Algumas respostas são automáticas e podem ser escritas por inteligência artificial.
    Escreva <strong>${PALAVRA_ATENDENTE}</strong> para falar com uma pessoa.</li>
    <li>Guardamos por até ${c.retencaoDias} dias e depois apagamos automaticamente.</li>
    <li>Não vendemos seus dados. Você pode pedir a exclusão quando quiser:
    <a href="/exclusao-de-dados">veja como</a>.</li>
  </ul>
</div>

<nav aria-label="Seções">
<ol class="sumario">
  ${sumario}
</ol>
</nav>

${h2("quem")}
<p>O responsável pelos seus dados (controlador, na linguagem da LGPD) é ${controlador(c)}.</p>
<p>Os pedidos e as dúvidas sobre dados pessoais são atendidos diretamente pelo controlador,
${contato(c)}. Esse é o canal para você, titular dos dados, exercer seus direitos e tirar dúvidas
sobre o tratamento.</p>

${h2("dados")}
<p>De quem conversa com a conta, recebemos apenas o que chega nessa conversa:</p>
<ul>
  <li><strong>Identificação na plataforma:</strong> o número que o Instagram ou o Facebook usa
  para identificar você na conversa com a conta e, quando a plataforma informa, seu nome de
  usuário ou seu nome.</li>
  <li><strong>O que você escreve:</strong> o texto das mensagens diretas que você envia para a
  conta e dos comentários que você faz nas publicações dela.</li>
  <li><strong>Data e hora</strong> de cada mensagem ou comentário.</li>
  <li><strong>Informações técnicas que vêm junto:</strong> o identificador da mensagem, do
  comentário e da publicação; toques em botões e respostas rápidas da conversa; reações; e,
  quando houver, links de anexos (como foto, áudio ou figurinha) e a indicação do anúncio ou
  link pelo qual a conversa começou.</li>
</ul>
<p>Não recebemos sua senha, sua lista de contatos, suas conversas com outras pessoas nem o
que você faz fora da conversa com a conta.</p>
<p><strong>Dados sensíveis:</strong> não pedimos informações sobre saúde, vida sexual,
religião, opinião política, origem racial ou étnica, nem dados biométricos, e pedimos que você
não as envie. Se você enviar, não usamos essas informações para nada além de ler a mensagem:
quando identificamos que uma mensagem tem dado sensível, ela não é repassada ao provedor de
inteligência artificial, a conversa passa para uma pessoa da equipe e a mensagem é apagada.</p>
<h3>De quem administra as contas e conecta a ferramenta</h3>
<p>Quem administra as contas da ${escapeHtml(CRIADORA)} conecta essas contas à ferramenta pelo
login do Facebook. Nesse momento a plataforma nos informa:</p>
<ul>
  <li>o nome e o identificador do perfil de quem conectou, usados só para saber quem fez a
  conexão;</li>
  <li>a lista das Páginas que essa pessoa administra, usada só para escolher a Página da
  ${escapeHtml(CRIADORA)}: as outras não são guardadas nem usadas;</li>
  <li>o identificador e o nome de usuário da conta do Instagram ligada a essa Página;</li>
  <li>a autorização de acesso (token) da Página, guardada como segredo no servidor.</li>
</ul>
<p>Esses dados ficam guardados enquanto a conexão existir. Para apagá-los, basta remover o app
(veja a página <a href="/exclusao-de-dados">Exclusão de dados</a>).</p>

${h2("origem")}
<p>Os dados vêm da Meta, a empresa do Instagram, do Facebook e do Messenger. Ela avisa esta
ferramenta quando você manda uma mensagem para a conta, comenta numa publicação dela, toca num
botão da conversa ou reage a uma mensagem. Não compramos dados nem buscamos informações sobre
você em outros lugares.</p>
<p>Os dados de quem administra as contas também vêm da Meta, no login do Facebook feito para
conectar as contas à ferramenta.</p>

${h2("finalidades")}
<p>Usamos os dados para:</p>
<ul>
  <li><strong>Ler e responder</strong> suas mensagens diretas e seus comentários, tirar suas
  dúvidas e indicar onde encontrar o que você procura, inclusive com respostas automáticas que
  podem ser geradas por inteligência artificial.</li>
  <li><strong>Medir quais respostas ajudam</strong> as pessoas a encontrar o que procuram, para
  melhorar os textos. Essa medição olha para o conjunto das conversas e não é usada para montar
  perfil de ninguém.</li>
  <li><strong>Seguir as regras das plataformas e evitar repetição,</strong> por exemplo, não
  responder duas vezes ao mesmo comentário e respeitar os prazos de resposta do Instagram e do
  Messenger.</li>
  <li><strong>Atender os seus pedidos</strong> sobre dados pessoais e proteger a ferramenta
  contra fraude e abuso.</li>
</ul>
<p>Não usamos seus dados para nenhuma outra finalidade além das descritas aqui.</p>

${h2("base-legal")}
<ul>
  <li><strong>Responder mensagens e comentários:</strong> legítimo interesse (art. 7º, IX), em
  atender quem procura a conta. Quando você pergunta sobre algo que quer contratar, também a
  realização de procedimentos preliminares a pedido do titular (art. 7º, V).</li>
  <li><strong>Medir quais respostas ajudam:</strong> legítimo interesse (art. 7º, IX), usando
  só os dados necessários (art. 10).</li>
  <li><strong>Regras das plataformas, segurança e prevenção de abuso:</strong> legítimo
  interesse (art. 7º, IX).</li>
  <li><strong>Atender pedidos de titulares e guardar o registro desses pedidos:</strong>
  cumprimento de obrigação legal (art. 7º, II).</li>
</ul>
<p>Você pode se opor a qualquer tratamento baseado em legítimo interesse (art. 18, § 2º). Basta
pedir pelos canais desta política.</p>

${h2("automaticas")}
<p>${escapeHtml(CRIADORA)} é uma personagem virtual: a imagem, a voz e os textos dela são criados
com inteligência artificial e administrados pela equipe de ${escapeHtml(MARCA)}. Se você perguntar
na conversa, a resposta nunca vai negar isso.</p>
<p>Algumas respostas são enviadas automaticamente e podem ser escritas por um sistema de
inteligência artificial. A primeira resposta automática de cada conversa avisa que ela é
automática, e o aviso se repete quando a conversa volta para o atendimento automático depois de
uma pausa longa ou depois de você falar com uma pessoa.</p>
<p>Respostas automáticas podem conter erros. Para falar com uma pessoa, escreva
<strong>${PALAVRA_ATENDENTE}</strong> na conversa: as respostas automáticas param naquela
conversa e alguém da equipe responde assim que possível.</p>
<p>A inteligência artificial só escreve textos de resposta. Ela não toma decisões que afetem
seus direitos. Mesmo assim, você pode pedir que uma pessoa revise qualquer resposta automática
(art. 20 da LGPD).</p>
<p>As respostas, automáticas ou não, nunca pedem senha, dados de cartão, dados bancários ou
documentos.</p>

${h2("compartilhamento")}
<p>Compartilhamos dados só com quem precisa deles para o atendimento funcionar:</p>
<ul>
  <li><strong>Meta (Instagram, Facebook e Messenger):</strong> é por onde as mensagens chegam e
  por onde as respostas são enviadas. A Meta também trata esses dados segundo a política de
  privacidade dela.</li>
  <li><strong>Cloudflare:</strong> hospeda esta ferramenta e o banco de dados onde as mensagens
  ficam guardadas pelo prazo da seção ${secoes.findIndex(([s]) => s === "prazo") + 1}.</li>
  <li><strong>Provedor de inteligência artificial:</strong> quando a resposta for escrita por
  inteligência artificial, o provedor contratado para isso recebe o texto da conversa necessário
  para escrever a resposta. Só contratamos provedor que se comprometa por escrito a usar esse
  texto apenas para gerar a resposta para nós, e não para outras finalidades, como treinar os
  modelos dele.</li>
  <li><strong>Autoridades:</strong> quando a lei ou uma ordem judicial exigir.</li>
</ul>
<p>A Cloudflare e o provedor de inteligência artificial são operadores: tratam os dados em nosso
nome e seguindo as nossas instruções. A Meta trata os dados como controladora própria, segundo
a política de privacidade dela.</p>
<p>Não vendemos, não alugamos e não cedemos seus dados a ninguém.</p>

${h2("internacional")}
<p>A Meta, a Cloudflare e o provedor de inteligência artificial podem guardar ou processar
dados em servidores fora do Brasil, por exemplo nos Estados Unidos. Essa transferência só
acontece nas hipóteses do art. 33 da LGPD, com as garantias de proteção de dados previstas nos
contratos desses fornecedores.</p>

${h2("prazo")}
<p>As mensagens, os comentários e as informações técnicas ficam guardados por até
<strong>${c.retencaoDias} dias</strong> e são apagados automaticamente depois disso (a limpeza
roda todos os dias). Se você pedir a exclusão, apagamos antes.</p>
<p>De cada pedido de exclusão guardamos só o código de confirmação, a data, o andamento, quantos
registros foram apagados e um identificador pseudonimizado (um código calculado a partir do seu
identificador com uma chave secreta, do qual não dá para voltar ao identificador sem essa chave),
sem nenhuma mensagem. Isso serve para você acompanhar o pedido e para comprovarmos que ele foi
atendido.</p>

${h2("direitos")}
<p>Pela LGPD (art. 18), você pode, a qualquer momento:</p>
<ul>
  <li>confirmar se tratamos dados seus e ter acesso a eles;</li>
  <li>corrigir dados incompletos, errados ou desatualizados;</li>
  <li>pedir a anonimização, o bloqueio ou a eliminação de dados desnecessários, excessivos ou
  tratados em desacordo com a lei;</li>
  <li>pedir a portabilidade dos dados para outro fornecedor;</li>
  <li>pedir a eliminação dos seus dados;</li>
  <li>saber com quem compartilhamos seus dados;</li>
  <li>saber quando é possível não dar consentimento e o que acontece nesse caso, e revogar o
  consentimento quando ele for a base do tratamento;</li>
  <li>se opor a um tratamento baseado em legítimo interesse;</li>
  <li>pedir que uma pessoa revise uma resposta automática (art. 20);</li>
  <li>reclamar à Autoridade Nacional de Proteção de Dados (ANPD), em
  <a href="https://www.gov.br/anpd" rel="noopener">gov.br/anpd</a>.</li>
</ul>
<p>Para exercer qualquer um deles, fale com a gente ${contato(c)}. Respondemos na hora, de
forma simplificada, quando for possível, ou com uma resposta completa em até ${PRAZO_DIAS} dias
(art. 19). Para proteger você, podemos pedir que confirme que a conta é sua, por exemplo
escrevendo pela mesma conta que conversou com a gente.</p>

${h2("exclusao")}
<p>Você pode pedir a exclusão dos seus dados a qualquer momento, sem precisar explicar o motivo.
O jeito mais simples é mandar uma mensagem direta com <strong>${PALAVRA_APAGAR}</strong>${c.instagram ? ` para ${linkInstagram(c)}` : ""}:
assim que a mensagem chega, a ferramenta apaga tudo o que guardou da sua conta. Os outros
caminhos, o prazo e o acompanhamento do pedido estão na página
<a href="/exclusao-de-dados">Exclusão de dados</a>.</p>

${h2("seguranca")}
<ul>
  <li>Todas as conexões são criptografadas (HTTPS).</li>
  <li>A ferramenta só aceita avisos que chegam com a assinatura digital da plataforma; avisos
  falsificados são recusados.</li>
  <li>As chaves de acesso ficam guardadas como segredos no servidor, fora do código.</li>
  <li>Só quem administra a ferramenta tem acesso ao banco de dados.</li>
  <li>Guardamos o mínimo necessário e pelo menor tempo possível.</li>
</ul>
<p>Se acontecer um incidente de segurança que possa trazer risco ou dano relevante a você,
avisaremos você e a ANPD, como manda a LGPD (art. 48).</p>

${h2("menores")}
<p>Este atendimento não se destina a menores de 18 anos. Se você tem menos de 18 anos, por
favor não use. Se percebermos que estamos conversando com alguém menor de 18 anos, paramos as
respostas automáticas e apagamos os dados dessa conversa.</p>

${h2("alteracoes")}
<p>Se esta política mudar, a nova versão fica nesta mesma página, com a data de atualização no
topo. Mudanças importantes (na finalidade, na forma ou no prazo do tratamento, em quem é o
controlador ou com quem compartilhamos) serão avisadas com destaque aqui (art. 8º, § 6º).</p>

<details class="ingles" lang="en">
  <summary>Summary in English</summary>
  <p>This is the privacy policy of the customer-service tool used by ${escapeHtml(CRIADORA)} /
  ${escapeHtml(MARCA)} on Instagram${c.instagram ? ` (@${escapeHtml(c.instagram)})` : ""} and
  Facebook. The data controller is ${escapeHtml(c.nome)}. Through Meta's platform we receive the
  direct messages and comments people send to these accounts (platform ID, username, message or
  comment text, date and time, technical IDs) to answer them, to measure in aggregate which
  answers help, to follow the platforms' rules and to handle data requests. When the account
  administrator connects the accounts with Facebook Login we also receive the administrator's name
  and ID, the list of Pages they manage (used only to pick Sophia's Page), the linked Instagram
  account's ID and username, and the Page access token, kept while the connection exists. We do
  not ask for sensitive data; if someone sends it, it is not sent to the AI provider and is
  deleted once identified. Some replies are automated and may be written by AI; the first
  automated reply says so, typing "${PALAVRA_ATENDENTE}" reaches a person and typing
  "${PALAVRA_PARAR}" stops the replies. Data is hosted on Cloudflare, may be sent to a contracted
  AI provider only to write replies (never to train its models), is never sold, and is deleted
  automatically after ${c.retencaoDias} days. To have your data deleted, send "${PALAVRA_APAGAR}" by direct
  message${c.instagram ? ` to @${escapeHtml(c.instagram)}` : ""}${c.email ? ` or email ${linkEmail(c)}` : ""},
  or remove the app in your Facebook or Instagram settings. Requests are completed within
  ${PRAZO_DIAS} days. Details: <a href="/exclusao-de-dados">data deletion</a>.</p>
</details>
`,
  });
}

export function termos(cfg) {
  const c = lerCfg(cfg);
  let n = 0;
  const h2 = (t) => `<h2><span class="n">${++n}.</span>${t}</h2>`;
  return pagina(cfg, {
    caminho: "/termos",
    titulo: "Termos de Uso",
    descricao: `Regras do atendimento de ${CRIADORA} (${MARCA}) no Instagram e no Facebook.`,
    conteudo: `
<p class="chapeu">${escapeHtml(MARCA)}</p>
<h1>Termos de Uso</h1>
<p class="data">Última atualização: ${ATUALIZADO_EM}</p>

<p class="lead">Estes termos valem para quem conversa com as contas de ${escapeHtml(CRIADORA)} /
${escapeHtml(MARCA)} ${noInstagram(c)} e no Facebook atendidas por esta ferramenta. Ao mandar
uma mensagem ou um comentário para essas contas, você concorda com eles.</p>

${h2("O que é a ferramenta")}
<p>É a ferramenta que recebe as mensagens diretas e os comentários enviados às contas e ajuda
a respondê-los. Ela é mantida por ${controlador(c)}. Ela só responde a quem escreveu primeiro e
segue as regras de mensagens do Instagram e do Messenger, como o prazo de 24 horas para
responder.</p>

${h2("Respostas automáticas e inteligência artificial")}
<ul>
  <li>${escapeHtml(CRIADORA)} é uma personagem virtual criada com inteligência artificial e
  administrada pela equipe de ${escapeHtml(MARCA)}.</li>
  <li>Algumas respostas são automáticas e podem ser escritas por inteligência artificial. A
  conversa avisa quando a resposta é automática.</li>
  <li>Respostas automáticas podem conter erros, ficar incompletas ou não entender bem a
  pergunta. Se algo parecer errado, peça para falar com uma pessoa: nós corrigimos.</li>
  <li>A resposta automática não substitui o atendimento por uma pessoa quando você pede. Escreva
  <strong>${PALAVRA_ATENDENTE}</strong> a qualquer momento: as respostas automáticas param
  naquela conversa e alguém da equipe responde assim que possível.</li>
  <li>Se você não quiser mais receber respostas, escreva <strong>${PALAVRA_PARAR}</strong> na
  conversa ou bloqueie a conta: nós respeitamos.</li>
</ul>

${h2("Uso permitido")}
<p>Use o atendimento para tirar dúvidas e falar com a conta de forma respeitosa. É proibido:</p>
<ul>
  <li>enviar spam, correntes ou mensagens em massa;</li>
  <li>ofender, ameaçar, assediar ou discriminar qualquer pessoa;</li>
  <li>enviar conteúdo ilegal ou dados pessoais de outras pessoas;</li>
  <li>tentar enganar as respostas automáticas para que gerem conteúdo impróprio, ofensivo ou
  ilegal;</li>
  <li>tentar invadir, sobrecarregar ou atrapalhar a ferramenta;</li>
  <li>se passar por outra pessoa.</li>
</ul>
<p>Em caso de uso abusivo, podemos parar de responder, bloquear a conta na plataforma e
comunicar a plataforma ou as autoridades, quando for o caso.</p>

${h2("Idade")}
<p>O atendimento é destinado a maiores de 18 anos. Se você tem menos de 18 anos, por favor não
use.</p>

${h2("Links e sites de outras empresas")}
<p>As respostas podem indicar links. Sites e serviços de outras empresas têm regras e políticas
próprias, que valem quando você os usa.</p>

${h2("Disponibilidade e responsabilidade")}
<p>O atendimento depende do Instagram, do Facebook e de outros fornecedores e pode ficar fora do
ar ou atrasar. Não garantimos resposta imediata nem que toda mensagem será respondida de forma
automática. Fazemos o possível para que as informações estejam certas e corrigimos o que estiver
errado assim que soubermos. Nada nestes termos limita direitos que a lei garante a você,
inclusive os do Código de Defesa do Consumidor.</p>

${h2("Privacidade")}
<p>O tratamento dos seus dados está explicado na <a href="/privacidade">Política de
Privacidade</a>. Para pedir a exclusão, veja <a href="/exclusao-de-dados">Exclusão de
dados</a>.</p>

${h2("Mudanças nestes termos")}
<p>Podemos atualizar estes termos. A versão em vigor fica sempre nesta página, com a data de
atualização no topo.</p>

${h2("Lei aplicável e foro")}
<p>Estes termos seguem as leis do Brasil. Qualquer disputa será resolvida no foro do seu
domicílio, como garante o Código de Defesa do Consumidor.</p>

${h2("Contato")}
<p>Fale com a gente ${contato(c)}.</p>
`,
  });
}

// Como o código de um pedido aparece: nomes que o Worker grava em exclusoes.status.
// Situação desconhecida aparece como veio, escapada.
function situacao(bruto) {
  const s = String(bruto ?? "").trim().toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s-]+/g, "_");
  if (["concluido", "concluida", "apagado", "apagados", "excluido", "finalizado", "completo", "completed", "done", "ok"].includes(s)) {
    return { classe: "ok", rotulo: "Concluído", texto: "Os dados ligados a este pedido foram apagados." };
  }
  if (["erro", "falha", "falhou", "error", "failed"].includes(s)) {
    return {
      classe: "espera", rotulo: "Em análise",
      texto: `A exclusão automática não terminou. Uma pessoa da equipe vai concluir o pedido dentro do prazo de ${PRAZO_DIAS} dias contados da data do pedido.`,
    };
  }
  if (!s || ["recebido", "pendente", "em_andamento", "andamento", "processando", "aberto", "pending", "received", "processing"].includes(s)) {
    return {
      classe: "espera", rotulo: "Em andamento",
      texto: `Recebemos o pedido e estamos apagando os dados. Isso termina em até ${PRAZO_DIAS} dias contados da data do pedido.`,
    };
  }
  return {
    classe: "espera", rotulo: escapeHtml(bruto),
    texto: `Recebemos o pedido. Ele é concluído em até ${PRAZO_DIAS} dias contados da data do pedido.`,
  };
}

function blocoStatus(c, status) {
  if (!status) {
    return `
<section class="caixa" id="acompanhar">
  <h2>Acompanhar um pedido</h2>
  <p>Quando o pedido é feito pela remoção do app, a plataforma mostra um código de confirmação
  com um link para esta página. Abra esse link para ver aqui o andamento. Ele tem este formato:
  <code>${escapeHtml(c.base)}/exclusao-de-dados?codigo=…</code></p>
</section>`;
  }
  const codigo = `<code>${escapeHtml(status.codigo)}</code>`;
  // Código fora do formato: não repete o que veio no link (evita frase falsa no domínio oficial).
  if (status.inexistente && !status.codigo) {
    return `
<section class="caixa alerta" id="acompanhar" role="status">
  <h2>Código inválido</h2>
  <p>O código deste link não é válido ou não foi encontrado. Confira se o link foi aberto
  inteiro, sem cortar o final. Se o problema continuar, fale com a gente ${contato(c)}.</p>
</section>`;
  }
  if (status.inexistente) {
    return `
<section class="caixa alerta" id="acompanhar" role="status">
  <h2>Código não encontrado</h2>
  <p>Não encontramos nenhum pedido com o código ${codigo}. Confira se o link foi aberto
  inteiro, sem cortar o final. Se o problema continuar, fale com a gente ${contato(c)} e informe
  o código.</p>
</section>`;
  }
  const st = situacao(status.status);
  return `
<section class="caixa ${st.classe}" id="acompanhar" role="status">
  <h2>Seu pedido</h2>
  <dl class="ficha">
    <dt>Código</dt><dd>${codigo}</dd>
    <dt>Pedido em</dt><dd>${quando(status.pedido_em)}</dd>
    <dt>Situação</dt><dd><span class="etiqueta">${st.rotulo}</span></dd>
  </dl>
  <p>${st.texto}</p>
  <p>Este pedido apaga o que está ligado à conta que foi conectada à ferramenta. Se você também
  mandou mensagens ou comentários para a conta, peça a exclusão por mensagem direta
  (veja abaixo) para termos certeza de apagar tudo.</p>
</section>`;
}

export function exclusao(cfg, status) {
  const c = lerCfg(cfg);
  return pagina(cfg, {
    caminho: "/exclusao-de-dados",
    titulo: "Exclusão de dados",
    descricao: `Como pedir a exclusão dos seus dados da ferramenta de atendimento de ${CRIADORA} (${MARCA}) e acompanhar o pedido.`,
    indexar: !status,
    conteudo: `
<p class="chapeu">${escapeHtml(MARCA)}</p>
<h1>Exclusão de dados</h1>
<p class="lead">Você pode pedir a exclusão dos dados que a ferramenta de atendimento guardou
sobre você a qualquer momento, sem precisar explicar o motivo. Concluímos em até
${PRAZO_DIAS} dias.</p>
${status ? blocoStatus(c, status) : ""}
<h2>O que é apagado</h2>
<p>Apagamos as suas mensagens diretas, os seus comentários e as informações técnicas ligadas a
eles (veja a lista completa na <a href="/privacidade#dados">Política de Privacidade</a>).</p>
<p>De cada pedido guardamos só o código de confirmação, a data, o andamento, quantos registros
foram apagados e um identificador pseudonimizado (calculado com uma chave secreta, sem o seu
identificador original), sem nenhuma mensagem, para comprovar que o pedido foi atendido.</p>

<h2>Se você conversou com a conta (o caso mais comum)</h2>
<ol class="passos">
  <li><strong>Por mensagem direta:</strong> mande <strong>${PALAVRA_APAGAR}</strong>
  ${c.instagram ? `para ${linkInstagram(c)} no Instagram` : "para a conta no Instagram"}, ou
  na mesma conversa do Messenger, se você conversou pelo Facebook. Use a mesma conta que
  conversou com a gente: é por ela que encontramos os seus dados. Assim que a mensagem chega, a
  ferramenta apaga tudo o que guardou dessa conta, e uma pessoa da equipe responde confirmando.</li>
  ${c.email ? `<li><strong>Por e-mail:</strong> escreva para ${linkEmail(c)} informando o seu
  nome de usuário no Instagram ou o seu nome no Facebook. Para proteger você, podemos pedir que
  confirme o pedido pela própria conta.</li>` : ""}
</ol>

<h2>Se você conectou sua conta do Facebook ou do Instagram à ferramenta</h2>
<p>Isso costuma acontecer só com quem administra as contas, que conectam pelo login do Facebook.
Nesse caso, basta remover o app:</p>
<ul>
  <li><strong>No Facebook:</strong> Configurações e privacidade → Configurações → Apps e sites
  (ou Integrações comerciais) → escolha o app desta ferramenta → Remover.</li>
  <li><strong>Se você conectou pelo login do Instagram:</strong> Configurações → Permissões do
  site (em algumas versões, Segurança) → Apps e sites → escolha o app → Remover.</li>
</ul>
<p>Os nomes dos menus podem variar um pouco conforme a versão. Quando você remove o app, a
plataforma nos avisa automaticamente, apagamos os dados ligados à conta conectada e a plataforma
mostra um código de confirmação com um link para acompanhar o pedido nesta página.</p>

<h2>Prazo</h2>
<p>Concluímos todo pedido em até ${PRAZO_DIAS} dias, quase sempre bem antes. Os pedidos feitos
por mensagem direta e pela remoção do app costumam ser atendidos na hora. Mesmo sem pedido, tudo é
apagado automaticamente ${c.retencaoDias} dias depois de recebido.</p>

<h2>O que fica fora do nosso alcance</h2>
<p>As mensagens continuam na sua conversa dentro do Instagram ou do Facebook, que são guardadas
pela própria Meta. Para apagá-las lá, use as opções da plataforma (por exemplo, cancelar o envio
de uma mensagem ou apagar um comentário).</p>
${status ? "" : blocoStatus(c, null)}
<h2>Dúvidas</h2>
<p>Fale com a gente ${contato(c)}. Mais detalhes sobre os seus direitos estão na
<a href="/privacidade#direitos">Política de Privacidade</a>.</p>

<details class="ingles" lang="en">
  <summary>Summary in English</summary>
  <p>To delete the data this customer-service tool stored about you, send
  "${PALAVRA_APAGAR}" by direct message${c.instagram ? ` to @${escapeHtml(c.instagram)} on Instagram` : ""}
  (or in the same Messenger conversation): the tool deletes what it stored from that account as
  soon as the message arrives${c.email ? `. You can also email ${linkEmail(c)}` : ""}. If you
  connected your Facebook or Instagram account to this tool, remove the app in Settings → Apps and
  websites (or Business integrations); Meta notifies us automatically and shows you a
  confirmation code that you can check on this page. Requests are completed within ${PRAZO_DIAS} days. All data is deleted
  automatically ${c.retencaoDias} days after it is received.</p>
</details>
`,
  });
}
