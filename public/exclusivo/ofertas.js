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
    // Nome, usuário, bio e recado iguais aos da página antiga (pagina-sophia, no Railway).
    nome: "Sophya",
    usuario: "@sophya · 🇧🇷", // vazio esconde a linha
    bio: {
      pt: "Brasileira, safada e sem filtro 😈 Aqui eu posto tudo que não posso mostrar no Instagram: vídeos caseiros, sozinha e acompanhada, sem cortes 🙈💦",
      en: "Brazilian, naughty and unfiltered 😈 Here I post everything I can't show on Instagram: homemade videos, alone and with company, uncut 🙈💦",
      es: "Brasileña, atrevida y sin filtro 😈 Aquí subo todo lo que no puedo mostrar en Instagram: videos caseros, sola y acompañada, sin cortes 🙈💦"
    },
    avatar: "img/avatar.jpg", // quadrada
    capa: "img/capa.jpg",     // horizontal
    // Quantidade de fotos e vídeos do conteúdo pago. Com 0, a página mostra
    // "Fotos inéditas" / "Vídeos exclusivos" sem número. Coloque os números reais
    // para aparecerem no perfil, nas abas e no "+N te esperando".
    // 23 fotos e 22 vídeos: os mesmos números da página antiga (pagina-sophia, no Railway).
    fotos: 23,
    videos: 22,
    frequencia: { pt: "Conteúdo novo toda semana", en: "New content every week", es: "Contenido nuevo cada semana" }
  },

  // Recadinho pessoal logo abaixo do perfil, com assinatura escrita à mão.
  // Escreva do jeito que ela fala. Deixe null para esconder.
  recado: {
    texto: {
      pt: "Eu gravo TUDO que eu faço sozinha em casa. E é bem mais safado do que você tá imaginando 🙈💦 Tô te esperando lá dentro, amor 😈",
      en: "I film EVERYTHING I do alone at home. And it's way naughtier than you're imagining 🙈💦 I'm waiting for you inside, babe 😈",
      es: "Grabo TODO lo que hago sola en casa. Y es mucho más atrevido de lo que te imaginas 🙈💦 Te espero adentro, amor 😈"
    },
    assinatura: "Sophya 💋"
  },

  // MOEDAS. Quem vê a página em português paga em reais ("preco" e "link").
  // Em inglês ou espanhol a página mostra dólar, e quem está na Europa vê euro: o valor vem de
  // "precos" e o checkout de "links" de cada plano. A moeda só aparece quando TODOS os planos
  // têm preço E link nela; enquanto faltar um link, a página continua em reais.
  // Dólar e euro são cobrados no Stripe (Payment Links, pagamento único; veja PUBLICAR.md).
  // O preço daqui tem de ser o mesmo do link: para mudar o preço, crie um link novo no Stripe.
  // No link, {idioma} abre o Stripe no idioma da página e {visitante} vai no client_reference_id.
  // Para conferir uma moeda: ?moeda=usd, ?moeda=eur ou ?moeda=brl no endereço.

  // Página de obrigado (/obrigado/), para onde o Stripe manda quem pagou em dólar ou euro.
  // "acesso" é o botão para pedir o acesso no Telegram ({plano} vira o id do plano): lá a pessoa
  // manda o e-mail que usou no pagamento, e o acesso é liberado depois de conferir no Stripe.
  obrigado: {
    acesso: "https://telegram.me/mundodesophya_bot?start=stripe_{plano}"
  },

  // Cada plano tem o seu "link" de checkout na Unico Pag (produto "Assinatura Digital").
  // Este endereço só vale para um plano novo que ainda não tenha link: {plano} vira o id dele.
  checkout: "https://t.me/mundodesophya_bot?start={plano}",

  // PIX DIRETO: o botão de assinar gera o PIX na própria página (QR Code e copia e cola), sem a
  // pessoa preencher nada, e o link de acesso aparece quando o pagamento é confirmado.
  // Precisa dos secrets do Worker (src/pix.js e PUBLICAR.md); sem eles, ou se o PIX falhar, a
  // página segue para o checkout da Unico Pag. false = sempre o checkout da Unico Pag.
  pixDireto: true,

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
    { pt: "Todos os vídeos e fotos, sem censura", en: "Every video and photo, uncensored", es: "Todos los videos y fotos, sin censura" },
    { pt: "Conteúdo novo toda semana", en: "New content every week", es: "Contenido nuevo cada semana" },
    { pt: "Chat privado comigo", en: "Private chat with me", es: "Chat privado conmigo" },
    { pt: "Acesso liberado na hora", en: "Instant access", es: "Acceso inmediato" },
    { pt: "Discreto: sem nome, sem e-mail, sem cadastro", en: "Discreet: no name, no email, no sign-up", es: "Discreto: sin nombre, sin e-mail, sin registro" }
  ],
  // O mesmo, para quem paga em dólar ou euro (no cartão, pelo Stripe, que pede e-mail). Vazio = a lista de cima.
  incluiFora: [
    { pt: "Todos os vídeos e fotos, sem censura", en: "Every video and photo, uncensored", es: "Todos los videos y fotos, sin censura" },
    { pt: "Conteúdo novo toda semana", en: "New content every week", es: "Contenido nuevo cada semana" },
    { pt: "Chat privado comigo", en: "Private chat with me", es: "Chat privado conmigo" },
    { pt: "Pagamento único no cartão, sem renovação", en: "One-time card payment, no renewal", es: "Pago único con tarjeta, sin renovación" },
    { pt: "Discreto: sem cadastro, pagamento seguro pelo Stripe", en: "Discreet: no sign-up, secure checkout by Stripe", es: "Discreto: sin registro, pago seguro con Stripe" }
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
      links: {
        USD: "https://buy.stripe.com/dRm6oJgh5cfYc0sgFke3e06?locale={idioma}&client_reference_id={visitante}",
        EUR: "https://buy.stripe.com/3cI8wR9SHbbU5C49cSe3e07?locale={idioma}&client_reference_id={visitante}"
      }
    },
    {
      id: "trimestral",
      nome: { pt: "Trimestral", en: "3 months", es: "Trimestral" },
      dias: 90,
      preco: 39.90,
      link: "https://pay.unicopag.com.br/fwfaray9lc",
      precos: { USD: 19.99, EUR: 19.99 },
      links: {
        USD: "https://buy.stripe.com/fZu00l7Kzeo64y0gFke3e08?locale={idioma}&client_reference_id={visitante}",
        EUR: "https://buy.stripe.com/4gM8wR7Kz7ZId4wagWe3e09?locale={idioma}&client_reference_id={visitante}"
      },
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
      links: {
        USD: "https://buy.stripe.com/00w14pc0Pfsad4w74Ke3e0a?locale={idioma}&client_reference_id={visitante}",
        EUR: "https://buy.stripe.com/eVqdRbfd1fsae8A88Oe3e0b?locale={idioma}&client_reference_id={visitante}"
      },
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
    { de: "ela", texto: { pt: "Oi amor, que bom te ver aqui 😈", en: "Hi babe, so good to see you here 😈", es: "Hola amor, qué bueno verte aquí 😈" } },
    { de: "fa",  texto: { pt: "oi Sophya, tava doido pra falar com você", en: "hi Sophya, I was dying to talk to you", es: "hola Sophya, me moría por hablar contigo" } },
    { de: "ela", texto: { pt: "Gravei uma coisinha pensando em você 🙈💦", en: "I filmed a little something thinking of you 🙈💦", es: "Grabé algo pensando en ti 🙈💦" } },
    // Com "img", a mensagem vira um vídeo bloqueado (desfocado) e o texto vira a legenda.
    { de: "ela", img: "img/previa-1.jpg", texto: { pt: "🔒 Vídeo privado", en: "🔒 Private video", es: "🔒 Video privado" } },
    { de: "ela", texto: { pt: "Quer ver? 😏", en: "Wanna see? 😏", es: "¿Quieres ver? 😏" } }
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
  // A página antiga não tem: o "Quer algo só seu?" (pedir personalizado no Telegram) ficou desligado.
  // Para voltar, use: { titulo, texto, botao, link: "https://t.me/mundodesophya_bot?start=personalizado" }
  extras: [],

  perguntas: [
    {
      p: { pt: "Como eu recebo o acesso?", en: "How do I get access?", es: "¿Cómo recibo el acceso?" },
      r: {
        pt: "Aqui mesmo. Escolha o plano e pague no PIX (o QR Code aparece na tela) ou no cartão. Assim que o pagamento é aprovado, esta página libera sozinha o botão para entrar no seu acesso no Telegram. O link fica salvo neste aparelho.",
        en: "Right here. Pick a plan and pay with PIX (the QR code shows on screen) or by card. As soon as the payment is approved, this page unlocks the button to your access on Telegram. The link stays saved on this device.",
        es: "Aquí mismo. Elige el plan y paga con PIX (el código QR aparece en pantalla) o con tarjeta. En cuanto se aprueba el pago, esta página libera sola el botón para entrar a tu acceso en Telegram. El enlace queda guardado en este dispositivo."
      },
      // rFora: a resposta para quem paga em dólar ou euro (no cartão, pelo Stripe). Sem ela, vale a de cima.
      rFora: {
        pt: "Escolha o plano e pague no cartão, na página segura do Stripe. Assim que o pagamento é aprovado, você volta para cá e um botão te leva ao meu Telegram: me manda lá o e-mail que você usou no pagamento e eu libero o seu acesso.",
        en: "Pick a plan and pay by card on Stripe's secure page. As soon as the payment is approved, you come back here and a button takes you to my Telegram: send me the email you used to pay and I'll unlock your access.",
        es: "Elige el plan y paga con tarjeta en la página segura de Stripe. En cuanto se aprueba el pago, vuelves aquí y un botón te lleva a mi Telegram: mándame el e-mail que usaste en el pago y libero tu acceso."
      }
    },
    {
      p: { pt: "Vai ter cobrança automática?", en: "Will I be charged automatically?", es: "¿Habrá cobros automáticos?" },
      r: {
        pt: "Não. É um pagamento único, no PIX ou no cartão: nada é cobrado de novo sem você querer. Quando o seu período acabar, é só renovar se quiser continuar.",
        en: "No. It's a one-time payment: nothing is charged again unless you want it. When your period ends, just renew if you'd like to stay.",
        es: "No. Es un pago único: no se cobra nada de nuevo sin que tú quieras. Cuando termine tu período, renuevas solo si quieres seguir."
      },
      rFora: {
        pt: "Não. É um pagamento único no cartão: nada é cobrado de novo sem você querer. Quando o seu período acabar, é só renovar se quiser continuar.",
        en: "No. It's a one-time card payment: nothing is charged again unless you want it. When your period ends, just renew if you'd like to stay.",
        es: "No. Es un pago único con tarjeta: no se cobra nada de nuevo sin que tú quieras. Cuando termine tu período, renuevas solo si quieres seguir."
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
        pt: "Sim. No PIX você não preenche nome, e-mail nem CPF: é só pagar. No cartão, só o CPF do titular e os dados do cartão. A compra aparece só como “Assinatura Digital”.",
        en: "Yes. With PIX you don't fill in your name, email or ID: just pay. By card, only the cardholder's CPF and the card details. The purchase only shows as “Assinatura Digital”.",
        es: "Sí. Con PIX no llenas nombre, e-mail ni documento: solo pagas. Con tarjeta, solo el CPF del titular y los datos de la tarjeta. La compra aparece solo como “Assinatura Digital”."
      },
      rFora: {
        pt: "Sim. Não tem cadastro: o Stripe pede só o e-mail e o cartão, usados apenas para cobrar e liberar o seu acesso. A compra aparece como “Assinatura Digital”.",
        en: "Yes. There's no sign-up: Stripe only asks for your email and card, used just to charge you and unlock your access. The purchase shows as “Assinatura Digital”.",
        es: "Sí. No hay registro: Stripe solo pide tu e-mail y tu tarjeta, que se usan solo para cobrar y liberar tu acceso. La compra aparece como “Assinatura Digital”."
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
      p: { pt: "Paguei e não liberou. E agora?", en: "I paid and nothing unlocked. What now?", es: "Pagué y no se liberó. ¿Y ahora?" },
      r: {
        pt: "Deixe a tela do PIX aberta por alguns segundos: ela confere o pagamento sozinha. Se fechou, é só voltar a esta página no mesmo aparelho. Não gere outro PIX se você já pagou. No cartão, depois da confirmação do banco você volta para cá e a página libera sozinha; se não voltou, fala com o suporte no Telegram e não pague de novo.",
        en: "Keep the PIX screen open for a few seconds: it checks the payment by itself. If you closed it, just come back to this page on the same device. Don't create another PIX if you already paid. By card, after your bank confirms you come back here and the page unlocks by itself; if you didn't, message support on Telegram and don't pay again.",
        es: "Deja la pantalla del PIX abierta unos segundos: revisa el pago sola. Si la cerraste, vuelve a esta página en el mismo dispositivo. No generes otro PIX si ya pagaste. Con tarjeta, después de la confirmación del banco vuelves aquí y la página se libera sola; si no volviste, escribe al soporte en Telegram y no pagues de nuevo."
      },
      rFora: {
        pt: "Me chama no Telegram com o e-mail que você usou no pagamento e eu libero o seu acesso. Não pague de novo: o pagamento aprovado fica registrado no Stripe.",
        en: "Message me on Telegram with the email you used to pay and I'll unlock your access. Don't pay again: approved payments are on record at Stripe.",
        es: "Escríbeme en Telegram con el e-mail que usaste en el pago y libero tu acceso. No pagues de nuevo: el pago aprobado queda registrado en Stripe."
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
