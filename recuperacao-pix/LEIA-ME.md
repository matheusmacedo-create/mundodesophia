# Recuperação de PIX pelo WhatsApp

Worker `sophya-pix` em https://pix.mundodesophya.com. Manda as mensagens de recuperação pelo número
**(21) 92369-7855**, pela API oficial do WhatsApp (Cloud API, na BM aprovada), na voz da Sophya.

```
Unico Pag ──(PIX gerado)──► /unico/<WEBHOOK_SECRET> ──► D1 "sophya-pix"
                                                            │ cron a cada minuto
                 segue sem pagar e a venda está aberta ◄────┘
                                │
                                ▼
       WhatsApp: próxima mensagem da sequência + botão
                                │
                                ▼
       https://pix.mundodesophya.com/p/<id>: QR Code e botão de copiar (PIX vencido: checkout)
```

## As mensagens

Ficam em `src/modelos.js`: são **76 modelos**, em 5 **linhas de teste**. Cada PIX sorteia uma linha
(com peso) e recebe só as mensagens dela, nos 4 horários: 10 min, 1 h, 5 h (com o código) e 24 h
(PIX vencido, o botão leva ao checkout da mesma oferta). Quando a linha tem mais de uma variação num
horário, cada PIX fica com uma delas. Só entram modelos **aprovados** pela Meta: os pendentes ou
recusados ficam de fora sozinhos, e o sistema confere a situação na Meta a cada 15 min.

| Linha | Tom | Categoria | 10 min | 1 h | 5 h | 24 h |
| --- | --- | --- | --- | --- | --- | --- |
| `sophia` | a Sophya fofinha e provocante, sem nada explícito | marketing | `sophya_pix_1`–`_1d` | `sophia_pix_2b`, `sophya_pix_2c`–`_2e` | `sophia_pix_3`, `sophya_pix_3b`–`_3d` | `sophya_pix_4`–`_4d` |
| `pessoal` | a Sophya avisando ("Aqui é a Sophya"), fofinha, sem flerte | utility | `pix_sophya_1a`–`_1f`, `pix_pessoal_1c` | `pix_sophya_2a`, `_2c`–`_2e`, `pix_pessoal_2b` | `pix_sophya_3a`–`_3d`, `pix_pessoal_3c`, `_3d` | `pix_sophya_4a`–`_4d`, `pix_pessoal_4b` |
| `neutra` | aviso de pedido, acesso reservado | utility | `pix_pendente_1`–`_4`, `pix_reserva_1` | `pix_lembrete_1`, `_2`, `pix_naoconcluido_2` | `pix_vence_1b`, `_2`, `pix_reserva_3` | `pix_expirado_1`, `_2` |
| `recibo` | comprovante/status do pedido, alguns com o Pix Copia e Cola na mensagem | utility | `recibo_pedido_1`, `recibo_codigo_1`, `_1b`, `recibo_status_1` | `recibo_ajuda_2`, `recibo_codigo_2` | `recibo_vence_3`, `recibo_status_3`, `_3b` | `recibo_cancelado_4`, `recibo_status_4` |
| `pedido` | confirmação do pedido e instrução de pagamento, sem urgência | utility | `pedido_criado_1`, `pedido_instrucoes_1`, `pedido_copiaecola_1`, `pedido_registro_1` | `pedido_status_2`, `pedido_suporte_2`, `pedido_banco_2` | `pedido_prazo_3`, `pedido_status_3`, `pedido_copiaecola_3` | `pedido_encerrado_4`, `pedido_cancelado_4`, `pedido_status_4` |

O que a Meta recusou até agora (todos por `INCORRECT_CATEGORY`) e virou regra no topo de
`src/modelos.js`: frases de carrinho abandonado ("se ainda quiser concluir"), "Aqui é a Sophya" em aviso
de vencimento, valor do Pix dentro de modelo de marketing, "código" repetido ou no cabeçalho (pode
parecer autenticação) e prazo em destaque com "o pedido é cancelado" (soa como urgência). Passam melhor
os que parecem status ou comprovante do pedido; a linha `pedido` vai por aí: confirmação e instrução de
pagamento, prazo só como dado ("Pagamento aceito até").

- Variáveis que os modelos usam: nome (sem nome: "amor" na linha sophia, "tudo bem" nas outras),
  valor ("R$ 29,90"), pedido ("#K3J9A8B7C6"), validade ("30/11 às 21:40") e codigo (o Pix Copia e
  Cola, só nos modelos que mandam o código na mensagem).
- **Utility** custa bem menos que marketing e não entra no limite de marketing por pessoa, mas
  precisa soar como aviso do pedido. Se a Meta achar que é marketing, ela muda a categoria sozinha:
  o painel mostra a categoria pedida e a final de cada modelo.
- Linha sem modelo aprovado num horário usa a `reserva` (neutra → recibo/pessoal, pessoal → neutra/recibo,
  recibo → neutra, pedido → recibo/neutra, sophia → pessoal); nunca
  cai na linha sophia, para um aviso neutro não virar flerte no meio da conversa.
- Para mudar a divisão, troque o `peso` da linha (0 desliga). Para tirar uma variação, apague o nome
  da lista da linha.
- Pagou: a sequência para. PIX vencido ou cancelado: pula para a mensagem de 24 h. Pagamento
  recusado: para tudo. Nunca saem duas mensagens com menos de 30 min entre elas.
- Mensagem que passou mais de 2 h do horário dela é pulada (fila parada, WhatsApp ligado depois):
  ninguém recebe a mensagem de 10 min horas depois, nem "seu Pix de ontem" três dias depois.
- Com `UNICO_API_TOKEN`, cada envio confere antes a venda na Unico Pag (os avisos da Unico Pag não
  têm reenvio: se o "pago" se perder, essa conferência evita cobrar quem já pagou).
- O nome é **Sophya**, com y (o nome verificado do número é "Sophya Coutinho"). Os primeiros modelos
  saíram com "Sophia": foram tirados da biblioteca e continuam na Meta sem uso (pode apagar no Gerenciador do WhatsApp).
- Os textos não falam de conteúdo adulto de propósito: é o que a Meta aprova e o que protege o número.
- O link de exemplo cadastrado no botão de todos os modelos (`/p/a1b2c3d4e5f6g7h8.1`) abre a página do
  Pix com dados de exemplo: é o que a Meta abre ao revisar o botão. A raiz do domínio mostra uma página
  neutra de pagamentos.
- **Texto novo = nome novo**: a Meta não deixa trocar o texto de um modelo aprovado à vontade. Mude o
  texto, troque o nome (ex.: `pix_pendente_1b`), ponha o nome novo na linha, publique e chame `/modelos`
  (ele só cria os que ainda não existem na Meta).

## Contatos, respostas e acesso pelo WhatsApp

A Meu Exclusivo gera o PIX direto pela API com um telefone que não existe (ela não pede dados antes do
PIX). Por isso o WhatsApp é pedido **depois**, na tela do PIX:

- **Campo "Receber meu acesso no WhatsApp"** (com a caixa "Quero receber novidades", desmarcada): o
  Worker da página (`src/pix.js`, `POST /api/pix/whatsapp`) confere o PIX e passa o número para cá
  (`POST /interno/<CONTATO_SECRET>/contato`, pelo binding `RECUPERACAO`). O número entra na tabela
  `contatos` e no PIX: a recuperação passa a valer para ele.
- Depois de salvar, o destaque é **"Me chama no WhatsApp"** (wa.me para o número da Sophya, já com
  "Meu pedido é o #<código>"). Quando a pessoa manda a primeira mensagem, a Sophya pode responder com
  texto livre por 24 h.
- **Mensagens recebidas**: a Kapso manda tudo o que chega no número para `POST /whatsapp/<WEBHOOK_SECRET>`
  (webhook "meta" criado com `POST /admin/<ADMIN_SECRET>/kapso-webhook`; `GET` lista).
  - "SAIR" (parar, cancelar, descadastrar...): a pessoa sai de tudo, inclusive da recuperação, e recebe
    uma confirmação.
  - "#<pedido>": liga o número ao PIX e responde com o Pix Copia e Cola e o link do QR Code (ou o
    acesso, se já pagou).
  - O resto fica na caixa de entrada da Kapso, para alguém responder.
- **Acesso**: venda paga com WhatsApp conhecido (campo da tela do PIX, checkout ou conversa) recebe o
  link de acesso (`ACESSO_LINK`, o mesmo da Meu Exclusivo) uma vez: como texto livre se a pessoa escreveu
  nas últimas 24 h, senão pelo modelo `acesso_liberado_1`/`_2` (precisa estar aprovado).
- Telefones de mentira ((11) 99999-9999, (11) 0000-0000, 1234-5678...) não entram na fila.
- `CONTATO_SECRET` é o mesmo segredo nos Workers `sophya-pix` e `mundodesophia` (e `mundodesophia-teste`).

O `/admin` mostra em `contatos` quantos números há, quantos aceitam novidades, compraram ou saíram.

## Assistente da Sophya no WhatsApp

`src/assistente.js` responde quem escreve para o número da Sophya (menos "SAIR" e "#pedido", que têm
resposta própria). Modelo `claude-opus-5-5`, esforço baixo, com o histórico das últimas 24 h da tabela
`conversa` e a situação do PIX da pessoa.

- **Tom**: carinhosa e bem-humorada, sem flerte nem insinuação (a política do WhatsApp proíbe conteúdo
  sexualmente sugestivo). Abre como "atendimento da Sophya"; se perguntarem se é ela ou um robô, diz em
  uma frase que é a assistente virtual e convida para o Telegram. Nunca se passa pela Sophya nem por pessoa.
- **Trabalho**: ajudar com Pix, pagamento e acesso, e levar a pessoa para o Telegram (`TELEGRAM_LINK`),
  onde ficam as prévias e o chat da Sophya. Só usa os preços do painel da Meu Exclusivo e os links que
  recebe; não pede dado pessoal.
- **Fica quieta** quando a pessoa pede alguém da equipe (24 h, `contatos.humano_ate`: responda pela caixa
  de entrada da Kapso), depois de 15 respostas no dia, quando a pessoa diz ser menor de idade (sai de tudo),
  ou quando o modelo recusa. "Sair" pedido em conversa vale como "SAIR".
- **Ligar**: segredo `ANTHROPIC_API_KEY` no Worker (Cloudflare → Workers → `sophya-pix` → Settings →
  Variables and Secrets → Add → Secret) e `"ASSISTENTE": "on"` no `wrangler.jsonc` (outro valor desliga).
  O `/admin` mostra em `assistente` se está ligada e quantas conversas e respostas teve em 24 h.
- Custo aproximado: alguns centavos de dólar por resposta (preço do Claude Opus 5.5).

## Funil da Meu Exclusivo (contagem própria)

O Pixel da Meta e o GA4 perdem boa parte das visitas (aviso de 18+, bloqueadores), então o Worker da
página manda para cá, pelo binding `RECUPERACAO`:

- **uma visita por pessoa por dia** (`POST /interno/<CONTATO_SECRET>/visita`), robôs e prévias de link fora;
- **cada PIX gerado na página**, com quem gerou (`POST /interno/<CONTATO_SECRET>/pix`).

- **as etapas que a página manda** (`POST /api/funil` → `/interno/<CONTATO_SECRET>/evento`), cada uma no
  máximo uma vez por pessoa por dia (a lista fica em `ETAPA`, em `src/index.js` e em `src/dinamico.js` da página):

  | Etapa | Quando |
  |---|---|
  | `18` | passou pelo aviso de 18+ (ou já tinha passado antes) |
  | `previa` / `stories` | abriu uma prévia grátis / os stories |
  | `bloqueada` | tocou numa prévia bloqueada (abre a janela dos planos) |
  | `planos` | viu os planos (a seção na tela ou a janela) |
  | `assinar` | tocou num botão de assinar |
  | `checkout` | foi para o checkout da Unico Pag em vez do PIX da página (falha, PIX desligado ou clique com Ctrl) |
  | `falha_<status>` / `falha_rede` | o PIX da página não foi gerado (o motivo detalhado fica nos logs do Worker `mundodesophia`) |
  | `saiu_gerando` | fechou a janela, trocou de app ou fechou a aba enquanto o PIX era gerado |
  | `qr_falhou` | a imagem do QR Code não abriu |
  | `copiou` | tocou em copiar o código Pix |

  Desde 05/12 os dois Workers guardam logs (Cloudflare → Workers → Observability). No `mundodesophia`,
  `pix: recusado <status> <motivo>` explica cada falha e `pix: unico pag respondeu <status> em <ms> ms`
  mostra o tempo da Unico Pag.

"Pessoa" é um resumo (SHA-256, 16 caracteres) de IP + navegador: nada que identifique alguém fica guardado.
Cada visita guarda também o app e o aparelho (`instagram/celular`...), o site de onde veio e se foi uma
**abertura automática** (o app carrega o link antes de a pessoa tocar: cabeçalhos `Sec-Purpose`/`Purpose`).
O `/admin` mostra em `funil`, por dia, em pessoas: visitantes (sem as automáticas), aberturas automáticas,
passaram pelo 18+, viram prévia, viram os planos, tocaram em assinar, foram para o checkout, saíram durante a
geração, tiveram falha (e os motivos), geraram PIX, PIX gerados, QR que não abriu, copiaram o código, PIX
pagos e quantos pagaram; e em `origens`, de onde vieram as visitas dos últimos 2 dias.

Até 03/12, nenhum PIX de R$ 29,90 ou mais tinha sido pago (0 de 39), contra 7 de 46 até R$ 25,80: por isso
a página abre no plano mais barato e mostra as prévias grátis primeiro. PIX do checkout da Unico Pag (cartão, ofertas abertas direto) não entram
aqui: só os gerados na página.

## WhatsApp pela Kapso

O número está conectado na **Kapso** (conta "Sophya Coutinho", WABA `1621820282578742`, número
`1448530691678259`). Com o segredo `KAPSO_API_KEY`, o Worker fala com a Meta pelo proxy da Kapso
(`api.kapso.ai/meta/whatsapp/v24.0`, mesmos caminhos da API da Meta), sem precisar de token da Meta.
Sem a chave da Kapso, ele usa `WHATSAPP_TOKEN` direto em graph.facebook.com.

- `GET /admin/<ADMIN_SECRET>`: lista os números conectados na Kapso.
- `GET /admin/<ADMIN_SECRET>/kapso-numero?id=<phone_number_id>&saude=1`: teste de saúde da Kapso. Se der
  "unhealthy" com erro de permissão, reconecte o número na Kapso (Connected numbers → Reconnect).

## Ligar o número (uma vez, se não usar a Kapso)

1. **Número na BM** (WhatsApp Manager → Números de telefone → Adicionar): +55 21 92369-7855,
   verificação por SMS ou ligação. Se o número já estiver no app do WhatsApp, apague a conta no app
   antes (Configurações → Conta → Apagar conta), senão o código não chega. Nome de exibição e foto
   do perfil: os da Sophya (a foto pode ser a mesma `img/avatar.jpg` da página).
2. **Token permanente**: Configurações do negócio → Usuários do sistema → (admin) → Atribuir ativos →
   a conta do WhatsApp com controle total → Gerar token, sem validade, com
   `whatsapp_business_messaging` e `whatsapp_business_management`.
3. **Cloudflare** → Workers → `sophya-pix` → Settings → Variables and Secrets → Add → **Secret**
   `WHATSAPP_TOKEN` com o token do passo 2. (`UNICO_API_TOKEN` já está salvo.)
4. **Unico Pag**: feito. A assinatura `bmmodtdg4erk` (loja `gk1rx8bl64`) manda PIX gerado, pago,
   cancelado e recusado para `https://pix.mundodesophya.com/unico/<WEBHOOK_SECRET>`. Ela foi criada pela
   API, então não aparece no painel: veja em `GET /admin/<ADMIN_SECRET>/unico`. Para recriar (se trocar o
   segredo), `POST /admin/<ADMIN_SECRET>/unico-webhook`; para apagar, `DELETE /webhooks/subscriptions/{id}`
   na API da Unico Pag.
5. Com o token salvo, `GET /admin/<ADMIN_SECRET>` mostra as contas e números que ele enxerga. Ponha
   `WABA_ID` e `PHONE_NUMBER_ID` em `wrangler.jsonc`, publique e então:
   - `POST /admin/<ADMIN_SECRET>/registrar` com `{"pin":"123456"}`, se o número aparecer sem `CONNECTED`
     (o PIN vira a verificação em duas etapas do número: guarde);
   - `POST /admin/<ADMIN_SECRET>/modelos` manda para aprovação da Meta os modelos que ainda não
     existem lá (aprovação costuma levar de minutos a algumas horas);
   - `POST /admin/<ADMIN_SECRET>/teste` com `{"para":"21999998888","modelo":"aprovados"}` manda todos os
     aprovados para o seu celular. Também aceita o nome de um modelo, `"linha:sophia"` (a sequência
     de uma linha) ou `"todos"`.

Cada modelo que a Meta aprova vai **sozinho, uma vez**, para o número do segredo `TESTE_PARA` (com o
nome "Lucas" e um Pix de teste que não paga nada): é o aviso de que a fila ligou e a prova de como a
mensagem chega. Para trocar o número: `npx wrangler secret put TESTE_PARA`; para desligar, apague o
segredo. Para mandar de novo um modelo já testado, use o `/teste` acima.

`WEBHOOK_SECRET` e `ADMIN_SECRET` são segredos do Worker. Perdeu um? Gere outro com
`npx wrangler secret put ADMIN_SECRET` (e, no caso do webhook, troque a URL na Unico Pag).

## Acompanhar

`GET /admin/<ADMIN_SECRET>` (últimos 30 dias):

- `por_linha`: PIX, quantos abriram a página e quantos recuperados em cada linha (o teste A/B).
- `por_modelo`: envios, cliques no botão e recuperações de cada modelo. A recuperação conta para a
  última mensagem que a pessoa recebeu antes de pagar.
- `modelos`: situação de cada um na Meta (aprovado, pendente, recusado e o motivo, categoria final).
- `cron`: última execução da fila, se ela está ligada (WhatsApp configurado e pelo menos um modelo
  aprovado), quantos modelos aprovados e quantos PIX ela processou nessa rodada.
- os 25 PIX mais recentes (telefone mascarado) e a situação do número (inclusive a nota de qualidade).

`POST /admin/<ADMIN_SECRET>/sincronizar` busca na hora a situação dos modelos na Meta.
`GET /admin/<ADMIN_SECRET>/token` mostra de que app e usuário do sistema é o `WHATSAPP_TOKEN` e as
permissões dele (precisa de `whatsapp_business_messaging` e `whatsapp_business_management`);
`GET /admin/<ADMIN_SECRET>/graph?caminho=...` faz uma leitura (GET) qualquer na API da Meta com ele.
`GET /admin/<ADMIN_SECRET>/unico-amostra?evento=transaction.waiting_payment` mostra como o Worker lê um
aviso real da conta (só os nomes dos campos e o que foi reconhecido, sem dados do comprador).
Logs: Cloudflare → `sophya-pix` → Logs.

| Estado | Quer dizer |
| --- | --- |
| `aguardando` | na fila, esperando a próxima mensagem (`etapa` = horário, `linha` = linha de teste) |
| `enviado` | recebeu a sequência toda e não pagou |
| `recuperado` | pagou depois de `enviadas` mensagens |
| `pago` | pagou antes da primeira mensagem |
| `cancelado` / `expirado` / `sem_telefone` | nada enviado |
| `saiu` | a pessoa mandou "SAIR": nada mais é enviado |
| `outro_produto` | PIX de produto que não é da Sophya (fora de `PRODUTO_FILTRO`): nada enviado |
| `erro` | a Meta recusou: o motivo fica em `detalhe` |

Fique de olho na nota de qualidade do número (`quality_rating`). Se cair para amarelo/vermelho,
muita gente está bloqueando ou denunciando: veja em `por_modelo` qual mensagem puxa isso e tire a variação ou zere o peso da linha.

## Ajustes

Em `wrangler.jsonc` (`vars`), depois `npx wrangler deploy` (nesta pasta; na nuvem do Claude, com
`CLOUDFLARE_API_TOKEN=proxy-injected`):

- `VALIDADE_MIN`: validade do PIX no checkout (360).
- `LOJA`: hash da loja na Unico Pag, para ignorar PIX de outras lojas da conta (vazio = todas).
- `PRODUTO_FILTRO`: só entra na recuperação PIX cujo produto bate com essa expressão (padrão
  `soph|assinatura digital`). O webhook da Unico Pag vale para todas as lojas da conta, que tem outras
  marcas: o resto vira `outro_produto` e não recebe nada.

Banco do zero: `npx wrangler d1 execute sophya-pix --remote --file schema.sql`.
