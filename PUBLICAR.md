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
  `precos` e `links` nela em `ofertas.js`; até lá a página fica em reais. Para conferir antes:
  `?moeda=usd` ou `?moeda=eur` no endereço (nesse modo o botão ainda leva ao checkout em reais).
  Fora do real, os textos de pagamento falam em cartão em vez de PIX, e os eventos da Meta e do
  GA4 saem com a moeda e o valor mostrados.
- **Stories**: tocar na foto de perfil abre os stories, para qualquer visitante.
- **Aba Chat privado**: quarta aba do feed, com uma conversa de exemplo que aparece aos poucos e o
  aviso "O chat é só para assinantes", cujo botão abre os planos. Uma mensagem com `img` vira um
  vídeo bloqueado (desfocado), com o texto como legenda.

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

- Em reais só. Embaixo do botão fica "Prefere pagar no cartão?", que leva ao checkout da Unico Pag
  no modo cartão (`?cartao=1`, veja "Checkout (Unico Pag)").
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
A versão de antes do modo cartão com 3D Secure (30/11) é `ab435e67-0c02-489d-979d-92d6db9336d1`.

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

A loja da Unico Pag é só da Sophya (o Promptoteca Hot saiu em 30/11/2026), então o CSS e o script
personalizados valem para todas as ofertas, inclusive as "Assinatura mensal - Mundo de Sophya".

- `checkout/script.html` é o "Script personalizado": põe `ms-sophya` no `<html>` em toda oferta,
  `ms-<plano>` nas três da tabela acima, e monta a janela de escolha do pagamento (abaixo).
- `checkout/sophya.css` é o "CSS personalizado" inteiro, depois da linha do `@import` das fontes:
  `@import url("https://fonts.googleapis.com/css2?family=Lato:wght@400;700;900&family=Caveat:wght@700&display=swap");`
  Vai para o painel gerado com `python3 scripts/min-css.py checkout/sophya.css` (sem comentários nem
  recuos). As regras do checkout usam `html.ms-sophya`; as da página do pedido usam só `html`.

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
   (parcelas escondidas; vale o padrão da loja). O 3D Secure e o resultado são da Unico Pag
   (abaixo).

### Modo cartão (`?cartao=1`): só os dados do cartão e a confirmação do banco

É para onde vai o "Prefere pagar no cartão?" da Meu Exclusivo. A página do checkout mostra só o CPF
do titular e os dados do cartão (número, validade e CVV), sem janela; ao tocar em Finalizar vem a
confirmação do banco (3D Secure) e, aprovado, a pessoa volta para a Meu Exclusivo com o acesso.

- **Caminho**: o link vai para `/api/pix/cartao?plano=<id>` no Worker (`src/pix.js`), que cria um
  cadastro de comprador só daquela visita no checkout da Unico Pag (o mesmo endpoint que o checkout
  usa para salvar o comprador, `POST https://api.unicopag.com.br/api/api/checkout/customers`) e
  redireciona para `https://pay.unicopag.com.br/<oferta>?ch=<cadastro>&cartao=1`. Com `?ch=`, o
  próprio checkout já abre com nome, e-mail e WhatsApp preenchidos, e o CSS esconde esses campos.
- **Comprador**: "Cliente Mundo de Sophya", `compras+<aleatório>@mundodesophya.com` (cai na caixa
  `compras@`, onde chegam os e-mails da Unico Pag dessas vendas) e `11000000000` (número que não
  existe). Os secrets `UNICO_CLIENTE_NOME` e `UNICO_CLIENTE_FONE` trocam nome e telefone.
- **Por que um cadastro por visita**: o checkout grava no cadastro o CPF digitado. Com um cadastro
  fixo para todos (testado), o próximo comprador abriria o checkout com o CPF do anterior. Cada
  visita cria uma linha "Cliente Mundo de Sophya" nos abandonos da loja; no máximo 10 por IP a cada
  10 minutos (acima disso, ou se a Unico Pag falhar, o Worker manda para `?cartao=1` sem `ch`, e o
  checkout mostra os campos de nome, e-mail e WhatsApp, que aí ficam vazios).
- **Por que não pelo script**: a análise de segurança do painel recusa script que escreve nos campos
  ("lê campos do formulário de pagamento", testado em 30/11). O script do checkout só põe as classes
  e marca o cartão.
- **CPF**: o checkout da Unico Pag recusa qualquer compra sem CPF/CNPJ, mesmo com "CPF opcional"
  ligado na loja (o layout novo confere `lead.cpf` antes de enviar). Por isso o modo cartão pede o
  CPF do titular.
- **3D Secure**: a loja passa o cartão na Cielo com 3DS (`three_ds.provider = cielo`, script da
  Braspag). Enquanto a confirmação do banco ou a verificação de robô está aberta, o script põe
  `ms-3ds` no `<html>` e a janela do cartão (fluxo normal) sai da frente. A janela do cartão fica
  dentro de `.uc-col--form` (z-index 4 da Unico Pag), então os avisos e o 3DS já ficam por cima dela.
- **"Pagamento Realizado!" parado**: com o tempo do aviso em 0 ms (necessário para o PIX), o aviso de
  cartão aprovado da Unico Pag não fecha sozinho nem leva à página de obrigado. O script fecha esse
  aviso 1,2 s depois de abrir (um toque fora dele), o que dispara a ida para a página de obrigado.
- **Avisos no modo cartão**: sem o botão "Pagar com Pix" do aviso de recusa (o PIX sem dados é o da
  Meu Exclusivo) e, no aprovado, sem "enviados por e-mail".

### Página de obrigado

`pagina_obrigado` da loja = `https://meuexclusivo.mundodesophya.com/`. A Unico Pag manda para lá
depois do pagamento com `?transaction_reference=<venda>` (e os parâmetros que o checkout tinha).
A página tira esses parâmetros do endereço logo no começo, antes do Pixel e do GA4 (inclusive o `ch`,
que abre os dados do comprador na Unico Pag), pergunta ao Worker (`/api/pix/venda?h=<venda>`, em
`src/pix.js`, que confere em `GET /transactions/{hash}`) e, paga, mostra "Pagamento confirmado" com
o mesmo botão de acesso do PIX direto (`ACESSO_LINK` / `https://telegram.me/mundodesophya_bot?start=pago_<venda>`).
Em análise, confere a cada 5 s; recusada, avisa que nada foi cobrado. Vale para toda venda da loja
(cartão, e o PIX do checkout quando a Unico Pag redireciona). A compra para a Meta continua saindo
do pixel da loja na Unico Pag; a página manda só a do GA4 e a do dataLayer.

Configurações da loja que o fluxo usa (painel ou `personalizar_checkout`): página de obrigado
`https://meuexclusivo.mundodesophya.com/`; parcelas padrão 1x; aviso de confirmação 0 ms (com 5000, a Unico Pag segura 5 s o aviso "PIX emitido" antes de abrir o
QR); "abrir app do banco" ligado. O botão "Abrir app do banco para pagar" é da Unico Pag e só aparece
no Android, fora do navegador do Instagram/Facebook: no iPhone e no computador ela não mostra.

A página do pedido (`/customer/...`: QR do PIX, pago, recusado) não roda script nenhum, só recebe o
CSS da loja; por isso as regras dela valem para a loja inteira. A fonte Caveat do título não carrega
ali (o `@import` não chega nessa página), então o "Mundo de Sophya" do topo sai na fonte reserva.

O que a análise de segurança do painel recusa no script (testado): área de transferência,
`sessionStorage`, `document.referrer`, ler ou escrever o valor dos campos, interceptar cliques
(`preventDefault`/`stopImmediatePropagation`), `MutationObserver`, endereços montados no código
(`img.src = …`, `a.href = …`) e regex com `\x..`/`\u....`. Também recusa `function (`, `fetch` e
`innerHTML`. Criar elementos, `textContent`, classes, `click()` e `setInterval` passam.

Plano novo: acrescente a oferta em `planos` no script e uma linha `.ms-<plano> … ::before` com o
resumo do plano no CSS. O painel recusa CSS com mais de 50.000 caracteres (hoje o CSS da loja
inteiro fica em cerca de 36.700).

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
