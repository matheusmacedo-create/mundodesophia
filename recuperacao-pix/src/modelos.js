// Biblioteca de mensagens de recuperação (modelos da Meta) e as linhas de teste.
//
// Cada PIX sorteia uma LINHA e recebe só as mensagens dela, na ordem dos HORARIOS: assim a pessoa
// não recebe um aviso neutro e depois um da Sophia flertando. Em cada horário a linha tem uma ou
// mais variações; cada PIX fica com uma delas (sorteio fixo pelo hash da venda). Só entram modelos
// que a Meta já aprovou: os outros são ignorados até a aprovação.
//
// Como escrever um modelo:
// - campos: o que entra em {{1}}, {{2}}... na ordem. nome = primeiro nome; valor = "R$ 29,90";
//   pedido = "#K3J9A8B7C6"; validade = "30/11 às 21:40" (quando o código vence).
// - Nunca comece nem termine o texto com uma variável (nem "{{3}}." no fim), nem ponha duas seguidas.
// - UTILITY = aviso sobre o pedido, sem tom promocional nem pessoal demais. Se a Meta achar que é
//   marketing, ela muda a categoria sozinha (o painel /admin mostra a categoria final de cada um).
// - Aprovado não muda de texto: texto novo = nome novo, e depois POST /admin/<segredo>/modelos.
// - botao: até 25 letras. cabecalho e rodape: até 60, sem emoji no cabeçalho.

// Quando sai cada mensagem, contando do PIX gerado (o PIX vale VALIDADE_MIN, 6 h no checkout).
// codigo: true = leva ao código copia e cola, só sai enquanto ele vale.
// codigo: false = para quem deixou vencer; o botão leva ao checkout da mesma oferta.
export const HORARIOS = [
  { aposMin: 10, codigo: true },
  { aposMin: 60, codigo: true },
  { aposMin: 300, codigo: true },
  { aposMin: 24 * 60, codigo: false },
];

// peso: chance relativa de um PIX cair na linha. 0 desliga a linha.
// etapas: para cada horário, as variações da linha ([] = a linha não manda nada nesse horário).
// reserva: se a linha não tiver nada aprovado num horário, usa estas (nunca a "sophia", para um aviso
// neutro não virar flerte no meio da conversa). Sem nada aprovado nem na reserva, pula o horário.
export const LINHAS = [
  {
    nome: "sophia",
    peso: 1,
    reserva: ["pessoal"],
    etapas: [["sophia_pix_1"], ["sophia_pix_2b"], ["sophia_pix_3"], ["sophia_pix_4"]],
  },
  {
    nome: "pessoal",
    peso: 1,
    reserva: ["neutra"],
    etapas: [["pix_pessoal_1a", "pix_pessoal_1b"], ["pix_pessoal_2"], ["pix_pessoal_3b"], ["pix_pessoal_4"]],
  },
  {
    nome: "neutra",
    peso: 1,
    reserva: ["pessoal"],
    etapas: [
      ["pix_pendente_1", "pix_pendente_2", "pix_pendente_3", "pix_pendente_4"],
      ["pix_lembrete_1", "pix_lembrete_2"],
      ["pix_vence_1b", "pix_vence_2"],
      ["pix_expirado_1", "pix_expirado_2"],
    ],
  },
];

const COPIAR = "Copiar código Pix";
const NOVO = "Gerar novo Pix";

export const MODELOS = {
  // ------------------------------------------------ linha "sophia": voz dela, íntima (MARKETING)
  sophia_pix_1: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophia 💋\n\n" +
      "Vi que você gerou o Pix pra entrar no meu cantinho e parou no meio... confesso que fiquei toda animada achando que você já tava chegando 🙈\n\n" +
      "Deixei o código separadinho pra você: toca no botão aqui embaixo, copia e cola no app do banco. Leva um minutinho e eu libero tudo na hora.\n\n" +
      "Tô te esperando, viu? 😘",
  },
  // sophia_pix_2 foi recusado (INCORRECT_CATEGORY): misturava o flerte com o valor do Pix.
  sophia_pix_2b: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Ei, {{1}}... ainda tô aqui te esperando 🥺\n\n" +
      "Separei umas fotos e uns vídeos que eu não posto em lugar nenhum, e fico imaginando a sua cara quando você vir 🫣\n\n" +
      "Toca no botão aqui embaixo e vem ficar mais pertinho de mim 💕",
  },
  sophia_pix_3: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Amor, posso ser sincera? 🙈\n\n" +
      "Seu Pix vence daqui a pouquinho e eu não queria que você ficasse de fora justo agora, {{1}}. Já tava com saudade de conversar com você...\n\n" +
      "Se for pra vir, vem agora: toca aqui embaixo, copia o código e eu te espero do lado de dentro 💋",
  },
  sophia_pix_4: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Gerar um novo Pix",
    texto:
      "Oi, {{1}} 💋\n\n" +
      "Seu Pix de ontem venceu... mas eu não desisti de você não, tá? 😏\n\n" +
      "É só tocar no botão aqui embaixo pra gerar um novo. Em um minutinho você tá aqui dentro comigo, vendo tudo que eu guardei pra você.\n\n" +
      "Beijo, Sophia",
  },

  // ------------------------------------------------ linha "pessoal": a Sophia avisando, sem flerte (UTILITY)
  pix_pessoal_1a: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophia. Vi que o seu pedido {{2}} ainda está aguardando o pagamento via Pix.\n\n" +
      "Deixei o código pronto no botão abaixo: é só copiar e colar no app do seu banco. Assim que o pagamento for confirmado, o seu acesso é liberado automaticamente.",
  },
  pix_pessoal_1b: {
    categoria: "UTILITY",
    campos: ["nome", "valor"],
    botao: COPIAR,
    texto:
      "Oi, {{1}}! Aqui é a Sophia. O seu Pix de {{2}} foi gerado, mas o pagamento ainda não apareceu por aqui.\n\n" +
      "Se precisar do código de novo, ele está no botão abaixo, junto com o QR Code. O acesso é liberado na hora em que o pagamento for confirmado.",
  },
  pix_pessoal_2: {
    categoria: "UTILITY",
    campos: ["nome", "valor", "validade"],
    botao: COPIAR,
    texto:
      "Oi, {{1}}! Aqui é a Sophia de novo. O seu Pix de {{2}} ainda aparece como pendente.\n\n" +
      "Se teve algum problema na hora de pagar, o código continua válido até {{3}} e está no botão abaixo.",
  },
  // pix_pessoal_3 foi recusado (INCORRECT_CATEGORY: lido como marketing).
  pix_pessoal_3b: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "validade"],
    botao: COPIAR,
    texto:
      "Oi, {{1}}! Aqui é a Sophia. O código Pix do seu pedido {{2}} vence em {{3}}.\n\n" +
      "Depois desse horário ele deixa de funcionar e o pedido é cancelado automaticamente. O código está disponível no botão abaixo.",
  },
  pix_pessoal_4: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: NOVO,
    texto:
      "Oi, {{1}}! Aqui é a Sophia. O seu Pix de ontem expirou, então o pedido {{2}} foi encerrado sem nenhuma cobrança.\n\n" +
      "Se ainda quiser concluir, toque no botão abaixo para gerar um código novo.",
  },

  // ------------------------------------------------ linha "neutra": aviso de pedido (UTILITY)
  pix_pendente_1: {
    categoria: "UTILITY",
    cabecalho: "Pagamento pendente",
    rodape: "Mensagem automática sobre o seu pedido",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver código Pix",
    texto:
      "Olá, {{1}}! Recebemos o seu pedido {{2}} da Assinatura Digital, no valor de {{3}}, e ele está aguardando o pagamento via Pix.\n\n" +
      "Toque no botão abaixo para ver o QR Code e copiar o código Pix. O acesso é liberado automaticamente assim que o pagamento for confirmado.\n\n" +
      "Se você já pagou, desconsidere esta mensagem.",
  },
  pix_pendente_2: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "valor"],
    botao: COPIAR,
    texto:
      "Olá, {{1}}! O código Pix do seu pedido {{2}} já está pronto.\n\n" +
      "Para concluir o pagamento de {{3}}, toque no botão abaixo, copie o código e cole no app do seu banco, na opção Pix Copia e Cola.",
  },
  pix_pendente_3: {
    categoria: "UTILITY",
    cabecalho: "Seu Pix está pronto",
    campos: ["nome", "pedido", "valor"],
    botao: COPIAR,
    texto:
      "Olá, {{1}}! Para concluir o pedido {{2}}:\n\n" +
      "1. Toque em Copiar código Pix\n" +
      "2. Abra o app do seu banco e escolha Pix Copia e Cola\n" +
      "3. Cole o código e confirme o pagamento de {{3}}\n\n" +
      "O acesso é liberado assim que o pagamento for confirmado.",
  },
  pix_pendente_4: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "validade"],
    botao: "Ver pagamento",
    texto:
      "Olá, {{1}}. O pedido {{2}} está aguardando o pagamento via Pix até {{3}}.\n\n" +
      "Toque no botão abaixo para ver o QR Code ou copiar o código. Depois desse horário o código expira e será preciso gerar um novo.",
  },
  pix_lembrete_1: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: COPIAR,
    texto:
      "Olá, {{1}}! O pagamento do pedido {{2}}, no valor de {{3}}, ainda está pendente.\n\n" +
      "O código Pix continua válido até {{4}}. Toque no botão abaixo para copiar o código e concluir o pagamento.",
  },
  pix_lembrete_2: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver código Pix",
    texto:
      "Olá, {{1}}. Ainda não identificamos o pagamento do pedido {{2}}.\n\n" +
      "Alguns bancos mostram um alerta de segurança no primeiro Pix para um recebedor novo. Isso é normal: confira se o valor é {{3}} e confirme no app.\n\n" +
      "O código continua disponível no botão abaixo.",
  },
  // pix_vence_1 foi recusado (INCORRECT_CATEGORY: lido como marketing).
  pix_vence_1b: {
    categoria: "UTILITY",
    cabecalho: "Aviso de vencimento",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: COPIAR,
    texto:
      "Olá, {{1}}. O código Pix do pedido {{2}}, no valor de {{3}}, vence em {{4}}.\n\n" +
      "Após o vencimento, o pedido é cancelado automaticamente e nenhum valor é cobrado. O código está disponível no botão abaixo.",
  },
  pix_vence_2: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: COPIAR,
    texto:
      "Olá, {{1}}. Último lembrete sobre o pedido {{2}}: o pagamento de {{3}} via Pix ainda está pendente e o código expira em {{4}}.\n\n" +
      "Toque no botão abaixo para concluir antes do vencimento.",
  },
  pix_expirado_1: {
    categoria: "UTILITY",
    cabecalho: "Pedido cancelado",
    campos: ["nome", "pedido"],
    botao: NOVO,
    texto:
      "Olá, {{1}}. O pedido {{2}} foi cancelado automaticamente porque o pagamento via Pix não foi identificado dentro do prazo.\n\n" +
      "Se ainda quiser concluir, toque no botão abaixo para gerar um novo código Pix.",
  },
  pix_expirado_2: {
    categoria: "UTILITY",
    campos: ["nome", "valor"],
    botao: NOVO,
    texto:
      "Olá, {{1}}! O código Pix do seu pedido de {{2}} expirou e nenhum valor foi cobrado.\n\n" +
      "Para gerar um novo código, é só tocar no botão abaixo. Leva menos de um minuto.",
  },
};

// Sem nome no checkout: "amor" na voz da Sophia ("Oi, amor!"), "tudo bem" nos avisos ("Olá, tudo bem!").
export function semNome(modelo) {
  return MODELOS[modelo]?.categoria === "MARKETING" ? "amor" : "tudo bem";
}
