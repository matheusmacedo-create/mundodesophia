# Como as páginas são publicadas

| Endereço | Onde roda | Vem de |
| --- | --- | --- |
| meuexclusivo.mundodesophya.com | Worker `mundodesophia` (domínio próprio do Worker) | `public/exclusivo/` |
| bio.mundodesophya.com | Projeto Pages `sophya-bio` | `public/bio/` |
| meularanjinha.mundodesophya.com | Projeto Pages `sophya-meularanjinha` ("Em breve" antigo, sem uso) | — |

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
  quando o endereço é de uma das ofertas, e monta a janela de escolha do pagamento (abaixo).
- `checkout/sophya.css` fica no fim do "CSS personalizado", depois do CSS que a loja já usa.
  Toda regra começa com `html.ms-sophya` (ou `.ms-…`, as janelas que só o script cria), então as
  outras ofertas não mudam. Vai para o painel sem comentários nem recuos, gerado com
  `python3 scripts/min-css.py checkout/sophya.css`. A primeira linha do CSS da loja carrega as fontes:
  `@import url("https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&family=Lato:wght@400;700;900&family=Caveat:wght@700&display=swap");`

Como fica o pagamento (visual da página Meu Exclusivo: creme, rosa e Lato):

1. A pessoa preenche WhatsApp, nome, e-mail e CPF. O botão "Continuar para o pagamento" só
   acende com os quatro preenchidos (isso é feito só no CSS). O formulário de pagamento da
   Unico Pag fica escondido.
2. Abre a janela "Como você prefere pagar?": PIX ou cartão, com o aviso sobre o alerta de
   segurança que os bancos mostram no Pix e no cartão.
3. PIX: o script marca PIX e aperta o "Finalizar" do checkout. A Unico Pag leva para a página
   do pedido (`/customer/<venda>`), que já tem QR, copia e cola, o botão "Abrir app do banco
   para pagar" (com a lista de bancos dela) e atualiza sozinha quando o pagamento cai.
4. Cartão: o próprio formulário do checkout vira a janela, só com número, validade e CVV
   (parcelas escondidas; vale o padrão da loja). O 3D Secure e o resultado são da Unico Pag:
   ela leva para a página do pedido com "pago" ou "recusado".

Configurações da loja que o fluxo usa (painel ou `personalizar_checkout`): parcelas padrão 1x;
aviso de confirmação 0 ms (com 5000, a Unico Pag segura 5 s o aviso "PIX emitido" antes de abrir o
QR); "abrir app do banco" ligado. O botão "Abrir app do banco para pagar" é da Unico Pag e só aparece
no Android, fora do navegador do Instagram/Facebook: no iPhone e no computador ela não mostra.

A página do pedido (`/customer/...`: QR do PIX, pago, recusado) fica com o visual escuro da loja.
Ela recebe o CSS da loja, mas não roda o "Script personalizado" nem o script da página de obrigado,
e não mostra o produto: só com CSS não há como separar Sophya de Promptoteca Hot (ambos R$ 19,90).
O visual dela está pronto em `checkout/sophya-pedido.css`, para quando a Sophya tiver uma loja só dela
na Unico Pag. (O script ainda grava `window.name = "ms-sophya"`, que ficou sem uso.)

O que a análise de segurança do painel recusa no script (testado): área de transferência,
`sessionStorage`, `document.referrer`, ler o valor dos campos, interceptar cliques
(`preventDefault`/`stopImmediatePropagation`), `MutationObserver`, endereços montados no código
(`img.src = …`, `a.href = …`) e regex com `\x..`/`\u....`. Também recusa `function (`, `fetch` e
`innerHTML`. Criar elementos, `textContent`, classes, `click()` e `setInterval` passam.

Plano novo: acrescente a oferta em `planos` no script e uma linha `.ms-<plano> … ::before` com o
resumo do plano no CSS. O painel recusa CSS com mais de 50.000 caracteres (hoje o CSS da loja
inteiro fica em cerca de 45.600).
