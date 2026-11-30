# Como as páginas são publicadas

| Endereço | Onde roda | Vem de |
| --- | --- | --- |
| meuexclusivo.mundodesophya.com | Worker `mundodesophia` (domínio próprio do Worker) | `public/exclusivo/` |
| bio.mundodesophya.com | Projeto Pages `sophya-bio` | `public/bio/` |
| meularanjinha.mundodesophya.com | Projeto Pages `sophya-meularanjinha` ("Em breve" antigo, sem uso) | — |
| mundodesophia-teste.6mb-app.workers.dev/exclusivo/ | Worker `mundodesophia-teste` (versão de teste, mesmo conteúdo da produção) | `public/` |
| app.mundodesophya.com | Worker `sophya-app` (domínio próprio do Worker) | `integracao-meta/` |

Conta Cloudflare: `085790afcfc10c94ad8b1ea442e0a52d` (zona mundodesophya.com).

Preços, planos, textos, fotos, stories, prévias e a conversa da aba Chat privado são editados no
**painel** (`/admin`, abaixo). O `public/exclusivo/ofertas.js` é o conteúdo inicial: vale até a
primeira vez que alguém salva no painel e continua servindo de modelo (`ofertas.js?padrao=1`).

## Painel (/admin)

| Versão | Endereço do painel |
| --- | --- |
| Produção | https://meuexclusivo.mundodesophya.com/admin/ |
| Teste | https://mundodesophia-teste.6mb-app.workers.dev/exclusivo/admin/ |

- **Senha**: secret `ADMIN_SENHA` de cada Worker (Cloudflare → Workers & Pages → `mundodesophia`
  ou `mundodesophia-teste` → Settings → Variables and Secrets). Para trocar, edite o secret: as
  sessões abertas caem na hora. A sessão dura 7 dias; 8 senhas erradas seguidas bloqueiam aquele
  IP por 15 minutos.
- **Onde fica**: KV `mundodesophia-dados` (binding `DADOS`). A chave `config` tem o conteúdo
  atual; `hist:*` as últimas 30 versões (aba Histórico, com Restaurar); `arq:*` as fotos e vídeos,
  servidos em `/m/...`. Teste e produção usam o mesmo KV.
- **Salvar**: a página atualiza na hora para quem salvou e em até 30 s para o resto (cópia em cada
  local da Cloudflare). Se duas pessoas editam ao mesmo tempo, o painel avisa antes de salvar por
  cima. "Pré-visualizar" mostra o que ainda não foi salvo (`/?rascunho=1`, sem Pixel nem GA4).
- **Fotos**: o painel reduz as fotos e tira os dados do arquivo (como a localização) antes de
  enviar. Prévias bloqueadas são desfocadas no próprio aparelho de quem envia: o original nunca
  vai para a internet (a página marca essas prévias com `pre`). Vídeos vão como estão.
- **Limites**: 25 MB por arquivo (limite do KV). O R2 da conta está desligado; se um dia precisar
  de vídeos maiores, ligue o R2 no painel da Cloudflare e troque o armazenamento em
  `src/dinamico.js`. Avançado → "Limpar arquivos sem uso" apaga o que nenhuma versão usa.
- **O painel não muda**: a bio (`public/bio/`) nem o checkout (`checkout/`).
- **Código**: `public/exclusivo/admin/index.html` (tela) e `src/dinamico.js` (API, `/m/...` e
  `ofertas.js` salvo).

## Meu Exclusivo: visual, moeda e stories

- **Visual**: cópia da página antiga da Sophya (`pagina-sophia-production.up.railway.app`), pedida
  na reunião de 30/11: sempre escura (a versão clara parecia "página de blogueirinha"), letras
  Inter e Playfair Display, perfil alinhado à esquerda, os mesmos textos. Fica igual à de lá, com
  os planos, o checkout (Unico Pag) e a medição daqui. O escuro usa a mesma paleta do checkout
  (`checkout/sophya.css`). As regras do visual novo ficam no fim do `<style>`, por cima das antigas.
- **Moeda**: em português a página fica em reais; em inglês ou espanhol, dólar; quem está na
  Europa (pelo fuso horário do aparelho) vê euro. A moeda só entra quando todos os planos têm
  `precos` e `links` nela em `ofertas.js`; dólar e euro são cobrados no Stripe (seção abaixo).
  Para forçar uma moeda: `?moeda=usd`, `?moeda=eur` ou `?moeda=brl` no endereço.
  Fora do real, os textos de pagamento falam em cartão em vez de PIX (`incluiFora` e o `rFora` de
  cada pergunta), e os eventos da Meta e do GA4 saem com a moeda e o valor mostrados.
- **Stories**: tocar na foto de perfil abre os stories, para qualquer visitante.
- **Aba Chat privado**: quarta aba do feed, com uma conversa de exemplo que aparece aos poucos e o
  aviso "O chat é só para assinantes", cujo botão abre os planos. Uma mensagem com `img` vira um
  vídeo bloqueado (desfocado), com o texto como legenda.

## Pagamento em dólar e euro (Stripe)

Quem vê a página em inglês ou espanhol paga em dólar, e quem está na Europa paga em euro, pelos
Payment Links do Stripe (conta `acct_1TjMcXPf2pdHCTAv`, produtos "Assinatura Digital – …"). São
pagamentos únicos, como no Brasil: nada renova sozinho. Criados em 30/11:

| Plano | Dólar | Euro |
| --- | --- | --- |
| Mensal | US$ 9,99 · https://buy.stripe.com/dRm6oJgh5cfYc0sgFke3e06 | € 9,99 · https://buy.stripe.com/3cI8wR9SHbbU5C49cSe3e07 |
| Trimestral | US$ 19,99 · https://buy.stripe.com/fZu00l7Kzeo64y0gFke3e08 | € 19,99 · https://buy.stripe.com/4gM8wR7Kz7ZId4wagWe3e09 |
| Vitalício | US$ 39,99 · https://buy.stripe.com/00w14pc0Pfsad4w74Ke3e0a | € 39,99 · https://buy.stripe.com/eVqdRbfd1fsae8A88Oe3e0b |

- **Na página**: cada link fica em `links.USD` / `links.EUR` do plano, com
  `?locale={idioma}&client_reference_id={visitante}` no fim. O Stripe abre no idioma da página e
  guarda o `visitor_id` do `rastreio.js` no pagamento (Client reference ID).
- **Depois de pagar**: o Stripe manda para `/obrigado/?plano=<id>&moeda=<USD|EUR>&pedido={CHECKOUT_SESSION_ID}`
  (`public/exclusivo/obrigado/index.html`). A página mostra "Pagamento confirmado" e um botão para
  o Telegram (`obrigado.acesso` em `ofertas.js`: `start=stripe_<plano>`). Lá a pessoa manda o
  e-mail que usou no pagamento: confira no Stripe (Payments) e libere o acesso. O bot precisa
  responder a `stripe_mensal`, `stripe_trimestral` e `stripe_vitalicio`.
- **Medição**: a página de obrigado manda `Purchase` / `purchase` com o valor e a moeda do plano,
  uma vez por pedido (eventID e transaction_id = número do pedido), só para pedidos reais
  (`cs_live_…`) e só para quem passou pelo aviso de 18+.
- **Mudar o preço**: o preço de um Payment Link não muda. Crie no Stripe um preço novo (pagamento
  único) no produto do plano e um link novo com o mesmo retorno de `/obrigado/` (troque `plano` e
  `moeda`), ponha o link e o preço em `ofertas.js` (ou no painel) e desative o link antigo.
- **Links antigos**: os de US$ 4,99 por mês, US$ 9,99 a cada 3 meses e US$ 19,99 (de uma versão
  que não foi publicada) continuam ativos no Stripe e voltam para `/obrigado/` sem `moeda`: a
  página aparece, mas sem `Purchase`, porque o valor deles não é o de `ofertas.js`.
- **Atenção**: conteúdo adulto está na lista de negócios proibidos do Stripe
  (https://stripe.com/legal/restricted-businesses); a conta pode ser bloqueada, com o saldo retido.
  Na fatura do cartão aparece `SOPHI` (descritor da conta, em Stripe → Settings → Public details).

## Bio: uma por rede

Cada rede tem o seu endereço de bio, e o botão "Meu conteúdo Exclusivo" leva ao link do Telegram
daquela rede, para o bot separar de onde veio cada pessoa (`TELEGRAM` em `public/bio/index.html`):

| Rede | Endereço para pôr na bio da rede | Telegram |
| --- | --- | --- |
| Instagram | https://bio.mundodesophya.com/instagram | https://telegram.me/mundodesophya_bot?start=instagram |
| TikTok | https://bio.mundodesophya.com/tiktok | https://telegram.me/mundodesophya_bot?start=tiktok |
| Facebook | https://bio.mundodesophya.com/fb | https://telegram.me/mundodesophya_bot?start=fb |

Um domínio com o nome da rede (ex.: `tiktok.mundodesophya.com` ligado ao projeto Pages
`sophya-bio`) também escolhe a rede sozinho. Sem rede no endereço (ex.: só
`bio.mundodesophya.com`), vale a origem da visita: `utm_source` do link, navegador do app
(Instagram, Facebook, TikTok), site de onde a pessoa veio e a última origem guardada pelo
`rastreio.js`; sem nenhuma, o link do Facebook, que era o único da bio até aqui. O botão do Meu
Exclusivo leva `utm_source=<rede>&utm_medium=bio`, para a origem chegar até a compra.

## Links diretos por rede (mundodesophya.com)

Worker `sophya-links` (pasta `links/`), no domínio principal. Leva direto ao bot da Sophya com a
tag da rede, para pôr no perfil de cada rede no lugar de um link do Telegram:

| Link | Abre |
| --- | --- |
| https://mundodesophya.com/instagram | https://telegram.me/mundodesophya_bot?start=instagram |
| https://mundodesophya.com/tiktok | https://telegram.me/mundodesophya_bot?start=tiktok |
| https://mundodesophya.com/fb | https://telegram.me/mundodesophya_bot?start=fb |

Qualquer outro endereço do domínio vai para a bio. Rede nova: uma linha em `REDES`
(`links/src/index.js`). Publicar:

```bash
cd links && CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false npx wrangler@4 deploy
```

## PIX direto (sem dados do comprador)

Com `pixDireto: true` em `public/exclusivo/ofertas.js`, o botão de assinar gera o PIX na própria
página (QR Code e copia e cola), sem a pessoa preencher nada. O Worker cria a venda na API Pública
da Unico Pag (`POST /payments`, oferta do plano) com dados fixos de comprador, confere o pagamento
(aviso da Unico Pag e `GET /transactions/{hash}`) e, pago, a página mostra o link de acesso. O PIX
e o link ficam guardados no aparelho: quem volta à página vê o mesmo PIX ou o acesso. Código:
`src/pix.js` (API) e a parte "PIX direto" de `public/exclusivo/index.html`.

- Em reais só. Embaixo do botão fica "Prefere pagar no cartão?", que leva ao checkout da Unico Pag.
- Sem os secrets abaixo, ou se a Unico Pag falhar, a página segue para o checkout da Unico Pag.
- A página só gera o PIX se o preço que ela mostra for o mesmo do plano no Worker (painel salvo
  ou `PLANOS_PADRAO` em `src/pix.js`; mudou o preço em `ofertas.js`, mude lá também).
- Eventos: `AddPaymentInfo` / `add_payment_info` ao gerar o PIX e `Purchase` / `purchase` quando é
  pago (eventID e transaction_id = hash da venda).
- No máximo 6 PIX por IP a cada 10 minutos. Um PIX do mesmo plano é reaproveitado por 30 minutos.

Secrets do Worker `mundodesophia` (Cloudflare → Workers & Pages → `mundodesophia` → Settings →
Variables and Secrets → Add, tipo Secret):

| Secret | O que é | Situação (30/11) |
| --- | --- | --- |
| `UNICO_API_TOKEN` | Token da API (Unico Pag → Configurações → API). Nunca no código. | Criado |
| `UNICO_CLIENTE_DOC` | CPF ou CNPJ do comprador fixo. A Unico Pag exige em todo PIX (API e checkout, mesmo com CPF opcional) e a loja não tem documento cadastrado. | Criado |
| `UNICO_CLIENTE_NOME`, `UNICO_CLIENTE_EMAIL`, `UNICO_CLIENTE_FONE` | Opcionais. Sem eles: "Cliente Mundo de Sophya", o e-mail da conta da Unico Pag e `11000000000` (número que não existe). | — |
| `ACESSO_LINK` | Opcional. Link mostrado depois do pagamento; sem ele, `https://telegram.me/mundodesophya_bot?start=pago_<código da venda>`. `ACESSO_LINK_MENSAL` etc. valem só para aquele plano. | — |

Sem documento, `/api/pix` responde 503 e nem chama a Unico Pag. Ligado em 30/11 (`pixDireto: true`):
se um dia voltar ao checkout da Unico Pag, troque também as respostas "Como eu recebo o acesso?",
"É discreto?" e "Paguei e não liberou" e o item "Discreto" do `inclui`, que falam do PIX direto.

## Raspadinha (meuexclusivo.mundodesophya.com/raspadinha/)

Página: `public/exclusivo/raspadinha/index.html`. API: `src/raspadinha.js` (usa as peças do PIX
direto de `src/pix.js`). Painel: https://meuexclusivo.mundodesophya.com/admin/raspadinha/ (mesma
senha e sessão do `/admin`, que tem um botão "Raspadinha"). Testes: `node --test test/raspadinha.test.mjs`.

No topo fica a raspadinha; embaixo, "Meus prêmios" (guardados no aparelho), "O que você pode
ganhar", os depoimentos aprovados, "Como funciona" e as perguntas. Mesmo portão de 18+ da Meu
Exclusivo (quem já confirmou lá entra direto), mesmo Pixel e GA4 do `ofertas.js`.

**Todo mundo ganha, e nunca dinheiro.** A paga (R$ 2 no PIX, sem a pessoa preencher nada) sempre
entrega um conteúdo; desconto num plano só sai na grátis. O painel e o Worker recusam outra coisa:
pagar e poder sair sem nada, ou ganhar dinheiro, seria jogo de azar.

- **1ª grátis**: uma por aparelho (e no máximo 3 por IP a cada 24 h). Sem nada salvo no painel, ela
  sorteia descontos nos planos (`PADRAO` em `src/raspadinha.js`: Mensal R$ 14,90, Trimestral
  R$ 29,90, Vitalício R$ 59,90, válidos por 48 h).
- **Desconto ganho**: o botão gera o PIX do plano na própria página, com a oferta do plano no
  carrinho e o preço com desconto no próprio item (a API não aceita cupom, e o campo `amount` foi
  ignorado no teste de 30/11). Pago, aparece o mesmo link de acesso de uma assinatura comum
  (`ACESSO_LINK`), e o desconto não vale de novo (`usado:<ref>`).
- **Trava de valor**: se a Unico Pag devolver um total diferente do prometido (desconto ou R$ 2),
  o Worker não mostra o PIX (ele vence sem pagamento) e a página explica. Ninguém paga a mais.
- **Paga**: só aparece quando há pelo menos um conteúdo com link marcado para ela no painel (e o
  PIX direto configurado). O PIX vai com o produto `raspadinha-sophya`, nome "Conteúdo Digital"
  (a Unico Pag cria o produto na primeira venda). Pago, o prêmio é sorteado uma vez e guardado no
  `pix:<hash>`: voltar à página mostra sempre o mesmo. O `/api/pix/status` desses PIX não devolve
  link de acesso a plano.
- **Prêmios**: link (pasta do Drive, álbum, canal privado) ou arquivo enviado pelo painel (até
  25 MB, servido em `/m/...`). O link só vai para quem ganhou; a página pública só recebe o nome.
  "Limpar arquivos sem uso" no `/admin` não apaga os arquivos dos prêmios.
- **Cartela de fidelidade**: a cada N raspadinhas pagas e raspadas (padrão 5), um prêmio garantido,
  sem sorteio (nome e link no painel; sem link, fica escondida). A cartela fica no aparelho (a lista
  de raspadinhas pagas de "Meus prêmios"); no resgate o Worker confere cada uma no KV (PIX pago, código
  certo, já raspada) e marca `selo:<hash>`, para cada raspadinha valer uma vez só. Por isso o PIX pago
  da raspadinha fica guardado por 180 dias (os outros, 3).
- **Depoimentos**: quem raspou (vale da grátis ou PIX pago) deixa um recadinho; ele fica em
  `rdep:<ref>` até ser aprovado no painel. Dá também para pôr um depoimento real recebido em outro
  lugar. Só os aprovados aparecem (`raspadinha:dep`); sem nenhum, a seção some.
- **Eventos**: grátis revelada `Lead` / `generate_lead`; Quero raspar `InitiateCheckout` /
  `begin_checkout`; PIX gerado `AddPaymentInfo` / `add_payment_info`; pago `Purchase` / `purchase`
  (eventID = hash da venda). No desconto, os mesmos com o plano e o valor com desconto.

O bot do Telegram recebe `pago_<hash>` também nas compras de plano com desconto (valor menor que
o do plano). Ele precisa aceitar esse valor e não pode liberar plano para o hash de uma raspadinha
(produto "Conteúdo Digital", R$ 2).

## Rastreamento

| Ferramenta | Onde está | Número | Onde fica no código |
| --- | --- | --- | --- |
| Meta Pixel | "Mundo de Sophya", no Business Unegocios, ligado à conta de anúncios UNICO6 | `1848243426381805` | `public/exclusivo/ofertas.js` (`pixelMeta`) e `public/bio/index.html` (`PIXEL`) |
| Google Analytics 4 | conta "Mundo de Sophya" | ainda não criado | `public/exclusivo/ofertas.js` (`analytics`) e `public/bio/index.html` (`GA`) |

Número vazio desliga a ferramenta. Na Meu Exclusivo as tags só carregam depois que a pessoa
confirma ter 18 anos ou mais (quem já confirmou antes entra direto). O Pixel fica só nesses dois
lugares; quando o `rastreio.js` já tem o `visitor_id`, ele vai junto como `external_id`.

| Momento | Meta | GA4 |
| --- | --- | --- |
| Abriu a bio ou entrou na Meu Exclusivo | `PageView` | `page_view` (sai sozinho) |
| Bio: clicou no Telegram | `Lead` (origem em `content_category`) | `select_content` (link `telegram`) e `generate_lead` (com `origem`) |
| Bio: clicou no Meu Exclusivo ou no Instagram | — | `select_content` (link `meuexclusivo` / `instagram`) |
| Viu os planos, tocou numa prévia bloqueada ou no botão da aba Chat privado | `ViewContent` | `view_item_list` |
| Tocou numa prévia | — | `select_content` (`previa_gratis` / `previa_bloqueada`) |
| Viu um story | — | `select_content` (`stories`, número do story) |
| Abriu a aba Chat privado | — | `select_content` (`aba`, `chat_privado`) |
| Trocou de plano | — | `select_item` |
| Clicou para assinar | `InitiateCheckout` com o valor do plano | `begin_checkout` com o valor do plano |
| Pagou em dólar ou euro e chegou em `/obrigado/` | `Purchase` com o valor e a moeda do plano | `purchase` com o valor e a moeda do plano |
| Clicou em pedir personalizado | `Contact` | `generate_lead` |

No GA4, `begin_checkout` e `generate_lead` são eventos principais (conversões). O GA4 também
mede sozinho a rolagem e os cliques para outros sites.

Dentro do Instagram/Facebook e no computador, o Telegram abre na mesma aba: por isso os links
que mandam evento para a Meta esperam 0,3 s antes de sair. No navegador do celular eles seguem
na hora, para o app do Telegram abrir direto.

A compra acontece no checkout da Unico Pag. Lá o mesmo pixel está cadastrado na loja
(Integrações → Pixels, "Mundo de Sophya"): início do checkout, dados de pagamento e compra paga.
Ele vale para todos os produtos da loja (os produtos da Sophya são criados aos montes, então uma
lista fixa ficaria desatualizada); vendas de outros produtos da loja também vão para ele.

## Rastreio (FingerprintJS)

`public/exclusivo/rastreio.js` identifica o visitante (FingerprintJS, `fp.min.js`, v5 MIT) e guarda
a origem da visita (utm_*, fbclid, gclid, ttclid). Os eventos vão para `window.dataLayer` com
`visitor_id`: `visitante`, `clique_link` e `begin_checkout`. A bio carrega o mesmo arquivo de
`https://meuexclusivo.mundodesophya.com/rastreio.js`, então publique o Worker antes da bio.

O Meta Pixel não fica neste arquivo: a página e a bio leem o `visitor_id` com `Rastreio.dados()` e
mandam como `external_id`. Por isso a bio carrega o `rastreio.js` antes do Pixel, sem `defer`.

Antifraude: a Fingerprint Pro (chave em `ofertas.js` → `antifraude`) só identifica no clique em assinar.
A Fingerprint Pro não pode rodar no checkout: a análise de segurança da Unico Pag recusa `fpjscdn.net`.

Para atualizar a biblioteca: `npm pack @fingerprintjs/fingerprintjs` e copie `dist/fp.umd.min.js`
para `public/exclusivo/fp.min.js`.

## Publicar de uma máquina comum

```bash
npx wrangler deploy
```

Depois da primeira publicação com o painel, crie o secret da senha (pede a senha no terminal):

```bash
npx wrangler secret put ADMIN_SENHA
```

## Publicar de uma sessão do Claude na nuvem

Nessas sessões o token da Cloudflare fica salvo no ambiente e o proxy o injeta nas chamadas
a api.cloudflare.com. O upload de assets do wrangler é recusado ali (401), então os arquivos
vão embutidos no script. Use `proxy-injected` no lugar do token.

Worker (meuexclusivo):

```bash
node scripts/build-inline.mjs public dist/worker.mjs '{"bio":"/bio","meuexclusivo":"/exclusivo"}' --dinamico
```

```bash
CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false npx wrangler@4 deploy -c wrangler.inline.jsonc
```

Para voltar o Worker a uma versão anterior: Cloudflare → Workers & Pages → `mundodesophia` →
Deployments → Rollback (a última versão sem o painel é `7a0840c8-6488-444b-8d9d-51b3ab262a38`).
Voltar o código não apaga o que foi salvo no painel.
A versão de antes do visual escuro da página antiga (30/11) é `d84bd9ad-9123-4fbe-b257-f50c6cdd0412`.
A versão de antes da raspadinha (30/11) é `bbb81eee-6627-43cc-a6e8-3deb5970394b`.

`--dinamico` liga o painel; sem ele o Worker sai sem `/admin`. Versão de teste: o mesmo build,
com `-c wrangler.teste.jsonc` no deploy. A senha de cada Worker vai uma vez, lida de um arquivo
(nunca na linha de comando):

```bash
CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false npx wrangler@4 secret put ADMIN_SENHA -c wrangler.inline.jsonc < arquivo-com-a-senha
```

Bio (Pages `sophya-bio`, ramo de produção `main`):

```bash
node scripts/build-inline.mjs public/bio dist/bio/_worker.js '{}' /index.html
```

```bash
curl -sS -X POST "https://api.cloudflare.com/client/v4/accounts/085790afcfc10c94ad8b1ea442e0a52d/pages/projects/sophya-bio/deployments" --form-string 'manifest={}' --form-string 'branch=main' -F "_worker.js=@dist/bio/_worker.js;filename=_worker.js;type=application/javascript"
```

Para voltar a bio a uma versão anterior: Cloudflare → Pages → `sophya-bio` → Deployments → Rollback.
A bio de antes de ter um endereço por rede (30/11) é o deployment `721b8e27-2f16-46af-b1d8-4b9fb78c2cac`.

## Checkout (Unico Pag)

Os planos usam o produto "Assinatura Digital" na Unico Pag, uma oferta por plano:

| Plano | Oferta |
| --- | --- |
| Mensal | https://pay.unicopag.com.br/9vojh2ujyf |
| Trimestral | https://pay.unicopag.com.br/fwfaray9lc |
| Vitalício | https://pay.unicopag.com.br/m4w6jm378v |

O CSS e o script personalizados do checkout valem para a loja inteira, que também atende outros
produtos. Por isso o visual da página só entra nessas três ofertas:

- `checkout/script.html` é o "Script personalizado": põe `ms-sophya` e `ms-<plano>` no `<html>`
  quando o endereço é de uma das ofertas.
- `checkout/sophya.css` fica no fim do "CSS personalizado", depois do CSS que a loja já usa.
  Toda regra começa com `html.ms-sophya`, então as outras ofertas não mudam.

Plano novo: acrescente a oferta em `planos` no script e uma linha `.ms-<plano> … ::before` com o
resumo do plano no CSS. O painel recusa CSS com mais de 50.000 caracteres e scripts com
`function (`, `fetch` ou `innerHTML`.

## Integração com a Meta (app.mundodesophya.com)

O app de atendimento do Instagram e do Messenger roda num Worker separado, `sophya-app`, com
domínio próprio app.mundodesophya.com. Ele recebe os webhooks da Meta, guarda as mensagens e os
comentários no banco D1 `sophya-conversas` (apagados depois de `RETENCAO_DIAS`) e serve as páginas
que o painel da Meta pede.

| O quê | Onde |
| --- | --- |
| Configuração (domínio, banco, textos públicos, rotina diária) | `integracao-meta/wrangler.jsonc` |
| Webhook, callbacks de exclusão e desautorização, rotas | `integracao-meta/src/index.js` |
| Páginas: início, `/privacidade`, `/termos`, `/exclusao-de-dados` | `integracao-meta/src/paginas.js` |
| Tabelas do banco | `integracao-meta/schema.sql` |
| Testes | `node --test integracao-meta/test/` |

Segredos (`META_APP_SECRET`, `META_VERIFY_TOKEN` e, depois, `META_PAGE_TOKEN`) ficam só como
secrets do Worker, nunca no repositório. O passo a passo do painel da Meta, com o que colar em cada
campo, está em [CRIAR-APP-META.md](CRIAR-APP-META.md).

Primeira vez: crie o banco, copie o `database_id` para o lugar de `PREENCHER` em
`integracao-meta/wrangler.jsonc` e crie as tabelas. Os comandos abaixo são os de uma sessão do
Claude na nuvem; numa máquina comum, tire o `CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false`
do começo. O `-c integracao-meta/wrangler.jsonc` é obrigatório: sem ele o wrangler usa o
`wrangler.jsonc` da raiz (Worker `mundodesophia`) e pode gravar a ligação com o banco nele.

```bash
CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false npx wrangler@4 d1 create sophya-conversas -c integracao-meta/wrangler.jsonc
```

```bash
CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false npx wrangler@4 d1 execute sophya-conversas --remote --file integracao-meta/schema.sql -c integracao-meta/wrangler.jsonc
```

Publicar de uma sessão do Claude na nuvem (o Worker não tem assets, então o deploy direto funciona):

```bash
CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false npx wrangler@4 deploy -c integracao-meta/wrangler.jsonc
```

De uma máquina comum: `npx wrangler deploy -c integracao-meta/wrangler.jsonc`.
