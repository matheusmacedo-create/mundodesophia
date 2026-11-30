/* =====================================================================
   OFERTAS DA PÁGINA — CONTEÚDO INICIAL.
   Depois que alguém salva no painel (meuexclusivo.mundodesophya.com/admin),
   a página passa a usar o que foi salvo lá, e mudar este arquivo não muda
   mais a página: ele fica como modelo (ofertas.js?padrao=1). Veja PUBLICAR.md.

   Preços, planos, textos e links. O layout (index.html) se ajusta sozinho.

   • Textos podem ser uma frase só (vale para todos os idiomas)
     ou { pt: "...", en: "...", es: "..." }.
   • Preços em reais, com ponto: 29.90. Dólar e euro ficam em "precos"
     e "links" de cada plano (veja MOEDAS, mais abaixo).
   • Economia, preço por dia/mês e "pelo preço de X meses" são
     calculados automaticamente a partir do primeiro plano com "dias".

   FOTOS — salve em public/exclusivo/img/ com os nomes usados abaixo.
   Enquanto um arquivo não existir, a página mostra um degradê no lugar.
   Prévias bloqueadas aparecem desfocadas, mas o arquivo original fica
   público (o desfoque é só visual) e este repositório é público no
   GitHub: use apenas prévias sem nudez.
   A capa (duas fotos de lingerie da capa antiga, sem os painéis com o
   adesivo 18), o avatar e as previa-*.jpg vieram da página antiga
   (pagina-sophia, no Railway). As prévias já estavam desfocadas lá.
   ===================================================================== */

window.OFERTAS = {
  marca: "Mundo de Sophya",

  perfil: {
    nome: "Sophia Coutinho", // mesmo nome da bio, para quem chega de lá reconhecer na hora
    usuario: "", // ex.: "@seuperfil" (vazio esconde a linha)
    bio: {
      pt: "Oi, amor 💋 Aqui eu mostro o que não posto em nenhum outro lugar: fotos e vídeos inéditos toda semana e um chat só nosso.",
      en: "Hi, love 💋 I'm Sophia, a Brazilian girl, and this is where I share what I don't post anywhere else: new photos and videos every week and a chat just for us.",
      es: "Hola, amor 💋 Soy Sophia, una chica brasileña, y aquí muestro lo que no publico en ningún otro lugar: fotos y videos inéditos cada semana y un chat solo nuestro."
    },
    avatar: "img/avatar.jpg", // quadrada
    capa: "img/capa.jpg",     // horizontal
    // Quantidade de fotos e vídeos do conteúdo pago. Com 0, a página mostra
    // "Fotos inéditas" / "Vídeos exclusivos" sem número. Coloque os números reais
    // para aparecerem no perfil, nas abas e no "+N te esperando".
    // 7 fotos e 22 vídeos: os mesmos números da página antiga (pagina-sophia, no Railway).
    fotos: 7,
    videos: 22,
    frequencia: { pt: "Novidades toda semana", en: "New posts every week", es: "Novedades cada semana" }
  },

  // Recadinho pessoal logo abaixo do perfil, com assinatura escrita à mão.
  // Escreva do jeito que ela fala. Deixe null para esconder.
  recado: {
    texto: {
      pt: "Criei esse cantinho pra ficar mais pertinho de quem gosta de mim de verdade. Aqui eu sou eu mesma, sem filtro e sem censura. Toda semana tem coisa nova, e eu respondo cada mensagem no chat 💕",
      en: "I'm Brazilian, and I made this little corner to be closer to the people who really like me. Here I'm just me, no filters and no censorship. There's something new every week, and I answer every message in the chat 💕",
      es: "Soy brasileña y creé este rinconcito para estar más cerquita de quien me quiere de verdad. Aquí soy yo misma, sin filtros ni censura. Cada semana hay algo nuevo, y respondo cada mensaje en el chat 💕"
    },
    assinatura: { pt: "com carinho, Sophia", en: "with love, Sophia", es: "con cariño, Sophia" }
  },

  // MOEDAS. Quem vê a página em português paga em reais ("preco" e "link").
  // Em inglês ou espanhol a página mostra dólar, e quem está na Europa vê euro: o valor vem de
  // "precos" e o checkout de "links" de cada plano. A moeda só aparece quando TODOS os planos
  // têm preço E link nela; enquanto faltar um link, a página continua em reais.
  // Para ver como fica antes de ter os links: abra a página com ?moeda=usd ou ?moeda=eur.
  // Os valores em dólar e euro abaixo são PROVISÓRIOS: confirme antes de pôr os links.

  // Cada plano tem o seu "link" de checkout na Unico Pag (produto "Assinatura Digital").
  // Este endereço só vale para um plano novo que ainda não tenha link: {plano} vira o id dele.
  checkout: "https://t.me/mundodesophya_bot?start={plano}",

  // Antifraude (Fingerprint Pro): roda só quando a pessoa clica em assinar.
  // Cada clique gera uma identificação (requestId) que fica no dataLayer como "antifraude".
  // Para mandar o requestId junto para o checkout, use {fp} no link, ex.: "...?start={plano}_{fp}"
  // (só faça isso se o bot/checkout souber ler esse formato). Vazio desliga.
  antifraude: {
    fingerprintPro: "oEkCus7wfE0NxqVpf26Y", // chave pública (pode ficar no site)
    regiao: "us"                             // "us", "eu" ou "ap": a região do app no painel da Fingerprint
  },

  // RASTREAMENTO. Os mesmos números ficam também na bio (public/bio/index.html).
  // Aqui as tags só começam a medir depois que a pessoa confirma ter 18 anos ou mais.
  // Vazio = desligado. A lista de eventos está em PUBLICAR.md.
  pixelMeta: "1848243426381805", // Meta (Facebook/Instagram): pixel "Mundo de Sophya"
  analytics: "",                 // Google Analytics 4: ID da métrica, começa com G-

  // O que TODO plano inclui.
  inclui: [
    { pt: "Todo o feed liberado: fotos e vídeos inéditos", en: "The whole feed unlocked: never-seen photos and videos", es: "Todo el feed desbloqueado: fotos y videos inéditos" },
    { pt: "Conteúdo novo toda semana", en: "New content every week", es: "Contenido nuevo cada semana" },
    { pt: "Chat direto comigo", en: "Direct chat with me", es: "Chat directo conmigo" }
  ],

  // Planos, do menor para o maior. "destaque: true" deixa o plano pré-selecionado e com selo.
  // dias: null = vitalício (pagamento único, acesso para sempre).
  planos: [
    {
      id: "mensal",
      nome: { pt: "Mensal", en: "Monthly", es: "Mensual" },
      dias: 30,
      preco: 19.90,
      link: "https://pay.unicopag.com.br/9vojh2ujyf",
      precos: { USD: 9.99, EUR: 9.99 },
      links: { USD: "", EUR: "" }
    },
    {
      id: "trimestral",
      nome: { pt: "Trimestral", en: "3 months", es: "Trimestral" },
      dias: 90,
      preco: 39.90,
      link: "https://pay.unicopag.com.br/fwfaray9lc",
      precos: { USD: 19.99, EUR: 19.99 },
      links: { USD: "", EUR: "" },
      destaque: true,
      selo: { pt: "Mais escolhido", en: "Most popular", es: "El más elegido" },
      bonus: [
        { pt: "Bônus: pack de boas-vindas com fotos inéditas", en: "Bonus: welcome pack with unseen photos", es: "Bono: pack de bienvenida con fotos inéditas" }
      ]
    },
    {
      id: "vitalicio",
      nome: { pt: "Vitalício", en: "Lifetime", es: "Vitalicio" },
      dias: null,
      preco: 79.90,
      link: "https://pay.unicopag.com.br/m4w6jm378v",
      precos: { USD: 39.99, EUR: 39.99 },
      links: { USD: "", EUR: "" },
      bonus: [
        { pt: "Pack de boas-vindas incluso", en: "Welcome pack included", es: "Pack de bienvenida incluido" },
        { pt: "Prioridade nas respostas do chat", en: "Priority replies in the chat", es: "Prioridad en las respuestas del chat" },
        { pt: "10% off em conteúdos personalizados", en: "10% off custom content", es: "10% de descuento en contenido personalizado" }
      ]
    }
  ],

  // Promoção com data para acabar (mostra contagem regressiva real e some sozinha
  // quando a data passa). Deixe null para não mostrar. Exemplo:
  // promocao: {
  //   texto: { pt: "Natal: bônus em dobro em todos os planos", en: "Christmas: double bonus on every plan", es: "Navidad: bono doble en todos los planes" },
  //   ate: "2026-12-25T23:59:00-03:00"
  // },
  promocao: null,

  // STORIES: tocar na foto de perfil abre os stories, para qualquer pessoa (assinante ou não).
  // Use para promoções e novidades. Cada story pode ser:
  //   { img: "img/story-1.jpg" }                          foto (vertical, 9:16)
  //   { video: "img/story-2.mp4", img: "img/capa.jpg" }   vídeo (img = imagem enquanto carrega)
  //   { texto: { pt: "...", en: "...", es: "..." } }      texto sobre fundo rosa (ou sobre "fundo": "img/...")
  // Opcional em todos: botao (texto do botão) e link ("#planos" leva aos planos; ou um endereço),
  // segundos (quanto tempo fica na tela; padrão 5). Deixe [] para tirar o anel da foto.
  stories: [
    {
      texto: {
        pt: "Oi, amor 💋 Esse é o meu cantinho. Aqui eu posto o que não posto em nenhum outro lugar.",
        en: "Hi, love 💋 This is my little corner. Here I post what I don't post anywhere else.",
        es: "Hola, amor 💋 Este es mi rinconcito. Aquí subo lo que no subo en ningún otro lugar."
      }
    },
    {
      texto: {
        pt: "Toda semana tem foto e vídeo novo lá dentro 🔥",
        en: "There are new photos and videos inside every week 🔥",
        es: "Cada semana hay fotos y videos nuevos adentro 🔥"
      },
      botao: { pt: "Quero ver tudo", en: "I want to see it all", es: "Quiero verlo todo" },
      link: "#planos"
    }
  ],

  // ABA MENSAGENS: conversa de exemplo que aparece aos poucos, como se um fã escrevesse e a
  // Sophia respondesse. de: "fa" (balão da direita) ou "ela" (Sophia, com "digitando..." antes).
  // Deixe [] para esconder a aba.
  chat: [
    { de: "fa",  texto: { pt: "Oi Sophia! Vi suas fotos novas, você é linda demais 😍", en: "Hi Sophia! I saw your new photos, you're gorgeous 😍", es: "¡Hola Sophia! Vi tus fotos nuevas, eres preciosa 😍" } },
    { de: "ela", texto: { pt: "Aiii, obrigada, amor 🥰 Postei um vídeo novo hoje, já viu?", en: "Aww, thank you, love 🥰 I posted a new video today, have you seen it?", es: "Aiii, gracias, amor 🥰 Subí un video nuevo hoy, ¿ya lo viste?" } },
    { de: "fa",  texto: { pt: "Ainda não! Faz um personalizado pra mim?", en: "Not yet! Would you make a custom one for me?", es: "¡Todavía no! ¿Me haces uno personalizado?" } },
    { de: "ela", texto: { pt: "Claro que faço 😘 Me conta sua ideia que eu gravo só pra você", en: "Of course 😘 Tell me your idea and I'll film it just for you", es: "Claro que sí 😘 Cuéntame tu idea y lo grabo solo para ti" } }
  ],

  // Prévias do feed (aparecem em grade de 3 colunas).
  // gratis: true = aparece nítida e abre ao tocar; as outras ficam bloqueadas.
  // desfoque: "leve" = bloqueada, mas dá para ver a silhueta (só o cadeado por cima).
  // Sem "desfoque", a bloqueada fica bem desfocada, com "Assine para ver" e o botão Desbloquear.
  // Atenção: no "leve" a foto aparece bem mais; use só imagem que pode ser vista assim.
  // Para vídeo grátis, acrescente video: "img/arquivo.mp4".
  // Em vídeos, duracao: "04:12" mostra a duração no canto da prévia.
  // pre: true = o desfoque já está no próprio arquivo (o painel marca assim o que ele desfoca
  // no envio). Com desfoque "leve", a prévia aparece como veio, só com o cadeado por cima.
  // As 12 abaixo vieram da página antiga, que já as desfocava no servidor.
  previa: [
    { tipo: "video", img: "img/previa-1.jpg",    desfoque: "leve", pre: true },
    { tipo: "foto",  img: "img/previa-2.jpg",    desfoque: "leve", pre: true },
    { tipo: "video", img: "img/previa-3.jpg",    desfoque: "leve", pre: true },
    { tipo: "foto",  img: "img/previa-4.jpg",    desfoque: "leve", pre: true },
    { tipo: "video", img: "img/previa-5.jpg",    desfoque: "leve", pre: true },
    { tipo: "video", img: "img/previa-6.jpg",    desfoque: "leve", pre: true },
    { tipo: "video", img: "img/previa-7.jpg",    desfoque: "leve", pre: true },
    { tipo: "foto",  img: "img/previa-8.jpg",    desfoque: "leve", pre: true },
    { tipo: "video", img: "img/previa-9.jpg",    desfoque: "leve", pre: true },
    { tipo: "video", img: "img/previa-10.jpg",   desfoque: "leve", pre: true },
    { tipo: "foto",  img: "img/previa-11.jpg",   desfoque: "leve", pre: true },
    { tipo: "video", img: "img/previa-12.jpg",   desfoque: "leve", pre: true }
  ],

  // Ofertas extras abaixo do feed. Deixe [] para esconder.
  extras: [
    {
      titulo: { pt: "Quer algo só seu?", en: "Want something just for you?", es: "¿Quieres algo solo para ti?" },
      texto: {
        pt: "Fotos e vídeos personalizados, do jeitinho que você pedir. Me conta sua ideia no chat.",
        en: "Custom photos and videos, exactly the way you ask. Tell me your idea in the chat.",
        es: "Fotos y videos personalizados, como tú los pidas. Cuéntame tu idea en el chat."
      },
      botao: { pt: "Pedir meu personalizado", en: "Request a custom", es: "Pedir mi personalizado" },
      link: "https://t.me/mundodesophya_bot?start=personalizado"
    }
  ],

  perguntas: [
    {
      p: { pt: "Como eu recebo o acesso?", en: "How do I get access?", es: "¿Cómo recibo el acceso?" },
      r: {
        pt: "Escolha o plano e pague com PIX ou cartão. Assim que o pagamento é confirmado, o acesso chega no WhatsApp que você informar na compra.",
        en: "Pick a plan and pay by card (or PIX, in Brazil). As soon as the payment is confirmed, your access arrives on the WhatsApp number you enter at checkout.",
        es: "Elige el plan y paga con tarjeta (o PIX, en Brasil). En cuanto se confirma el pago, el acceso llega al WhatsApp que informes en la compra."
      }
    },
    {
      p: { pt: "Vai ter cobrança automática?", en: "Will I be charged automatically?", es: "¿Habrá cobros automáticos?" },
      r: {
        pt: "Não. É um pagamento único, no PIX ou no cartão: nada é cobrado de novo sem você querer. Quando o seu período acabar, é só renovar se quiser continuar.",
        en: "No. It's a one-time payment: nothing is charged again unless you want it. When your period ends, just renew if you'd like to stay.",
        es: "No. Es un pago único: no se cobra nada de nuevo sin que tú quieras. Cuando termine tu período, renuevas solo si quieres seguir."
      }
    },
    {
      p: { pt: "Por que o banco pediu uma confirmação?", en: "Why did my bank ask me to confirm?", es: "¿Por qué el banco pidió una confirmación?" },
      r: {
        pt: "No cartão, o seu banco pode pedir uma confirmação rápida no app ou por SMS. É o 3D Secure, que protege a sua compra contra fraude.",
        en: "With a card, your bank may ask for a quick confirmation in its app or by SMS. That's 3D Secure, which protects your purchase against fraud.",
        es: "Con tarjeta, tu banco puede pedir una confirmación rápida en la app o por SMS. Es el 3D Secure, que protege tu compra contra el fraude."
      }
    },
    {
      p: { pt: "Qual plano vale mais a pena?", en: "Which plan is the best deal?", es: "¿Qué plan conviene más?" },
      r: {
        pt: "O Trimestral é o mais escolhido: sai bem mais barato por mês e ainda vem com bônus. Se você não quer se preocupar com renovação, o Vitalício é pagamento único e acesso para sempre.",
        en: "3 months is the most popular: it costs much less per month and comes with a bonus. If you don't want to think about renewing, Lifetime is a one-time payment with access forever.",
        es: "El Trimestral es el más elegido: sale mucho más barato por mes y además trae un bono. Si no quieres preocuparte por renovar, el Vitalicio es pago único y acceso para siempre."
      }
    },
    {
      p: { pt: "É discreto?", en: "Is it discreet?", es: "¿Es discreto?" },
      r: {
        pt: "Sim. Nos e-mails da compra ela aparece só como “Assinatura Digital”, e seus dados são usados só para liberar o seu acesso.",
        en: "Yes. In the purchase emails it only shows as “Assinatura Digital”, and your details are only used to unlock your access.",
        es: "Sí. En los e-mails de la compra solo aparece como “Assinatura Digital”, y tus datos solo se usan para liberar tu acceso."
      }
    },
    {
      p: { pt: "Posso pedir conteúdo personalizado?", en: "Can I request custom content?", es: "¿Puedo pedir contenido personalizado?" },
      r: {
        pt: "Pode! Me chama no chat e conta sua ideia. Quem tem o Vitalício ganha 10% de desconto.",
        en: "Yes! Message me in the chat and tell me your idea. Lifetime members get 10% off.",
        es: "¡Sí! Escríbeme en el chat y cuéntame tu idea. Quien tiene el Vitalicio tiene 10% de descuento."
      }
    },
    {
      p: { pt: "E se der algum problema?", en: "What if something goes wrong?", es: "¿Y si hay algún problema?" },
      r: {
        pt: "Fala com o suporte no Telegram que a gente resolve rapidinho.",
        en: "Message support on Telegram and we'll sort it out quickly.",
        es: "Escribe al soporte en Telegram y lo resolvemos rapidito."
      }
    }
  ],

  links: {
    bio: "https://bio.mundodesophya.com/",
    sair: "https://www.google.com",
    // Links obrigatórios do rodapé (as páginas ficam no app da Meta, app.mundodesophya.com).
    // Vazio esconde o link.
    privacidade: "https://app.mundodesophya.com/privacidade",
    termos: "https://app.mundodesophya.com/termos",
    exclusao: "https://app.mundodesophya.com/exclusao-de-dados"
  }
};
