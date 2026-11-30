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
