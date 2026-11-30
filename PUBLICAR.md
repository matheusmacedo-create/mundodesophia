# Como as páginas são publicadas

| Endereço | Onde roda | Vem de |
| --- | --- | --- |
| meuexclusivo.mundodesophya.com | Worker `mundodesophia` (domínio próprio do Worker) | `public/exclusivo/` |
| bio.mundodesophya.com | Projeto Pages `sophya-bio` | `public/bio/` |
| meularanjinha.mundodesophya.com | Projeto Pages `sophya-meularanjinha` ("Em breve" antigo, sem uso) | — |

Conta Cloudflare: `085790afcfc10c94ad8b1ea442e0a52d` (zona mundodesophya.com).

Preços, planos, textos e links de pagamento da página ficam em `public/exclusivo/ofertas.js`.

## Rastreio (FingerprintJS)

`public/exclusivo/rastreio.js` identifica o visitante (FingerprintJS, `fp.min.js`, v5 MIT) e guarda
a origem da visita (utm_*, fbclid, gclid, ttclid). Os eventos vão para `window.dataLayer` com
`visitor_id`: `visitante`, `clique_link` e `begin_checkout`. A bio carrega o mesmo arquivo de
`https://meuexclusivo.mundodesophya.com/rastreio.js`, então publique o Worker antes da bio.

O mesmo arquivo instala o Meta Pixel `1848243426381805` (conjunto "Mundo de Sophya", Unegocios):
PageView, Lead (clique para o Telegram) e InitiateCheckout (assinar), com `external_id` = `visitor_id`.

Antifraude: a Fingerprint Pro (chave em `ofertas.js` → `antifraude`) só identifica no clique em assinar.

No checkout da Unico Pag, o mesmo pixel está cadastrado na loja (Integrações → Pixels, "Mundo de Sophya"),
em todos os produtos da loja (os produtos da Sophya são criados aos montes, então uma lista fixa ficaria
desatualizada): início do checkout, dados de pagamento e compra paga. Vendas de outros produtos da loja também vão para ele.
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
