# Como criar o app da Meta (Instagram e Messenger)

Roteiro para criar, no painel da Meta, o app que recebe as DMs e os comentários do Instagram
@sophia.coutinhofsp e as mensagens da Página no Facebook. Quem recebe tudo é o Worker
`sophya-app`, em https://app.mundodesophya.com (código em `integracao-meta/`, publicação em
[PUBLICAR.md](PUBLICAR.md)).

Não existe API para criar o app, escolher as permissões, gravar o vídeo, verificar a empresa nem
enviar para revisão: tudo isso é feito à mão no painel. O Claude cuida da parte da Cloudflare
(banco, publicação do Worker e token de verificação).

> Este roteiro vem de uma pesquisa feita em 30/11/2026 sem acesso direto às páginas da Meta (só
> resumos de busca). O painel pode aparecer em inglês ou em português e os menus mudam de lugar.
> Quando a tela for diferente, siga o sentido do passo. Onde a pesquisa ficou com dúvida, o texto
> diz "se aparecer X, escolha Y".

## Caminho escolhido: login do Facebook

| | Login do Facebook (escolhido) | Login do Instagram |
| --- | --- | --- |
| Apps | 1 app para Messenger e Instagram | 2 apps (a Meta não deixa juntar os dois logins no mesmo app) |
| Token | 1 token da Página responde Messenger e DM do Instagram | token da Página + token do Instagram (renovar a cada 60 dias) |
| Exige | Instagram ligado à Página do Facebook | nada de Página |
| Segredo que assina os webhooks | só a Chave secreta do app | não documentado (talvez o segredo do app do Instagram) |

## Ordem das etapas

| Etapa | Quem faz | Seção |
| --- | --- | --- |
| Preparar Instagram, Página e Business | dono | 1 |
| Decidir quem é o controlador dos dados e passar os dados públicos ao Claude | só o dono | 1 |
| Criar o banco, publicar o Worker (as páginas já funcionam sem os segredos) e gravar o token de verificação | Claude | 3 |
| Conferir que as páginas abrem para o robô da Meta | dono e Claude | 2 |
| Criar o app e preencher as configurações | dono | 2 |
| Gravar a Chave secreta do app no Worker | dono | 4 |
| Configurar os webhooks e publicar o app | dono | 3 |
| Escolher as permissões e escrever os textos da revisão | dono | 5 |
| Gravar os vídeos, conferir a lista e enviar para revisão | dono | 6 |
| Tokens, inscrição da Página e ligar as respostas | dono e Claude | 8 |

---

## 1. Antes de começar

| O quê | Onde conferir ou fazer |
| --- | --- |
| @sophia.coutinhofsp é conta profissional (Criador de conteúdo ou Empresa) | Instagram → Configurações → Tipo de conta e ferramentas |
| O Instagram está ligado à Página "Mundodesophya" | Na Página: Configurações → Contas vinculadas → Instagram. Se não achar: Meta Business Suite → Configurações → Contas do Instagram |
| A conta do Instagram é pública | Instagram → Configurações → Privacidade da conta → "Conta privada" desligada (conta privada não gera aviso de comentário) |
| O Instagram deixa ferramentas lerem as DMs | Instagram → Configurações → Mensagens e respostas ao story → Controles de mensagens → Ferramentas conectadas → **Permitir acesso às mensagens** (ligado) |
| Quem vai criar o app | Um perfil pessoal do Facebook que seja administrador da Página (com permissão de moderar e de responder mensagens) e administrador do Business. Ative a autenticação em dois fatores nele |
| Conta de desenvolvedor | Com esse perfil, entre em developers.facebook.com e clique em Começar (Get started) |

**Qual Business Manager usar.** Use o portfólio empresarial que é **dono** da Página e do
Instagram. Para descobrir: business.facebook.com → Configurações → Contas → Páginas (e Contas do
Instagram); os nomes desses menus podem variar. Se a Página aparecer lá como sua, é esse. A
recomendação é o **Sophya.ia**, se for ele o dono; se o dono for outro (por exemplo, o
Unegocios), use o dono.

**Verificação da empresa.** Para responder pessoas que não têm função no app (as seguidoras de
verdade) e para receber comentários do Instagram, o app precisa de "Acesso avançado", e a Meta só
dá Acesso avançado a apps ligados a um Business **verificado**. Só um administrador do Business
consegue concluir a verificação: em business.facebook.com, procure em Configurações algo como
Central de segurança → Verificação da empresa (o caminho não foi confirmado e pode variar). A
Meta pede os dados oficiais da empresa e documentos que os comprovem (o painel lista os aceitos). Comece cedo: pode levar dias. Se o Business já estiver verificado,
pule este passo.

Atenção: depois que um app que exige verificação é enviado para revisão, a Meta passa a marcar
**todos** os apps desse perfil como exigindo verificação.

**Quem é o controlador dos dados (decisão só do dono, obrigatória antes da revisão).** Hoje a
Política de Privacidade diz só que o responsável é "Mundo de Sophya", que é uma marca. Pela LGPD,
o controlador é uma pessoa física ou uma empresa, com nome e contato; e a Meta exige que a política
seja do próprio desenvolvedor do app. Decida:

1. Quem é o controlador: a Sophia como pessoa física ou a empresa dona do Business que vai ser dono
   do app. De preferência, o mesmo nome que aparece no Business verificado.
2. Passe ao Claude, para ele gravar em `integracao-meta/wrangler.jsonc`:
   - `CONTROLADOR_NOME`: nome civil completo ou razão social;
   - `CONTROLADOR_DOC`: CPF ou CNPJ, só se você quiser publicar (para empresa, o CNPJ é o normal);
   - `CONTATO_EMAIL`: um e-mail que alguém leia sempre. Sem ele, o único canal da política é a DM.
3. Diga também se a empresa se enquadra como agente de pequeno porte (Res. CD/ANPD nº 2/2022) ou
   quem será o encarregado de dados: a política hoje oferece só um canal de contato, sem nome de
   encarregado.

Esses valores ficam **públicos** no repositório e nas páginas do app. O Claude não preenche nada por
conta própria: enquanto faltar, o app não deve ser enviado para revisão.

## 2. Criar o app

1. Entre em developers.facebook.com/apps/creation/ (ou Meus apps → Criar app).
2. **Detalhes do app**
   - Nome do app: `Atendimento Mundo de Sophya`. Não use Instagram, Insta, Facebook, FB, Meta,
     Messenger nem WhatsApp no nome: a Meta recusa nomes com as marcas dela.
   - E-mail de contato: um e-mail da empresa que alguém leia sempre (os avisos da revisão chegam
     nele). Este campo do painel não vai para o repositório. Já o e-mail da Política de Privacidade
     é outro passo (`CONTATO_EMAIL`, seção 1) e fica público.
3. **Casos de uso**
   - Marque **Engage with customers on Messenger from Meta** (em português, algo como "Interagir
     com clientes no Messenger da Meta").
   - Se o painel deixar marcar junto, marque também **Manage messaging & content on Instagram**
     ("Gerenciar mensagens e conteúdo no Instagram"). Casos de uso que não combinam ficam cinza.
   - Se aparecer a escolha entre "API setup with Instagram login" e "API setup with Facebook
     login", escolha **API setup with Facebook login**.
   - Se aparecer uma opção nova chamada "Unified Login", não escolha: avise o Claude antes.
   - Se o fluxo pedir um tipo de app, escolha **Other** (Outro) e depois **Business** (Empresa).
   - Caso de uso não pode ser removido depois. Na dúvida, pare e pergunte.
4. **Portfólio empresarial**: escolha o Business da seção 1.
5. **Requisitos** e **Visão geral**: confira e clique em **Go to dashboard** (Ir para o painel).

### Configurações do app → Básico (App settings → Basic)

| Campo no painel | O que colar ou escolher |
| --- | --- |
| Nome de exibição (Display name) | `Atendimento Mundo de Sophya` |
| Domínios do app (App domains) | `app.mundodesophya.com` |
| E-mail de contato (Contact email) | o e-mail da empresa |
| URL da Política de Privacidade | `https://app.mundodesophya.com/privacidade` |
| URL dos Termos de Serviço | `https://app.mundodesophya.com/termos` |
| Exclusão de dados do usuário (User data deletion) | escolha a opção de **callback** (na documentação, "Data Deletion Request URL"; na tela pode aparecer como "Data deletion callback URL" ou "URL de retorno de chamada para exclusão de dados") e cole `https://app.mundodesophya.com/meta/exclusao` |
| Se o painel pedir a URL de **instruções** de exclusão ("Data Deletion Instructions URL") | `https://app.mundodesophya.com/exclusao-de-dados` |
| Ícone do app (1024 x 1024) | veja abaixo |
| Categoria | a lista exata não foi confirmada: se aparecer **Business and pages** (Empresas e páginas), escolha; senão, a mais próxima de mensagens ou atendimento |
| + Adicionar plataforma → Site → URL do site | `https://app.mundodesophya.com/` |

Clique em **Salvar alterações** no fim da página.

### Login do Facebook para Empresas → Configurações

Se esse item aparecer no menu lateral (Facebook Login for Business → Settings):

| Campo no painel | O que colar |
| --- | --- |
| URL de retorno de chamada para cancelar autorização (Deauthorize callback URL) | `https://app.mundodesophya.com/meta/desautorizar` |
| Solicitações de exclusão de dados (se aparecer aqui também) | `https://app.mundodesophya.com/meta/exclusao` |
| URIs de redirecionamento do OAuth válidos | deixe vazio (o Worker não tem tela de login) |

As páginas de privacidade, termos e exclusão só respondem depois que o Claude publicar o Worker.
Por isso ele publica **antes** desta seção (veja a ordem das etapas): as páginas não dependem dos
segredos.

### Conferir que a Meta consegue abrir as páginas

Antes de salvar as URLs, abra o **Depurador de Compartilhamento** (developers.facebook.com/tools/debug/),
cole uma por vez `https://app.mundodesophya.com/privacidade`, `/termos` e `/exclusao-de-dados` e
clique em Depurar. Cada uma precisa carregar, sem erro e sem página de desafio. Peça também ao
Claude: "confere se o Bot Fight Mode e as regras de WAF da zona mundodesophya.com deixam o robô da
Meta (facebookexternalhit) abrir app.mundodesophya.com".

### Ícone do app

A Meta aceita PNG, JPG ou GIF, de 512 x 512 a 1024 x 1024, com menos de 5 MB. Use algo neutro: a
equipe de revisão vê o ícone. O mais seguro é o "S" das páginas do app, nas cores da bio
(`dist/` não vai para o git; o Claude pode gerar e mandar o arquivo):

```bash
mkdir -p dist && convert -size 1024x1024 radial-gradient:'#f4e1d6-#d9a48c' -gravity center -fill white -font DejaVu-Sans-Bold -pointsize 620 -annotate +0+10 S dist/icone-app.png
```

Se der erro de fonte, tire `-font DejaVu-Sans-Bold`. Também dá para usar a foto da bio
(`public/bio/img/avatar.jpg`) redimensionada, mas ela tem só 400 x 400 (abaixo do mínimo), então
fica ampliada e um pouco borrada, e é uma foto pessoal:

```bash
mkdir -p dist && convert public/bio/img/avatar.jpg -resize 1024x1024 dist/icone-app.jpg
```

### Funções do app (contas de teste)

Até a revisão aprovar, o app só funciona com quem tem função nele. Em **Funções do app → Funções
→ Adicionar pessoas**, adicione como **Testador** o perfil do Facebook de quem vai fazer os testes e
o vídeo. A pessoa aceita o convite em developers.facebook.com (ela também precisa ativar a conta
de desenvolvedor).

## 3. Webhooks

Webhook é o aviso que a Meta manda para o Worker a cada mensagem ou comentário.

**Antes de começar, peça ao Claude** (se ainda não pediu): "publica o sophya-app e grava o token de
verificação". Ele cria o banco, publica o Worker, gera um texto aleatório, grava esse texto como
secret `META_VERIFY_TOKEN` no Worker e te passa o valor aqui na conversa (o valor nunca vai para o
repositório). Grave também a Chave secreta do app (seção 4) **antes** de clicar em "Verificar e
salvar". O Worker só aceita a verificação com os dois gravados: sem a chave, ele responde erro 503 e
o painel recusa a URL, de propósito, porque sem ela todo aviso da Meta seria recusado depois.

### 3.1 URL e token

No painel do app, no caso de uso do Messenger, procure **Configurar webhooks** (ou, no menu lateral,
Webhooks / Messenger → Configurações da API do Messenger). Esses nomes não foram confirmados e podem
variar: procure a tela que pede "Callback URL" e "Verify token".

| Campo no painel | O que colar |
| --- | --- |
| URL de retorno de chamada (Callback URL) | `https://app.mundodesophya.com/webhook` |
| Verificar token (Verify token) | o valor que o Claude passar |

Clique em **Verificar e salvar**. Use a mesma URL e o mesmo token no objeto Instagram, se o
painel pedir de novo.

### 3.2 Campos a assinar

Assine só o que vamos usar (menos dados guardados, menos coisa para explicar na revisão):

| Objeto | Campo | Para quê |
| --- | --- | --- |
| Page (Página) | `messages` | mensagens recebidas no Messenger |
| Page (Página) | `messaging_postbacks` | toques em botões da conversa (Começar, menu, botões) |
| Instagram | `messages` | DMs recebidas (as enviadas pela própria conta também chegam aqui; o Worker sabe separar) |
| Instagram | `messaging_postbacks` | toques em botões e nas perguntas prontas da DM |
| Instagram | `comments` | comentários nos posts. Só chega depois do Acesso avançado de `instagram_manage_comments` |

Não precisa assinar `message_echoes`, `message_reads`, `messaging_seen` nem as reações. O campo
`feed` (comentários nos posts da Página do Facebook) o Worker já entende, mas responder a eles pede
outras permissões: deixe para depois.

### 3.3 Ligar a Página ao app

Os campos acima valem para o app; a Página também precisa "instalar" o app. Isso usa o token da
Página e está na seção 8 (8.1 e 8.2). Dá para fazer já, para os testes e para o vídeo.

### 3.4 Publicar o app

A Meta só entrega webhooks do Instagram com o app publicado. No menu lateral: **Publicar**
(Publish) → confira os casos de uso e os requisitos → **Publicar**. O painel só deixa publicar
com ícone, categoria, Política de Privacidade e exclusão de dados preenchidos.

Publicado sem revisão, o app fica com **Acesso padrão**: funciona só com os ativos do próprio
Business e com quem tem função no app (administradores, desenvolvedores, testadores).

### 3.5 Teste

Da conta de teste, mande uma mensagem para a Página no Messenger e uma DM para
@sophia.coutinhofsp com um texto fácil de achar (por exemplo, `teste 3.5 abacaxi`). Depois peça ao
Claude: "confere se a mensagem `teste 3.5 abacaxi` chegou no sophya-app". Ele confere só as
contagens por canal e tipo e procura esse texto exato, sem ler as outras mensagens do banco.

- Se a DM do Instagram não chegar, a conta do Instagram de teste talvez precise estar ligada ao
  perfil do Facebook que é Testador (Central de Contas).
- Vale testar também de uma conta **sem** função no app. A documentação da Meta se contradiz: uma
  página diz que um app só para a própria Página não precisa de revisão; outra diz que, sem Acesso
  avançado, só chegam mensagens de quem tem função. Se a mensagem da conta comum chegar, conte ao
  Claude: pode ser que a revisão só seja necessária para os comentários.

## 4. Guardar a Chave secreta do app (App Secret)

Ela fica em **Configurações do app → Básico → Chave secreta do app → Mostrar** (o Facebook pede
a senha). O Worker usa essa chave para conferir que cada aviso veio mesmo da Meta.

**Não cole a chave no chat, em arquivo nem no GitHub.** Grave direto como secret do Worker, de um
destes jeitos:

- **Painel da Cloudflare:** Workers & Pages → `sophya-app` → Settings → Variables and Secrets →
  Add → Type: **Secret** → Variable name: `META_APP_SECRET` → Value: cole a chave → Deploy (ou
  Save). O Worker precisa ter sido publicado uma vez antes.
- **Terminal da sua máquina,** na pasta do projeto (o comando pede a chave e você cola):

```bash
npx wrangler secret put META_APP_SECRET -c integracao-meta/wrangler.jsonc
```

Se um dia você clicar em **Redefinir** a chave no painel da Meta, grave a nova no Worker na hora:
com a chave antiga, o Worker recusa os avisos (erro 401) e a Meta pode desligar o webhook.

| Secret do Worker | O que é | Quem grava |
| --- | --- | --- |
| `META_APP_SECRET` | Chave secreta do app | dono |
| `META_VERIFY_TOKEN` | texto aleatório colado no campo "Verificar token" dos webhooks | Claude |
| `META_PAGE_TOKEN` | token da Página (seção 8) | dono |
| `META_IG_APP_SECRET` | só no caminho "login do Instagram" (não usado aqui): Instagram → Configuração da API com login do Instagram → Configurações do login comercial | dono, se um dia precisar |
| `META_IG_TOKEN` | só no caminho "login do Instagram" (não usado aqui) | dono, se um dia precisar |

## 5. Permissões a pedir

Onde: no painel, **Casos de uso** → Messenger → **Personalizar** → **Permissões e recursos** (nomes
não confirmados; podem variar).
As obrigatórias já vêm; clique em **Adicionar** nas opcionais da tabela. Depois, em **Revisão do
app** (App Review), peça **Acesso avançado** para cada uma que a tabela indicar. Se
`instagram_manage_comments` não aparecer no caso de uso do Messenger, ela fica no caso de uso do
Instagram (com "Facebook login").

Não peça nada além disto: pedir permissão que o app não usa é o motivo de recusa mais comum, e
cada permissão pedida exige um vídeo. A única exceção possível é `ads_read`, explicada logo abaixo
da tabela.

| Permissão | Para que serve | Acesso avançado? | Texto |
| --- | --- | --- | --- |
| `pages_messaging` | receber e responder as mensagens da Página no Messenger | sim | [5.1](#51-pages_messaging) |
| `pages_manage_metadata` | inscrever a Página nos webhooks do app | sim | [5.2](#52-pages_manage_metadata) |
| `pages_show_list` | ver e escolher a Página ao conectar (e pegar o token dela) | sim | [5.3](#53-pages_show_list) |
| `business_management` | dependência: a Página e o Instagram pertencem ao Business | sim | [5.4](#54-business_management) |
| `public_profile` | padrão de todo login | normalmente já vem aprovada | [5.5](#55-public_profile) |
| `instagram_basic` | ler o ID e o @ da conta do Instagram ligada à Página | sim | [5.6](#56-instagram_basic) |
| `instagram_manage_messages` | receber e responder as DMs do Instagram | sim | [5.7](#57-instagram_manage_messages) |
| `instagram_manage_comments` | receber e responder os comentários dos posts | sim | [5.8](#58-instagram_manage_comments) |
| `pages_read_engagement` | dependência para ler e responder os comentários do Instagram | sim | [5.9](#59-pages_read_engagement) |
| `ads_read` | **só se** a cena 7 der erro de permissão (veja abaixo) | sim | [5.10](#510-ads_read-só-se-a-cena-7-pedir) |

**Talvez seja preciso `ads_read`.** Segundo a documentação, responder comentários do Instagram
(`POST <ID_DO_COMENTARIO>/replies`) exige também `ads_read` ou `ads_management` quando o papel de
quem gera o token na Página vem do Business Manager, e não de um papel direto na Página. É o caso
de quem administra pela empresa. Teste a cena 7 (seção 6) antes de enviar. Se der erro de
permissão, escolha uma saída:

- dar a essa pessoa um papel direto na Página (nas configurações da Página, em acesso ou funções) e
  testar de novo; ou
- acrescentar `ads_read` (o mínimo; não peça `ads_management`) ao pedido, com o texto
  [5.10](#510-ads_read-só-se-a-cena-7-pedir) e o trecho da cena 7 como vídeo.

**Não peça:** o recurso **Human Agent** (é só para atendente humano respondendo até 7 dias; nunca
para respostas automáticas; se vier marcado, não peça Acesso avançado dele),
`instagram_content_publish`, `instagram_manage_insights`, `pages_manage_engagement` e
`pages_read_user_content` (essas duas só se um dia formos responder comentários do Facebook).

### Texto geral (descrição do app e observações para o revisor)

```text
Atendimento Mundo de Sophya is the in-house customer-service tool of the content creator Sophia Coutinho, a virtual AI-generated persona managed by the Mundo de Sophya team (the accounts say so publicly). It serves only her own Facebook Page and her own Instagram professional account (@sophia.coutinhofsp), both owned by our business portfolio; it is not offered to other businesses. When someone sends a direct message to these accounts or comments on one of her posts, Meta notifies our webhook (https://app.mundodesophya.com/webhook). Our server stores the message for up to 90 days, replies within Meta's messaging windows and measures, in aggregate, which replies help. Replies may be generated automatically with AI, using a contracted AI service provider that processes the message text only to write the reply and does not use it to train models. The first automated reply in each conversation says that it is automated, the person can type "atendente" at any time to talk to a human from the team or "parar" to stop the replies, and replies never ask for passwords, payment details or documents. Replies answer questions and point people to Sophia's link page (https://bio.mundodesophya.com), which is also linked in her Instagram bio. That link page is her own page and also links to her 18+ subscription content hosted outside Meta (Telegram and her own site). The app never sends adult content, prices or those links directly; it only sends the link page. The app has no end-user interface; the testing instructions explain how each screencast was made. Privacy policy: https://app.mundodesophya.com/privacidade. Data deletion: https://app.mundodesophya.com/exclusao-de-dados.
```

Em português: o app é a ferramenta de atendimento da própria criadora Sophia Coutinho (uma personagem virtual criada com IA, administrada pela equipe do Mundo de Sophya, e as contas dizem isso publicamente), só para a
Página e o Instagram dela, que são do nosso Business. Recebe pelo webhook as DMs e os comentários,
guarda por até 90 dias, responde dentro dos prazos da Meta e mede, no conjunto, quais respostas
ajudam. As respostas podem ser automáticas, geradas com IA por um provedor contratado que usa o
texto só para escrever a resposta e não treina modelos com ele. A primeira avisa que é automática,
"atendente" chama alguém da equipe, "parar" encerra as respostas e nunca pedimos senha, pagamento
ou documentos. As respostas tiram dúvidas e indicam a página de links (bio.mundodesophya.com), que
também leva ao conteúdo de assinatura 18+ fora da Meta (Telegram e site próprio); o app nunca manda
conteúdo adulto, preços nem esses links diretamente. Não há tela para o usuário final; as
instruções de teste explicam como cada vídeo foi feito.

Sobre a página de links: o texto conta a verdade de propósito (seção 7, "Não minta nem esconda
nada"). Contar aumenta a chance de recusa; esconder e o revisor descobrir é pior, e pode punir a
conta. A decisão de enviar com esse risco é sua. Se antes do envio a bio ganhar um aviso de idade
na frente dos links 18+, troque "also links to her 18+ subscription content" por "also links,
behind an age notice, to her 18+ subscription content". Confira também se o Business dono da
Página e do Instagram é mesmo o portfólio ligado ao app ("both owned by our business portfolio").

Cada permissão precisa de um texto próprio (a Meta recusa texto copiado de uma para outra).

### 5.1 pages_messaging

```text
We use pages_messaging to receive and answer the Messenger conversations that people start with Sophia Coutinho's own Facebook Page. When someone writes to the Page, our webhook receives the message and our server sends the reply through the Send API (POST /{page-id}/messages, messaging_type RESPONSE), only within 24 hours of the person's last message. The reply may be automated and AI-generated; the first automated reply says so, and the person can type "atendente" to talk to a human. Without this permission the Page could not reply to the people who contact it and their questions would go unanswered.
```

Em português: usamos para receber e responder as conversas que as pessoas começam com a Página no
Messenger, sempre dentro de 24 h da última mensagem da pessoa. A resposta pode ser automática e
gerada por IA; a primeira avisa, e "atendente" chama uma pessoa. Sem a permissão, a Página não
responderia quem a procura.

### 5.2 pages_manage_metadata

```text
We use pages_manage_metadata only to subscribe Sophia Coutinho's Facebook Page to our app's webhooks (POST /{page-id}/subscribed_apps with the fields messages and messaging_postbacks) and to check that subscription (GET /{page-id}/subscribed_apps). Without it, Meta would not deliver the Page's messages to our server and the app could not answer anyone.
```

Em português: usamos só para inscrever a Página nos webhooks do app e conferir a inscrição. Sem
ela, a Meta não entrega as mensagens da Página ao nosso servidor.

### 5.3 pages_show_list

```text
We use pages_show_list so that the Page administrator can see and select Sophia Coutinho's Page when connecting it to the app (GET /me/accounts). This is how we obtain the Page access token used to send replies. We do not list, store or use any other Page the administrator manages.
```

Em português: usamos para o administrador ver e escolher a Página ao conectá-la ao app, e assim
obter o token da Página que envia as respostas. Não usamos nenhuma outra Página.

### 5.4 business_management

```text
Sophia Coutinho's Facebook Page and Instagram account are owned by our business portfolio, so business_management is required as a dependency of pages_messaging, pages_show_list and instagram_manage_messages to access these business-owned assets. The app does not read or change any other business data, ad accounts, catalogs or people in the portfolio.
```

Em português: a Página e o Instagram pertencem ao nosso Business, então a permissão é exigida como
dependência das outras para acessar esses ativos. O app não lê nem altera mais nada do Business.

### 5.5 public_profile

```text
public_profile is granted by default when the Page administrator logs in to connect the Page. We only use the administrator's name and ID to know who connected the Page; we do not use it for anything else.
```

Em português: vem por padrão no login do administrador; usamos só o nome e o ID para saber quem
conectou a Página.

### 5.6 instagram_basic

```text
We use instagram_basic to read the ID and username of Sophia Coutinho's Instagram professional account (@sophia.coutinhofsp) linked to her Page (GET /{page-id}?fields=instagram_business_account{id,username}), so the app knows which account received each direct message and comment. We do not read followers or the profiles of other accounts.
```

Em português: usamos para ler o ID e o @ da conta do Instagram ligada à Página, para saber qual
conta recebeu cada DM e comentário. Não lemos seguidores nem perfis de outras contas.

### 5.7 instagram_manage_messages

```text
We use instagram_manage_messages to receive (messages webhook) and answer the Instagram direct messages that people send to Sophia Coutinho's professional account. Replies are sent through POST /{page-id}/messages only after the person writes first and within 24 hours of their last message. Typical questions include where to find her official links. Replies may be automated and AI-generated: the first automated reply says that it is automated, and typing "atendente" hands the conversation to a human from the team. Without this permission her Instagram inbox could not be answered by the app.
```

Em português: usamos para receber e responder as DMs enviadas ao Instagram da criadora, só depois
que a pessoa escreve e dentro de 24 h. Uma pergunta típica é onde achar os links oficiais. As
respostas podem ser automáticas e geradas por IA; a primeira avisa, e "atendente" passa a conversa
para uma pessoa.

### 5.8 instagram_manage_comments

```text
We use instagram_manage_comments to receive the comments people leave on Sophia Coutinho's own Instagram posts (comments webhook) and to answer them, either with a public reply (POST /{ig-comment-id}/replies) or with a single private reply by direct message within 7 days of the comment, as Meta's rules allow. Comment replies may be automated and AI-generated and point people to the link in her bio. We never comment on other accounts' media. Without this permission the comments on her posts would go unanswered.
```

Em português: usamos para receber os comentários nos posts da própria criadora e respondê-los, em
público ou com uma única resposta por DM em até 7 dias. As respostas podem ser automáticas, geradas
por IA, e indicam o link da bio. Nunca comentamos em posts de outras contas.

### 5.9 pages_read_engagement

```text
pages_read_engagement is required together with instagram_manage_comments to read the comments on the Instagram account linked to Sophia Coutinho's Page and to post replies to them. We only read comments on her own posts and do not read engagement data from any other Page or account.
```

Em português: é exigida junto com `instagram_manage_comments` para ler e responder os comentários
da conta do Instagram ligada à Página. Só lemos comentários dos posts dela.

### 5.10 ads_read (só se a cena 7 pedir)

```text
We request ads_read only because Meta requires it, together with instagram_manage_comments and pages_read_engagement, to reply to comments on the Instagram account linked to Sophia Coutinho's Page when the Page role of the person who connected it comes from our business portfolio. The app does not read ad accounts, campaigns, insights or any other advertising data.
```

Em português: pedimos só porque a Meta exige, junto com as permissões de comentários, para
responder comentários do Instagram quando o papel na Página vem do Business. O app não lê contas de
anúncio, campanhas nem nenhum dado de anúncios.

### Instruções de teste para o revisor

Escolha uma das duas variantes **antes de gravar**, porque o texto tem de bater com o vídeo:

- **Variante A (recomendada):** antes de gravar, o Claude liga as respostas automáticas **só para
  as contas de teste** (precisa do token da Página, seção 8.1). Nas cenas 5 e 6, a resposta
  automática chega sozinha, sem nada digitado no Explorer.
- **Variante B:** nada é ligado antes da revisão. Nas cenas 5, 6 e 7, a resposta é enviada à mão no
  Graph API Explorer, com a mesma chamada que o servidor vai fazer depois.

Variante A:

```text
This app is a server-side integration for our own Page and Instagram account only; it has no login screen and no user accounts of its own, so there are no app credentials to provide. Each screencast shows the Page administrator logging in to the Graph API Explorer and granting the permission, the message or comment arriving, and the reply arriving in Messenger or Instagram. In the Messenger and Instagram direct message screencasts, the reply is sent automatically by our server through the Send API (POST /{page-id}/messages); while the app has Standard Access, this automation is enabled only for our test accounts, which have a role in the app. The comment screencast shows the reply sent from the Graph API Explorer with the same API call our server uses. Until Advanced Access is granted, Meta only delivers webhooks for accounts with a role in the app, so a reviewer account without a role will not receive replies. The public pages can be checked at any time: https://app.mundodesophya.com/privacidade, https://app.mundodesophya.com/termos and https://app.mundodesophya.com/exclusao-de-dados.
```

Variante B:

```text
This app is a server-side integration for our own Page and Instagram account only; it has no login screen and no user accounts of its own, so there are no app credentials to provide. Each screencast shows the Page administrator logging in to the Graph API Explorer and granting the permission, the message or comment arriving, and the reply arriving in Messenger or Instagram. In the screencasts, the reply is sent manually from the Graph API Explorer with the same API calls our server will make automatically (POST /{page-id}/messages for direct messages, POST /{ig-comment-id}/replies for comments). Until Advanced Access is granted, Meta only delivers webhooks for accounts with a role in the app, so a reviewer account without a role will not receive replies. The public pages can be checked at any time: https://app.mundodesophya.com/privacidade, https://app.mundodesophya.com/termos and https://app.mundodesophya.com/exclusao-de-dados.
```

**Risco de recusa.** Nas duas variantes o revisor não consegue testar sozinho, de uma conta dele, e
na variante B o vídeo não mostra o servidor enviando. A Meta lista "app inacessível ao revisor" e
"app inacabado" entre os motivos de recusa, e a pesquisa recomenda um painel web mínimo (login do
Facebook, lista das conversas e um botão de responder), com um acesso de teste sem verificação em
duas etapas para o revisor. O Worker não tem esse painel. Fazer ou não é decisão sua: se quiser,
peça ao Claude antes de gravar, porque muda os vídeos, os textos e a Política de Privacidade.

Se o painel pedir o **cURL de envio**, copie o que o **API Integration Helper** (Auxiliar de
integração da API) do caso de uso Messenger gera.

## 6. Vídeo de demonstração

A Meta pede **um vídeo por permissão** mostrando a permissão em uso. Dá para gravar tudo numa sessão
só e cortar um trecho por permissão.

Regras:

- **Nada adulto na tela.** Use um post de teste neutro (uma paisagem, uma flor) e conversas
  neutras. Não mostre a grade do perfil, os stories, a bio, o Telegram nem o Meu Exclusivo. Feche
  as outras abas e desligue as notificações. O vídeo fica neutro, mas o destino da página de links
  está contado no texto geral da seção 5: não é para esconder.
- Interface em inglês, se possível (Facebook e Instagram → Configurações → Idioma).
- Sem áudio (o revisor não ouve). Ponha legendas curtas na tela em inglês explicando cada passo
  (um editor simples de vídeo resolve).
- Mostre o caminho inteiro: começar deslogado, fazer login, ver a tela de permissões, a mensagem
  chegando e a resposta chegando (na variante A, enviada sozinha pelo servidor; na variante B, pela
  chamada no Explorer). O que o vídeo mostra tem de bater com as instruções de teste da seção 5.
- Gravar: Mac Cmd+Shift+5; Windows 11, a Ferramenta de Captura (Snipping Tool) no modo Gravar, ou o
  OBS Studio, que gravam a tela inteira (o Win+Alt+R da Xbox Game Bar grava uma janela só e corta as
  cenas de tela dividida); celular, a gravação de tela do sistema.
- Peça ao Claude os IDs (Página, Instagram, post) e as consultas prontas antes de gravar. Na
  variante A, peça também que ele ligue as respostas automáticas só para as contas de teste.

Ferramenta usada nas cenas: **Graph API Explorer** (developers.facebook.com/tools/explorer), com
o app "Atendimento Mundo de Sophya" selecionado e a versão v27.0 (se der erro, v26.0).

| Cena | O que gravar | Permissão |
| --- | --- | --- |
| 0 | Painel do app (nome e ícone) e a página https://app.mundodesophya.com/privacidade aberta | todas (abertura) |
| 1 | Deslogado do Facebook. No Explorer: "Get User Access Token" com as permissões do app → janela de login → login → tela que lista as permissões → escolher a Página Mundodesophya e a conta @sophia.coutinhofsp → concluir | `public_profile`, `business_management` (e o início de todas) |
| 2 | Ainda com o token de usuário: `GET me/accounts` → a Página aparece na resposta. Depois, no seletor "User or Page" do Explorer, escolha a Página Mundodesophya: as cenas 3 a 7 usam o token da Página | `pages_show_list` |
| 3 | `POST <ID_DA_PAGINA>/subscribed_apps` com `subscribed_fields=messages,messaging_postbacks` → `success: true`; depois `GET <ID_DA_PAGINA>/subscribed_apps` mostra o app | `pages_manage_metadata` |
| 4 | `GET <ID_DA_PAGINA>?fields=instagram_business_account{id,username}` → aparece sophia.coutinhofsp | `instagram_basic` |
| 5 | Tela dividida. Esquerda: messenger.com na conta de teste manda "Hi! Where can I find your official links?" para a Página. Direita: `GET <ID_DA_PAGINA>/conversations?fields=participants` pega o ID da pessoa → `POST <ID_DA_PAGINA>/messages` com `recipient {"id": ...}`, `messaging_type RESPONSE` e o texto da resposta → a resposta aparece no messenger.com da conta de teste | `pages_messaging` |
| 6 | Igual à cena 5, mas a conta de teste manda a DM pelo Instagram para @sophia.coutinhofsp, a consulta é `GET <ID_DA_PAGINA>/conversations?platform=instagram&fields=participants` e a resposta aparece na DM do Instagram da conta de teste | `instagram_manage_messages` |
| 7 | A conta de teste comenta no post neutro. `GET <ID_DO_POST>/comments` mostra o comentário → `POST <ID_DO_COMENTARIO>/replies` com `message` → a resposta pública aparece no Instagram. Depois, a resposta privada: `POST <ID_DA_PAGINA>/messages` com `recipient {"comment_id": "<ID_DO_COMENTARIO>"}` e `message {"text": ...}` → a DM chega na conta de teste (em Solicitações, se ela não seguir a conta). Se a tela de envio pedir criar, atualizar e apagar comentário: mostre também ocultar (`POST <ID_DO_COMENTARIO>` com `hide=true`) e apagar a resposta de teste (`DELETE <ID_DA_RESPOSTA>`). Teste esta cena antes de gravar: se a resposta pública der erro de permissão, veja `ads_read` na seção 5 | `instagram_manage_comments`, `pages_read_engagement` (e `ads_read`, se precisar) |

Na variante A, as cenas 5 e 6 não têm o `POST .../messages` à mão: depois da mensagem da conta de
teste, espere a resposta automática aparecer no messenger.com ou no Instagram (as consultas de
`conversations` podem ficar, para mostrar a conversa).

Texto sugerido para as respostas nas cenas 5 e 6 (mostra o aviso de automação):

```text
Hi! I'm Sophia's automated assistant. You can find her official links in the bio of @sophia.coutinhofsp. Type "atendente" anytime to talk to a person.
```

Na cena 7, resposta pública: `Thank you! The link is in the bio.` Resposta privada:
`Hi! Thanks for your comment. I'm Sophia's automated assistant: her official links are in the bio. Type "atendente" anytime to talk to a person.`

### Antes de enviar para revisão

| Conferir | Onde |
| --- | --- |
| `CONTROLADOR_NOME`, `CONTATO_EMAIL` (e `CONTROLADOR_DOC`, se for publicar) preenchidos e publicados | seção 1 |
| O Business ligado ao app é mesmo o dono da Página e do Instagram | seção 1 |
| As três páginas carregam no Depurador de Compartilhamento | seção 2 |
| Cena 7 testada, com ou sem `ads_read` | seções 5 e 6 |
| Variante das instruções de teste escolhida e igual ao vídeo | seções 5 e 6 |
| Decisão sobre enviar contando o destino da página de links (e sobre o aviso de idade na bio) | seções 5 e 7 |
| A bio do Instagram e a Página dizem que a Sophia é uma personagem virtual criada com IA (o texto da revisão afirma isso) | perfil do Instagram e da Página |

## 7. Atenção às regras

Isto é sério: quebrar as regras pode derrubar o app, a Página, o Instagram e os perfis de quem
administra, sem aviso. E criar outro app para contornar uma punição pode levar à remoção permanente.

- **Conteúdo adulto é proibido nas mensagens e nos comentários do app.** Nada de nudez, oferta de
  conteúdo sexual, "chat picante", preço de pacote, nome ou link de site adulto. Isso fere o Padrão
  da Comunidade sobre solicitação sexual, que vale no Instagram e no Messenger. O bot manda só o
  link neutro da bio (bio.mundodesophya.com), nunca o link direto do Telegram nem do Meu Exclusivo.
- **Risco real de recusa por causa do destino do link.** O revisor pode abrir a bio. Hoje ela tem o
  botão do Telegram ("Meu conteúdo Exclusivo") e o botão do Meu Exclusivo (18+). As regras da Meta
  tratam link para site de assinatura adulta como restrito a maiores de 18 e link para site
  pornográfico como proibido, e a fronteira entre os dois não é clara. Se o revisor entender que o
  destino é conteúdo adulto explícito, o app pode ser recusado ou a conta punida, mesmo com
  mensagens leves. Não dá para garantir aprovação. Pôr um aviso de idade na bio antes de qualquer
  link 18+ reduz o risco, mas não elimina.
- **Não minta nem esconda nada na revisão.** Os textos da seção 5 dizem a verdade sobre o que o app
  faz, inclusive que a página de links também leva ao conteúdo 18+ fora da Meta. Se perguntarem
  mais, responda a verdade. Enviar com esse risco é decisão do dono.
- **Aviso de automação:** a primeira resposta automática de cada conversa diz que é automática
  (por exemplo, "Sou o assistente automático da Sophia"). O aviso se repete depois de uma pausa
  longa e quando a conversa volta de uma pessoa para o bot.
- **Pessoa de verdade:** quem escrever "atendente" para de receber respostas automáticas naquela
  conversa, e alguém da equipe responde.
- **Parar:** quem escrever "parar" (aceitar também "pare", "sair", "stop") ou bloquear a conta não
  recebe mais nada. Os Termos de Uso prometem isso.
- **Apagar:** "apagar meus dados" já funciona hoje: o Worker apaga tudo daquela pessoa assim que a
  mensagem chega. A lógica de respostas deve tratar essa frase antes de qualquer outra coisa e
  responder confirmando (até lá, a confirmação é manual; veja a rotina abaixo).
- **Janela de 24 horas:** só respondemos quem escreveu primeiro, até 24 h depois da última
  mensagem da pessoa. Passou disso, não responde. A tag HUMAN_AGENT (até 7 dias) é só para
  resposta escrita por uma pessoa, nunca para automação; não vamos pedi-la.
- **Comentários:** no máximo uma resposta por DM para cada comentário, em até 7 dias. Resposta
  pública só em comentário principal (não em resposta a outro comentário). Limite de 750
  respostas por DM por hora.
- **Rapidez:** bot marcado como automático precisa responder em até 30 segundos. Se a conta também
  for atendida por pessoas, marque como híbrido em Configurações da Página → Mensagens avançadas (se
  a opção aparecer).
- **Nunca pedir** senha, dados de cartão, dados bancários ou documentos pela conversa.
- **Dados sensíveis** (saúde, vida sexual, religião e os outros do art. 5º, II da LGPD): a lógica
  detecta, não manda ao provedor de IA, passa a conversa para uma pessoa e apaga a mensagem. A
  Política de Privacidade promete isso.
- **Filtro de saída:** antes de enviar qualquer resposta de IA, bloquear termos e links adultos (e
  qualquer link que não seja o da página de links).
- **Provedor de IA (só o dono, antes de ligar a IA):** escolher o provedor e confirmar por escrito
  (termos da API ou contrato de tratamento de dados) que ele só usa o texto para gerar a resposta,
  não treina modelos com ele e tem base para a transferência internacional (art. 33 da LGPD). A
  Política de Privacidade e o texto da revisão já prometem isso.
- **Menores de 18:** se a pessoa disser que tem menos de 18 anos, o bot para e os dados dela são
  apagados (até existir a lógica de respostas, pela rotina abaixo).
- **Páginas sempre no ar:** a Política de Privacidade e a exclusão de dados não podem quebrar nem
  ficar atrás de login, aviso de idade ou bloqueio da Cloudflare: link quebrado conta como violação.
  Depois de qualquer mudança de segurança na zona, repita a conferência da seção 2.
- **Depois da aprovação:** responder à checagem anual de uso de dados (Data Use Checkup) e a
  qualquer auditoria da Meta.

### Rotina de pedidos de exclusão e de menores (enquanto não houver respostas automáticas)

A Política de Privacidade promete concluir todo pedido em até 15 dias. Enquanto a lógica de
respostas não existir:

| Quando | O quê | Quem |
| --- | --- | --- |
| Pelo menos uma vez por semana | Olhar as caixas do Instagram e do Messenger (inclusive Solicitações) e o `CONTATO_EMAIL` procurando "apagar meus dados", outros pedidos sobre dados e sinais de que a pessoa tem menos de 18 anos | dono ou alguém da equipe |
| Achou "apagar meus dados" numa DM | Os dados já foram apagados pelo Worker. Responda pelo app do Instagram ou do Messenger: "Pronto: apagamos os dados que a ferramenta tinha guardado desta conversa." | quem achou |
| Pedido por e-mail | Peça à pessoa que mande "apagar meus dados" por DM da conta dela (é assim que o Worker acha os dados), e confirme por e-mail | quem achou |
| Menor de 18 | Passe ao Claude o canal (Instagram ou Messenger), o dia aproximado e um trecho exato da mensagem. Ele procura só o `usuario_id` das linhas com esse trecho, confere que é uma pessoa só, apaga tudo desse `usuario_id` e registra em `exclusoes` (com `usuario_hash` vazio, porque a exclusão foi à mão) | dono e Claude |
| Mensagem com dado sensível | Igual, mas o Claude apaga só as linhas com esse trecho | dono e Claude |

## 8. Depois da aprovação

Os passos 8.1 e 8.2 também podem ser feitos antes, para os testes e para o vídeo.

### 8.1 Token da Página

O token da Página gerado a partir de um token de usuário de longa duração **não expira** (só deixa
de valer se a senha mudar, se quem gerou perder a função na Página ou se a permissão for retirada).

1. Graph API Explorer → app "Atendimento Mundo de Sophya" → **Get User Access Token** com as
   permissões da seção 5 → **Generate Access Token**. Esse token dura 1 hora.
2. Copie o token, abra o **Access Token Debugger** (developers.facebook.com/tools/debug/accesstoken),
   cole, clique em **Debug** e depois em **Extend Access Token** (Estender token de acesso), se o
   botão aparecer (a pesquisa não confirmou esse botão). O novo token dura cerca de 60 dias.
   Caminho documentado pela Meta, se o botão não existir: a troca `fb_exchange_token`, feita no
   terminal da sua máquina (nunca no chat), com a Chave secreta do app e o token curto lidos sem
   aparecer na tela (cada `read -rs` espera você colar e apertar Enter, sem mostrar nada):

   ```bash
   read -rs META_APP_SECRET; read -rs TOKEN_CURTO
   curl -sS "https://graph.facebook.com/v27.0/oauth/access_token" -d grant_type=fb_exchange_token -d client_id=<ID_DO_APP> --data-urlencode "client_secret=$META_APP_SECRET" --data-urlencode "fb_exchange_token=$TOKEN_CURTO" -G
   ```

   O `access_token` da resposta é o token longo.
3. Volte ao Explorer, cole o token estendido e faça `GET me/accounts`. O `access_token` que aparece
   ao lado da Página Mundodesophya é o token da Página.
4. Confira no Access Token Debugger: tipo "Page" e validade **Never** (Nunca).
5. Grave como secret do Worker `META_PAGE_TOKEN`, do mesmo jeito da seção 4 (painel da Cloudflare
   ou `npx wrangler secret put META_PAGE_TOKEN -c integracao-meta/wrangler.jsonc`). **Não cole no
   chat.**

Neste caminho (login do Facebook), o token da Página responde o Messenger e as DMs do Instagram.
`META_IG_TOKEN` só seria usado no caminho "login do Instagram", que não estamos usando.

### 8.2 Inscrever a Página nos webhooks

No Graph API Explorer, com o **token da Página** selecionado:

| Método | Caminho | Parâmetro | Resultado esperado |
| --- | --- | --- | --- |
| POST | `<ID_DA_PAGINA>/subscribed_apps` | `subscribed_fields` = `messages,messaging_postbacks` | `{"success": true}` |
| GET | `<ID_DA_PAGINA>/subscribed_apps` | — | o app aparece com os dois campos |

O ID da Página Mundodesophya deve ser `1137870122749263` (confira com `GET me/accounts`). Os
avisos do Instagram vêm junto, porque a conta está ligada a essa Página.

O mais simples é fazer tudo no Graph API Explorer, como na tabela acima. Se preferir o terminal
da sua máquina, leia o token sem ele aparecer na tela nem ficar no histórico (`read -rs` espera
você colar e apertar Enter; nunca cole o token no chat nem em arquivo):

```bash
read -rs META_PAGE_TOKEN
curl -sS -X POST "https://graph.facebook.com/v27.0/1137870122749263/subscribed_apps" -d "subscribed_fields=messages,messaging_postbacks" --data-urlencode "access_token=$META_PAGE_TOKEN"
```

Se a versão v27.0 der erro, troque por v26.0.

### 8.3 Conferir e ligar as respostas

1. De uma conta **comum** (sem função no app), mande uma DM para @sophia.coutinhofsp e uma mensagem
   para a Página, e comente num post, sempre com um texto fácil de achar (por exemplo,
   `teste 8.3 abacaxi`).
2. Peça ao Claude: "confere se `teste 8.3 abacaxi` chegou no sophya-app". Daqui em diante o banco
   tem mensagens de pessoas reais: ele confere só contagens por canal e tipo e as linhas com esse
   texto exato, sem ler as outras mensagens.
3. Se chegou tudo, avise: **"app aprovado e META_PAGE_TOKEN gravado: pode ligar as respostas"**. O
   Claude escreve a lógica de resposta seguindo a seção 7 e publica. Antes de ligar a IA, o dono
   confirma o provedor (seção 7). Se a lógica passar a guardar as respostas enviadas, a Política de
   Privacidade precisa dizer isso antes.
