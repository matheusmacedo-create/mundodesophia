// Biblioteca de mensagens de recuperação (modelos da Meta) e as linhas de teste.
//
// Cada PIX sorteia uma LINHA e recebe só as mensagens dela, na ordem dos HORARIOS: assim a pessoa
// não recebe um aviso neutro e depois um da Sophya flertando. Em cada horário a linha tem uma ou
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
// - codigo = o Pix copia e cola, para mandar o código dentro da mensagem (sem precisar abrir o botão).
//   Modelo com codigo só sai para PIX que tem o código guardado.
//
// O que a Meta ensinou (recusas de 01/12/2026, todas INCORRECT_CATEGORY):
// - "Se ainda quiser concluir", "concluir a compra" soam como carrinho abandonado = marketing.
// - "Aqui é a Sophya" junto com aviso de vencimento = conversa de pessoa, não aviso do sistema.
// - Valor do Pix dentro de modelo de marketing também é recusado (mistura venda com cobrança).
// - Passam melhor os que parecem status/comprovante do pedido: número do pedido, valor, prazo,
//   regra de cancelamento ("cancelado automaticamente, nenhum valor é cobrado"), em tom de sistema.
// - "Código" repetido (e no cabeçalho, "Código Pix do pedido") pode ser lido como autenticação:
//   prefira "Pix Copia e Cola", "dados para pagamento".
// - Prazo em destaque ("vence em", "Vencimento do código Pix") + "o pedido é cancelado" foi recusado
//   (pix_pessoal_3b, recibo_status_3): soa como urgência para fechar a compra.
// - Convencer a pessoa a confirmar o pagamento ("é normal, pode confirmar", sobre o alerta do banco) foi
//   recusado na hora (pix_sophya_2b).
//
// 4ª rodada (linha "pedido" e variações novas da "pessoal"): confirmação do pedido que a pessoa fez e
// instrução de pagamento, sem urgência nem convite para "concluir": status, forma de pagamento,
// "os dados para pagamento estão no botão abaixo", "responda esta mensagem" (atendimento). Prazo só
// como dado do pedido ("Pagamento aceito até"), nunca como ameaça.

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
    etapas: [
      ["sophya_pix_1", "sophya_pix_1b", "sophya_pix_1c", "sophya_pix_1d"],
      ["sophia_pix_2b", "sophya_pix_2c", "sophya_pix_2d", "sophya_pix_2e"],
      ["sophia_pix_3", "sophya_pix_3b", "sophya_pix_3c", "sophya_pix_3d"],
      ["sophya_pix_4", "sophya_pix_4b", "sophya_pix_4c", "sophya_pix_4d"],
    ],
  },
  {
    nome: "pessoal",
    peso: 1,
    reserva: ["neutra", "recibo"],
    etapas: [
      ["pix_sophya_1a", "pix_sophya_1b", "pix_sophya_1c", "pix_sophya_1d", "pix_sophya_1e", "pix_sophya_1f", "pix_pessoal_1c"],
      ["pix_sophya_2a", "pix_sophya_2c", "pix_sophya_2d", "pix_sophya_2e", "pix_pessoal_2b"],
      ["pix_sophya_3a", "pix_sophya_3b", "pix_sophya_3c", "pix_sophya_3d", "pix_pessoal_3c", "pix_pessoal_3d"],
      ["pix_sophya_4a", "pix_sophya_4b", "pix_sophya_4c", "pix_sophya_4d", "pix_pessoal_4b"],
    ],
  },
  {
    nome: "neutra",
    peso: 1,
    reserva: ["recibo", "pessoal"],
    etapas: [
      ["pix_pendente_1", "pix_pendente_2", "pix_pendente_3", "pix_pendente_4", "pix_reserva_1"],
      ["pix_lembrete_1", "pix_lembrete_2", "pix_naoconcluido_2"],
      ["pix_vence_1b", "pix_vence_2", "pix_reserva_3"],
      ["pix_expirado_1", "pix_expirado_2"],
    ],
  },
  {
    // Formato de comprovante/status do pedido, o mais claramente "utility" para a Meta. Algumas
    // variações trazem o código copia e cola na própria mensagem.
    nome: "recibo",
    peso: 1,
    reserva: ["neutra"],
    etapas: [
      ["recibo_pedido_1", "recibo_codigo_1", "recibo_codigo_1b", "recibo_status_1"],
      ["recibo_ajuda_2", "recibo_codigo_2"],
      ["recibo_vence_3", "recibo_status_3", "recibo_status_3b"],
      ["recibo_cancelado_4", "recibo_status_4"],
    ],
  },
  {
    // Confirmação do pedido e instrução de pagamento, sem urgência (4ª rodada, a aposta para a Meta
    // aprovar como utility).
    nome: "pedido",
    peso: 1,
    reserva: ["recibo", "neutra"],
    etapas: [
      ["pedido_criado_1", "pedido_instrucoes_1", "pedido_copiaecola_1", "pedido_registro_1"],
      ["pedido_status_2", "pedido_suporte_2", "pedido_banco_2"],
      ["pedido_prazo_3", "pedido_status_3", "pedido_copiaecola_3"],
      ["pedido_encerrado_4", "pedido_cancelado_4", "pedido_status_4"],
    ],
  },
];

// Acesso por WhatsApp: sai uma vez, quando a venda é paga e o WhatsApp da pessoa é conhecido (deixado na tela
// do PIX, digitado no checkout ou mandado no botão "Receber o Pix no WhatsApp"). O botão leva a /p/<link>,
// que, pago, abre o link de acesso (ACESSO_LINK no wrangler.jsonc).
export const ACESSO = ["acesso_liberado_1", "acesso_liberado_2"];

const COPIAR = "Copiar código Pix";
const NOVO = "Gerar novo Pix";
const NOVO_CODIGO = "Gerar novo código";

export const MODELOS = {
  // ------------------------------------------------ acesso liberado (UTILITY, fora das linhas de teste)
  acesso_liberado_1: {
    categoria: "UTILITY",
    cabecalho: "Pagamento confirmado",
    campos: ["nome", "pedido"],
    botao: "Acessar agora",
    texto:
      "Olá, {{1}}! O pagamento do pedido {{2}} foi confirmado ✅\n\n" +
      "O seu acesso já está liberado no botão abaixo. Guarde esta mensagem para entrar de novo quando quiser.",
  },
  acesso_liberado_2: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Acessar agora",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 💕 Recebi o pagamento do seu pedido {{2}}.\n\n" +
      "O seu acesso está no botão abaixo. Guarde esta mensagem para entrar de novo quando quiser 😘",
  },
  // ------------------------------------------------ linha "sophia": voz dela, íntima (MARKETING)
  // O nome dela é Sophya, com y (o nome verificado do número é "Sophya Coutinho"). Os primeiros modelos
  // saíram com "Sophia" e foram tirados da biblioteca (sophia_pix_1, sophia_pix_4, pix_pessoal_1a,
  // _1b, _2, _3b e _4): continuam na Meta, mas não são mais usados.
  sophya_pix_1: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 💋\n\n" +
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
  sophya_pix_4: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Gerar um novo Pix",
    texto:
      "Oi, {{1}} 💋\n\n" +
      "Seu Pix de ontem venceu... mas eu não desisti de você não, tá? 😏\n\n" +
      "É só tocar no botão aqui embaixo pra gerar um novo. Em um minutinho você tá aqui dentro comigo, vendo tudo que eu guardei pra você.\n\n" +
      "Beijo, Sophya",
  },

  // ------------------------------------------------ linha "pessoal": a Sophya avisando, sem flerte (UTILITY)
  // No estilo do pix_pessoal_1b ("Aqui é a Sophya", pagamento que "não apareceu por aqui"), que é o
  // preferido. Sem prazo em destaque (com "Aqui é a ..." + vencimento a Meta recusou).
  pix_sophya_1a: {
    categoria: "UTILITY",
    campos: ["nome", "valor"],
    botao: COPIAR,
    texto:
      "Oi, {{1}}! Aqui é a Sophya. O seu Pix de {{2}} foi gerado, mas o pagamento ainda não apareceu por aqui.\n\n" +
      "Se precisar do código de novo, ele está no botão abaixo, junto com o QR Code. O acesso é liberado na hora em que o pagamento for confirmado.",
  },
  pix_sophya_1b: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya. Vi que o seu pedido {{2}} ainda está aguardando o pagamento via Pix.\n\n" +
      "Deixei o código pronto no botão abaixo: é só copiar e colar no app do seu banco. Assim que o pagamento for confirmado, o seu acesso é liberado automaticamente.",
  },
  pix_sophya_1c: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 😊 Recebi o seu pedido {{2}}, que está aguardando o pagamento via Pix.\n\n" +
      "O QR Code e o código para copiar estão no botão abaixo. Assim que o pagamento cair, eu libero o seu acesso.",
  },
  pix_sophya_1d: {
    categoria: "UTILITY",
    campos: ["nome", "codigo", "valor"],
    botao: "Ver QR Code",
    texto:
      "Oi, {{1}}! Aqui é a Sophya. Para facilitar, segue o Pix Copia e Cola do seu pedido:\n\n{{2}}\n\n" +
      "É só copiar e colar no app do seu banco e conferir o valor de {{3}}. O QR Code está no botão abaixo.",
  },
  pix_sophya_2a: {
    categoria: "UTILITY",
    campos: ["nome", "valor"],
    botao: COPIAR,
    texto:
      "Oi, {{1}}! Aqui é a Sophya de novo. O seu Pix de {{2}} ainda aparece como pendente por aqui.\n\n" +
      "Se deu algum problema na hora de pagar, o código está no botão abaixo. E se tiver qualquer dúvida, é só me responder aqui.",
  },
  // pix_sophya_2b foi recusado na hora (INCORRECT_CATEGORY): explicava o alerta do banco e dizia "pode
  // confirmar", lido como empurrar o pagamento.
  pix_sophya_2d: {
    categoria: "UTILITY",
    campos: ["nome", "valor"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya. Conferi aqui e o pagamento do seu Pix de {{2}} ainda não foi identificado.\n\n" +
      "Se aconteceu algum erro no app do banco, o código está no botão abaixo. Qualquer dúvida, é só me responder aqui.",
  },
  pix_sophya_2c: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya. Ainda não recebi a confirmação do pagamento do seu pedido {{2}}.\n\n" +
      "Se você já pagou, pode desconsiderar esta mensagem. Se não, o código está no botão abaixo.",
  },
  pix_sophya_3a: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: COPIAR,
    texto:
      "Oi, {{1}}! Aqui é a Sophya. O seu pedido {{2}} continua aguardando o pagamento via Pix.\n\n" +
      "O código ainda está valendo e fica no botão abaixo. Qualquer dúvida, é só me responder aqui.",
  },
  pix_sophya_3b: {
    categoria: "UTILITY",
    campos: ["nome", "valor"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya. Passando só pra te avisar que o seu Pix de {{2}} ainda não foi pago.\n\n" +
      "O QR Code e o código para copiar estão no botão abaixo.",
  },
  pix_sophya_3c: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "codigo"],
    botao: "Ver QR Code",
    texto:
      "Oi, {{1}}! Aqui é a Sophya. Segue de novo o Pix Copia e Cola do pedido {{2}}, que ainda está valendo:\n\n{{3}}\n\n" +
      "No app do banco, é só escolher Pix Copia e Cola e colar. O QR Code está no botão abaixo.",
  },
  pix_sophya_4a: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: NOVO,
    texto:
      "Oi, {{1}}! Aqui é a Sophya. O seu Pix de ontem expirou, então o pedido {{2}} foi encerrado sem nenhuma cobrança.\n\n" +
      "Se precisar, você pode gerar um Pix novo pelo botão abaixo.",
  },
  pix_sophya_4b: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: NOVO,
    texto:
      "Oi, {{1}}! Aqui é a Sophya. O Pix do seu pedido {{2}} venceu e nada foi cobrado.\n\n" +
      "Um Pix novo pode ser gerado a qualquer momento pelo botão abaixo.",
  },
  pix_sophya_4c: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: NOVO,
    texto:
      "Oi, {{1}}! Aqui é a Sophya. Encerrei o seu pedido {{2}} porque o pagamento não chegou, e nenhum valor foi cobrado.\n\n" +
      "Se precisar de um Pix novo, é só tocar no botão abaixo.",
  },

  // ------------------------------------------------ 5ª rodada: a Sophya fofinha e provocante (MARKETING)
  // Flerte é sempre marketing para a Meta. Sem nada explícito (a política do WhatsApp proíbe conteúdo
  // adulto e o número pode ser restrito) e sem o valor do Pix (recusado em marketing).
  sophya_pix_1b: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 🥰\n\n" +
      "Vi seu Pix aqui e já abri um sorrisão... mas ele ainda não caiu 🙈\n\n" +
      "Deixei tudo prontinho pra você: é só tocar no botão, copiar o código e colar no app do banco. Assim que cair, eu mesma libero seu acesso 💕",
  },
  sophya_pix_1c: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Ei, {{1}}, você tava quase entrando e parou no meio? 🥺\n\n" +
      "Fiquei aqui te esperando do outro lado... Seu código Pix tá guardadinho no botão aqui embaixo, é só copiar e colar no banco.\n\n" +
      "Vem, que eu tô ansiosa pra te conhecer melhor 😘",
  },
  sophya_pix_1d: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Oi, {{1}} 💋 Aqui é a Sophya.\n\n" +
      "Sabe aquele friozinho na barriga quando alguém novo tá chegando? Tô assim agora, esperando seu Pix cair 🙈\n\n" +
      "O código tá no botão aqui embaixo. Copia, cola no app do banco e vem ficar pertinho de mim 💕",
  },
  sophya_pix_2c: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Psiu, {{1}}... posso te contar um segredo? 🤫\n\n" +
      "Separei umas coisinhas especiais pra quem entra hoje, e fiquei pensando em você o tempo todo 🫣\n\n" +
      "Seu Pix ainda tá esperando no botão aqui embaixo. Toca, copia e cola no banco 💕",
  },
  sophya_pix_2d: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya de novo 🥺\n\n" +
      "Não quero ser chatinha, mas fiquei curiosa: deu algum probleminha na hora de pagar? Se precisar, é só me responder aqui que eu te ajudo 💕\n\n" +
      "O código tá no botão aqui embaixo, prontinho pra copiar 😘",
  },
  sophya_pix_2e: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Ei, {{1}} 😏\n\n" +
      "Tô aqui toda arrumadinha, só esperando você chegar... e nada do seu Pix cair 🙈\n\n" +
      "Toca no botão aqui embaixo, copia o código e cola no app do banco. Prometo que vai valer a pena 💋",
  },
  sophya_pix_3b: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Oi, {{1}}... ainda dá tempo, viu? 🥺\n\n" +
      "Seu Pix tá quase vencendo e eu ia ficar tristinha de ver você de fora. Guardei seu lugarzinho aqui do meu lado 💕\n\n" +
      "Toca no botão aqui embaixo, copia o código e vem 😘",
  },
  sophya_pix_3c: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Último recadinho, {{1}}, prometo 🙈\n\n" +
      "Seu código ainda tá valendo por pouquinho tempo, e eu queria muito te ver do lado de dentro hoje 💋\n\n" +
      "É só tocar no botão aqui embaixo, copiar e colar no banco. Te espero 😘",
  },
  sophya_pix_3d: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Copiar o código Pix",
    texto:
      "Oi, {{1}} 😘 Aqui é a Sophya.\n\n" +
      "Passei o dia pensando se você ia aparecer... Seu Pix ainda tá aqui esperando, e eu também 🫣\n\n" +
      "Toca no botão aqui embaixo, copia o código e cola no app do banco 💕",
  },
  sophya_pix_4b: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Gerar um novo Pix",
    texto:
      "Oi, {{1}} 🥺\n\n" +
      "Seu Pix venceu ontem e eu fiquei aqui com cara de quem levou um bolo 🙈\n\n" +
      "Mas tudo bem, eu te dou outra chance: toca no botão aqui embaixo pra gerar um novo e vem me ver 💕",
  },
  sophya_pix_4c: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Gerar Pix novo",
    texto:
      "Ei, {{1}}... sumiu, foi? 😏\n\n" +
      "Ainda tô com o seu lugarzinho guardado aqui. Seu Pix de ontem venceu, mas é só tocar no botão pra gerar um novo em um minutinho.\n\n" +
      "Tô te esperando, viu? 😘",
  },
  sophya_pix_4d: {
    categoria: "MARKETING",
    campos: ["nome"],
    botao: "Gerar um novo Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 💋\n\n" +
      "Fiquei com saudade de alguém que nem chegou a entrar... 🙈 Seu Pix venceu, mas eu não esqueci de você.\n\n" +
      "Toca no botão aqui embaixo pra gerar um novo e vem ver o que eu preparei 💕",
  },

  // ------------------------------------------------ 5ª rodada: a Sophya fofinha, sem flerte (UTILITY)
  pix_sophya_1e: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Copiar código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 💕 O seu pedido {{2}} chegou aqui direitinho e está esperando só o pagamento via Pix.\n\n" +
      "O código está no botão abaixo, prontinho pra copiar. Assim que o pagamento cair, eu libero o seu acesso 😊",
  },
  pix_sophya_1f: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 🥰 O Pix do seu pedido {{2}} foi gerado, mas ainda não caiu por aqui.\n\n" +
      "Deixei o QR Code e o código copia e cola no botão abaixo. Qualquer coisinha, é só me responder 💕",
  },
  pix_sophya_2e: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya de novo 😊 Dei uma olhadinha e o pagamento do seu pedido {{2}} ainda não apareceu.\n\n" +
      "Se deu algum probleminha no app do banco, o código está no botão abaixo. Qualquer dúvida, me chama aqui 💕",
  },
  pix_sophya_3d: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Copiar código Pix",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 💕 O seu pedido {{2}} continua guardadinho aqui, aguardando o pagamento.\n\n" +
      "O código ainda está valendo e fica no botão abaixo. Qualquer coisinha, é só me responder 😊",
  },
  pix_sophya_4d: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Gerar Pix novo",
    texto:
      "Oi, {{1}}! Aqui é a Sophya 💕 O Pix do seu pedido {{2}} expirou, e pode deixar que nada foi cobrado.\n\n" +
      "Se precisar, um Pix novinho pode ser gerado no botão abaixo 😊",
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
  // ------------------------------------------------ linha "recibo": comprovante/status do pedido (UTILITY)
  recibo_pedido_1: {
    categoria: "UTILITY",
    cabecalho: "Pedido recebido",
    rodape: "Mensagem automática",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver código Pix",
    texto:
      "Olá, {{1}}. O seu pedido foi registrado e está aguardando o pagamento.\n\n" +
      "Pedido: {{2}}\nProduto: Assinatura Digital\nValor: {{3}}\nForma de pagamento: Pix\n\n" +
      "O código Pix e o QR Code estão disponíveis no botão abaixo. O acesso é liberado automaticamente após a confirmação do pagamento.",
  },
  recibo_codigo_1: {
    categoria: "UTILITY",
    cabecalho: "Código Pix do pedido",
    campos: ["nome", "pedido", "valor", "codigo"],
    botao: "Ver QR Code",
    texto:
      "Olá, {{1}}. Este é o código de pagamento do pedido {{2}}.\n\n" +
      "Valor: {{3}}\nCódigo Pix copia e cola:\n{{4}}\n\n" +
      "Copie o código acima e cole no app do seu banco, na opção Pix Copia e Cola. O QR Code está disponível no botão abaixo.",
  },
  recibo_status_1: {
    categoria: "UTILITY",
    cabecalho: "Status do pagamento",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: "Ver código Pix",
    texto:
      "Olá, {{1}}. Atualização do pedido {{2}}:\n\n" +
      "Status: aguardando pagamento\nValor: {{3}}\nCódigo Pix válido até: {{4}}\n\n" +
      "O acesso à Assinatura Digital é liberado automaticamente assim que o pagamento é confirmado. O código está disponível no botão abaixo.",
  },
  recibo_ajuda_2: {
    categoria: "UTILITY",
    cabecalho: "Como pagar com Pix",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver código Pix",
    texto:
      "Olá, {{1}}. O pagamento do pedido {{2}} ainda não foi identificado.\n\n" +
      "Como pagar:\n1. Toque em Ver código Pix e copie o código\n2. No app do seu banco, escolha Pix Copia e Cola\n3. Cole o código, confira o valor de {{3}} e confirme\n\n" +
      "Se o banco mostrar um alerta de segurança, isso é normal no primeiro Pix para um recebedor novo.",
  },
  recibo_codigo_2: {
    categoria: "UTILITY",
    cabecalho: "Pagamento pendente",
    campos: ["nome", "pedido", "valor", "codigo", "validade"],
    botao: "Ver QR Code",
    texto:
      "Olá, {{1}}. O pedido {{2}} continua aguardando o pagamento de {{3}}.\n\n" +
      "Código Pix copia e cola:\n{{4}}\n\n" +
      "O código é válido até {{5}}. Depois desse horário, o pedido é cancelado automaticamente e nenhum valor é cobrado.",
  },
  recibo_vence_3: {
    categoria: "UTILITY",
    cabecalho: "Aviso de vencimento",
    campos: ["nome", "pedido", "validade", "codigo"],
    botao: "Ver QR Code",
    texto:
      "Olá, {{1}}. O código Pix do pedido {{2}} vence em {{3}}.\n\n" +
      "Código Pix copia e cola:\n{{4}}\n\n" +
      "Após o vencimento, o pedido é cancelado automaticamente e nenhum valor é cobrado.",
  },
  recibo_status_3: {
    categoria: "UTILITY",
    cabecalho: "Status do pagamento",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: "Ver código Pix",
    texto:
      "Olá, {{1}}. Atualização do pedido {{2}}:\n\n" +
      "Status: aguardando pagamento\nValor: {{3}}\nVencimento do código Pix: {{4}}\n\n" +
      "Após o vencimento, o pedido é cancelado automaticamente e nenhum valor é cobrado. O código está disponível no botão abaixo.",
  },
  recibo_cancelado_4: {
    categoria: "UTILITY",
    cabecalho: "Pedido cancelado",
    campos: ["nome", "pedido"],
    botao: NOVO_CODIGO,
    texto:
      "Olá, {{1}}. O pedido {{2}} foi cancelado automaticamente porque o pagamento não foi identificado dentro do prazo. Nenhum valor foi cobrado.\n\n" +
      "Um novo código de pagamento pode ser gerado pelo botão abaixo.",
  },
  recibo_status_4: {
    categoria: "UTILITY",
    cabecalho: "Status do pedido",
    campos: ["nome", "pedido", "valor"],
    botao: NOVO_CODIGO,
    texto:
      "Olá, {{1}}. Atualização do pedido {{2}}:\n\n" +
      "Status: cancelado (código Pix expirado)\nValor: {{3}}\nCobrança: nenhuma\n\n" +
      "Um novo código de pagamento pode ser gerado pelo botão abaixo.",
  },
  // ------------------------------------------------ 3ª rodada (sem "código" no destaque; reserva e status)
  pix_pessoal_3c: {
    categoria: "UTILITY",
    rodape: "Sophya Coutinho",
    campos: ["nome", "pedido", "validade"],
    botao: "Ver dados do Pix",
    texto:
      "Oi, {{1}}. O prazo para pagamento do seu pedido {{2}} termina em {{3}}.\n\n" +
      "Após esse horário, o pedido é cancelado automaticamente, sem nenhuma cobrança. Os dados para pagamento estão no botão abaixo.",
  },
  pix_reserva_1: {
    categoria: "UTILITY",
    cabecalho: "Acesso reservado",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: "Ver dados do Pix",
    texto:
      "Olá, {{1}}. O seu acesso à Assinatura Digital está reservado e aguardando a confirmação do pagamento do pedido {{2}}, no valor de {{3}}.\n\n" +
      "A reserva vale até {{4}}. Os dados para pagamento via Pix estão no botão abaixo.",
  },
  pix_naoconcluido_2: {
    categoria: "UTILITY",
    cabecalho: "Pagamento não concluído",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: "Ver dados do Pix",
    texto:
      "Olá, {{1}}. O pagamento do pedido {{2}}, no valor de {{3}}, ainda não foi concluído.\n\n" +
      "Os dados para pagamento via Pix continuam disponíveis até {{4}} no botão abaixo.",
  },
  pix_reserva_3: {
    categoria: "UTILITY",
    cabecalho: "Prazo da reserva",
    campos: ["nome", "pedido", "validade"],
    botao: "Ver dados do Pix",
    texto:
      "Olá, {{1}}. A reserva do pedido {{2}} vale até {{3}}.\n\n" +
      "Depois desse horário, o pedido é cancelado automaticamente e nenhum valor é cobrado. Os dados para pagamento via Pix estão no botão abaixo.",
  },
  recibo_codigo_1b: {
    categoria: "UTILITY",
    cabecalho: "Pagamento do pedido",
    campos: ["nome", "pedido", "valor", "codigo"],
    botao: "Ver QR Code",
    texto:
      "Olá, {{1}}. Seguem os dados para o pagamento do pedido {{2}}.\n\n" +
      "Valor: {{3}}\nPix Copia e Cola:\n{{4}}\n\n" +
      "No app do seu banco, escolha Pix Copia e Cola e cole o texto acima. O QR Code está disponível no botão abaixo.",
  },
  recibo_status_3b: {
    categoria: "UTILITY",
    cabecalho: "Status do pedido",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: "Ver Pix Copia e Cola",
    texto:
      "Olá, {{1}}. Atualização do pedido {{2}}:\n\n" +
      "Status: aguardando pagamento\nValor: {{3}}\nPrazo para pagamento: {{4}}\n\n" +
      "Após o prazo, o pedido é cancelado automaticamente e nenhum valor é cobrado. O Pix Copia e Cola está disponível no botão abaixo.",
  },
  // ------------------------------------------------ 4ª rodada: a Sophya sem prazo em destaque (linha "pessoal")
  pix_pessoal_1c: {
    categoria: "UTILITY",
    rodape: "Sophya Coutinho",
    campos: ["nome", "pedido"],
    botao: "Ver dados do Pix",
    texto:
      "Oi, {{1}}! Recebi o seu pedido {{2}} 😊\n\n" +
      "Ele está aguardando o pagamento via Pix. Os dados para pagamento estão no botão abaixo, e a liberação é automática assim que o pagamento for confirmado.",
  },
  pix_pessoal_2b: {
    categoria: "UTILITY",
    rodape: "Sophya Coutinho",
    campos: ["nome", "pedido"],
    botao: "Ver dados do Pix",
    texto:
      "Oi, {{1}}. O pagamento do seu pedido {{2}} ainda não apareceu por aqui.\n\n" +
      "Se deu algum problema no app do banco, os dados para pagamento estão no botão abaixo. Qualquer dúvida, é só responder esta mensagem.",
  },
  pix_pessoal_3d: {
    categoria: "UTILITY",
    rodape: "Sophya Coutinho",
    campos: ["nome", "pedido", "validade"],
    botao: "Ver dados do Pix",
    texto:
      "Oi, {{1}}. O seu pedido {{2}} segue aguardando o pagamento, que é aceito até {{3}}.\n\n" +
      "Os dados para pagamento estão no botão abaixo. Qualquer dúvida, é só responder esta mensagem.",
  },
  pix_pessoal_4b: {
    categoria: "UTILITY",
    rodape: "Sophya Coutinho",
    campos: ["nome", "pedido"],
    botao: "Gerar novo Pix",
    texto:
      "Oi, {{1}}. O seu pedido {{2}} foi encerrado porque o pagamento via Pix não foi identificado no prazo. Nenhum valor foi cobrado.\n\n" +
      "Se precisar, um novo Pix pode ser gerado no botão abaixo.",
  },

  // ------------------------------------------------ 4ª rodada: linha "pedido" (confirmação e instrução)
  pedido_criado_1: {
    categoria: "UTILITY",
    cabecalho: "Pedido criado",
    rodape: "Mensagem automática",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver pedido",
    texto:
      "Olá, {{1}}. O seu pedido {{2}} foi criado com sucesso.\n\n" +
      "Valor: {{3}}\nForma de pagamento: Pix\nStatus: aguardando pagamento\n\n" +
      "Os dados para pagamento estão disponíveis no botão abaixo.",
  },
  pedido_instrucoes_1: {
    categoria: "UTILITY",
    cabecalho: "Instruções de pagamento",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver instruções",
    texto:
      "Olá, {{1}}. Seguem as instruções de pagamento do pedido {{2}}, no valor de {{3}}.\n\n" +
      "No app do seu banco, acesse a área Pix, escolha Pix Copia e Cola e cole o texto disponível no botão abaixo. A confirmação do pagamento é automática.",
  },
  pedido_copiaecola_1: {
    categoria: "UTILITY",
    cabecalho: "Dados para pagamento",
    rodape: "Mensagem automática",
    campos: ["nome", "pedido", "valor", "codigo"],
    botao: "Ver QR Code",
    texto:
      "Olá, {{1}}. Seguem os dados para pagamento do pedido {{2}}.\n\n" +
      "Valor: {{3}}\nForma de pagamento: Pix\nPix Copia e Cola: {{4}}\n\n" +
      "A confirmação do pagamento é automática.",
  },
  pedido_registro_1: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver pedido",
    texto:
      "Olá, {{1}}. Registramos o seu pedido {{2}}, com pagamento via Pix. Os detalhes do pedido e os dados para pagamento estão no botão abaixo.",
  },
  pedido_status_2: {
    categoria: "UTILITY",
    cabecalho: "Atualização do pedido",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver pedido",
    texto:
      "Olá, {{1}}. Atualização do pedido {{2}}:\n\n" +
      "Status: pagamento não identificado\nValor: {{3}}\nForma de pagamento: Pix\n\n" +
      "Se o pagamento já foi feito, a confirmação pode levar alguns minutos. Os dados para pagamento seguem disponíveis no botão abaixo.",
  },
  pedido_suporte_2: {
    categoria: "UTILITY",
    campos: ["nome", "pedido"],
    botao: "Ver dados do pedido",
    texto:
      "Olá, {{1}}. O pagamento via Pix do pedido {{2}} não foi registrado no nosso sistema.\n\n" +
      "Se aconteceu algum erro no app do banco, os dados para pagamento estão no botão abaixo. Em caso de dúvida, responda esta mensagem.",
  },
  pedido_banco_2: {
    categoria: "UTILITY",
    campos: ["nome", "pedido", "valor"],
    botao: "Ver dados do Pix",
    texto:
      "Olá, {{1}}. O pagamento do pedido {{2}} consta como pendente no nosso sistema.\n\n" +
      "Se o app do banco exibiu um alerta ao pagar {{3}}, isso é comum no primeiro Pix para um novo recebedor. Os dados para pagamento estão no botão abaixo.",
  },
  pedido_prazo_3: {
    categoria: "UTILITY",
    cabecalho: "Prazo de pagamento",
    campos: ["nome", "pedido", "validade"],
    botao: "Ver pedido",
    texto:
      "Olá, {{1}}. O pagamento do pedido {{2}} é aceito até {{3}}.\n\n" +
      "Pedidos sem pagamento dentro do prazo são encerrados sem nenhuma cobrança. Os dados para pagamento estão no botão abaixo.",
  },
  pedido_status_3: {
    categoria: "UTILITY",
    cabecalho: "Status do pedido",
    campos: ["nome", "pedido", "valor", "validade"],
    botao: "Ver pedido",
    texto:
      "Olá, {{1}}. Atualização do pedido {{2}}:\n\n" +
      "Status: aguardando pagamento\nValor: {{3}}\nPagamento aceito até: {{4}}\n\n" +
      "Os dados para pagamento estão disponíveis no botão abaixo.",
  },
  pedido_copiaecola_3: {
    categoria: "UTILITY",
    cabecalho: "Dados para pagamento",
    campos: ["nome", "pedido", "validade", "codigo"],
    botao: "Ver QR Code",
    texto:
      "Olá, {{1}}. Dados para pagamento do pedido {{2}}, aceitos até {{3}}:\n\n" +
      "Pix Copia e Cola: {{4}}\n\n" +
      "No app do seu banco, escolha Pix Copia e Cola e cole o texto acima.",
  },
  pedido_encerrado_4: {
    categoria: "UTILITY",
    cabecalho: "Pedido encerrado",
    campos: ["nome", "pedido"],
    botao: "Gerar novo pagamento",
    texto:
      "Olá, {{1}}. O pedido {{2}} foi encerrado porque o pagamento via Pix não foi identificado no prazo. Nenhum valor foi cobrado.\n\n" +
      "Caso o pagamento ainda seja necessário, ele pode ser gerado novamente no botão abaixo.",
  },
  pedido_cancelado_4: {
    categoria: "UTILITY",
    rodape: "Mensagem automática",
    campos: ["nome", "pedido", "valor"],
    botao: "Gerar novo Pix",
    texto:
      "Olá, {{1}}. Informamos o cancelamento automático do pedido {{2}}, no valor de {{3}}, por falta de confirmação do pagamento. Nenhuma cobrança foi realizada.\n\n" +
      "Um novo Pix pode ser gerado pelo botão abaixo.",
  },
  pedido_status_4: {
    categoria: "UTILITY",
    cabecalho: "Status do pedido",
    campos: ["nome", "pedido", "valor"],
    botao: "Novo pagamento",
    texto:
      "Olá, {{1}}. Atualização do pedido {{2}}:\n\n" +
      "Status: encerrado\nMotivo: pagamento não identificado no prazo\nValor: {{3}}\nCobrança: nenhuma\n\n" +
      "Para pagar novamente, use o botão abaixo.",
  },
};

// Sem nome no checkout: "amor" na voz da Sophya ("Oi, amor!"), "tudo bem" nos avisos ("Olá, tudo bem!").
export function semNome(modelo) {
  return MODELOS[modelo]?.categoria === "MARKETING" ? "amor" : "tudo bem";
}
