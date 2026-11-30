# Como as páginas são publicadas

| Endereço | Onde roda | Vem de |
| --- | --- | --- |
| meuexclusivo.mundodesophya.com | Worker `mundodesophia` (domínio próprio do Worker) | `public/exclusivo/` |
| bio.mundodesophya.com | Projeto Pages `sophya-bio` | `public/bio/` |
| meularanjinha.mundodesophya.com | Projeto Pages `sophya-meularanjinha` ("Em breve" antigo, sem uso) | — |
| app.mundodesophya.com | Worker `sophya-app` (domínio próprio do Worker) | `integracao-meta/` |

Conta Cloudflare: `085790afcfc10c94ad8b1ea442e0a52d` (zona mundodesophya.com).

Preços, planos, textos e links de pagamento da página ficam em `public/exclusivo/ofertas.js`.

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
| Bio: clicou no Telegram | `Lead` | `select_content` (link `telegram`) e `generate_lead` |
| Bio: clicou no Meu Exclusivo ou no Instagram | — | `select_content` (link `meuexclusivo` / `instagram`) |
| Viu os planos ou tocou numa prévia bloqueada | `ViewContent` | `view_item_list` |
| Tocou numa prévia | — | `select_content` (`previa_gratis` / `previa_bloqueada`) |
| Trocou de plano | — | `select_item` |
| Clicou para assinar | `InitiateCheckout` com o valor do plano | `begin_checkout` com o valor do plano |
| Clicou em pedir personalizado | `Contact` | `generate_lead` |
| Pagou de fora do Brasil e chegou em `/obrigado/` | `Purchase` com o valor em dólar | `purchase` com o valor em dólar |

No pagamento internacional, `InitiateCheckout` e `begin_checkout` levam o preço e a moeda de fora (USD).

No GA4, `begin_checkout` e `generate_lead` são eventos principais (conversões). O GA4 também
mede sozinho a rolagem e os cliques para outros sites.

Dentro do Instagram/Facebook e no computador, o Telegram abre na mesma aba: por isso os links
que mandam evento para a Meta esperam 0,3 s antes de sair. No navegador do celular eles seguem
na hora, para o app do Telegram abrir direto.

A compra acontece no checkout da Unico Pag. Lá o mesmo pixel está cadastrado na loja
(Integrações → Pixels, "Mundo de Sophya"): início do checkout, dados de pagamento e compra paga.
Ele vale para todos os produtos da loja (os produtos da Sophya são criados aos montes, então uma
lista fixa ficaria desatualizada); vendas de outros produtos da loja também vão para ele.

## Pagamento internacional (Stripe)

Quem abre a Meu Exclusivo fora do Brasil vê os preços em dólar e paga pelo link internacional de
cada plano. O Worker descobre o país pela conexão (Cloudflare) e marca no `<html data-pais="US">`.
Abaixo dos planos há um link para trocar ("Mora fora do Brasil? Pague em dólar" / "Está no Brasil?
Pague em reais com PIX"), e a escolha fica salva no navegador. Enquanto algum plano estiver sem link
internacional em `ofertas.js`, todo mundo vê o pagamento do Brasil, como antes.

Preços e links ficam em `public/exclusivo/ofertas.js`: `internacional` (moeda e o link do botão de
acesso) e `internacional: { preco, link }` em cada plano.

Links no Stripe (conta `acct_1TjMcXPf2pdHCTAv`, em USD, voltam para `/obrigado/`). Mensal e Trimestral são
assinaturas (cobram de novo sozinhas, `renova: true` em `ofertas.js`); o Vitalício é pagamento único:

| Plano | Preço | Payment Link |
| --- | --- | --- |
| Mensal | US$ 4,99 por mês | https://buy.stripe.com/bJe6oJc0P6VE3tWdt8e3e04 |
| Trimestral | US$ 9,99 a cada 3 meses | https://buy.stripe.com/6oUdRbgh57ZIggIbl0e3e05 |
| Vitalício | US$ 19,99, uma vez | https://buy.stripe.com/8x24gB0i72Fo6G84WCe3e03 |

Quem assina cancela no portal do cliente do Stripe (`internacional.cancelar`, entra com o e-mail da compra):
https://billing.stripe.com/p/login/eVq9AV6GvbbUe8AagWe3e00. O cancelamento vale no fim do período pago.
O link aparece no rodapé da página (só no pagamento de fora) e na página de obrigado. Quem cancela ou tem a
renovação recusada aparece no Stripe (Billing → Subscriptions): tire o acesso no Telegram de quem não está
mais ativo.

O link de um Payment Link não muda de preço: para mudar o preço, crie um link novo e troque em
`ofertas.js` (e desative o antigo no Stripe).

Para criar um link novo (Dashboard → Payment Links → New), um por plano:

1. Produto com o nome do plano e o preço em USD igual ao `preco` do plano: recorrente para os planos com
   `renova: true` (todo mês, ou a cada 3 meses), pagamento único para o Vitalício.
2. After payment → "Don't show confirmation page" → redirecionar para
   `https://meuexclusivo.mundodesophya.com/obrigado/?plano=<id do plano>&pedido={CHECKOUT_SESSION_ID}`
   (`mensal`, `trimestral` ou `vitalicio`).
3. Copie o link para o `link` do plano, com os parâmetros que a página preenche:
   `https://buy.stripe.com/XXXX?locale={idioma}&client_reference_id={visitante}`.
   O `client_reference_id` aparece no pagamento do Stripe com o `visitor_id` da visita.

A página `/obrigado/` (`public/exclusivo/obrigado/index.html`) confirma o pagamento e manda a pessoa
para o Telegram (`internacional.acesso`, `start=pago_<plano>`), onde ela informa o e-mail usado no
pagamento: confira no Stripe e libere o acesso. A compra vai para o Pixel e o GA4 uma vez por pedido,
só para pedidos reais (os de teste, `cs_test_…`, não contam).

Atenção: a lista de negócios proibidos do Stripe inclui conteúdo adulto
(https://stripe.com/legal/restricted-businesses). A página aceita link de qualquer processadora; basta
trocar o `link` dos planos e mandar o retorno para `/obrigado/?plano=<id>&pedido=<número do pedido>`.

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

## Publicar de uma sessão do Claude na nuvem

Nessas sessões o token da Cloudflare fica salvo no ambiente e o proxy o injeta nas chamadas
a api.cloudflare.com. O upload de assets do wrangler é recusado ali (401), então os arquivos
vão embutidos no script. Use `proxy-injected` no lugar do token.

Worker (meuexclusivo):

```bash
node scripts/build-inline.mjs public dist/worker.mjs '{"bio":"/bio","meuexclusivo":"/exclusivo"}'
```

```bash
CLOUDFLARE_API_TOKEN=proxy-injected WRANGLER_SEND_METRICS=false npx wrangler@4 deploy -c wrangler.inline.jsonc
```

Bio (Pages `sophya-bio`, ramo de produção `main`):

```bash
node scripts/build-inline.mjs public/bio dist/bio/_worker.js '{}' /index.html
```

```bash
curl -sS -X POST "https://api.cloudflare.com/client/v4/accounts/085790afcfc10c94ad8b1ea442e0a52d/pages/projects/sophya-bio/deployments" --form-string 'manifest={}' --form-string 'branch=main' -F "_worker.js=@dist/bio/_worker.js;filename=_worker.js;type=application/javascript"
```

Para voltar a bio a uma versão anterior: Cloudflare → Pages → `sophya-bio` → Deployments → Rollback.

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
