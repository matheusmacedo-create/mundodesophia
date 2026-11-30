# Recuperação de PIX pelo WhatsApp

Worker `sophya-pix` em https://pix.mundodesophya.com. Manda as mensagens de recuperação pelo número
**(21) 92369-7855**, pela API oficial do WhatsApp (Cloud API, na BM aprovada), na voz da Sophia.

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

Ficam em `ETAPAS`, no começo de `src/index.js` (texto, horário e botão). `{{1}}` é o primeiro nome
(sem nome: "amor") e `{{2}}` o valor. Para ver todas: `GET /admin/<ADMIN_SECRET>/mensagens`.

| # | Quando | Modelo | Ideia | Botão |
| --- | --- | --- | --- | --- |
| 1 | 10 min | `sophia_pix_1` | "Oi, aqui é a Sophia… fiquei toda animada achando que você já tava chegando" | Copiar o código Pix |
| 2 | 1 h | `sophia_pix_2` | "Ainda tô aqui te esperando… separei umas coisas que não posto em lugar nenhum" | Copiar o código Pix |
| 3 | 5 h | `sophia_pix_3` | "Seu Pix vence daqui a pouquinho… já tava com saudade de conversar com você" | Copiar o código Pix |
| 4 | 24 h | `sophia_pix_4` | "Seu Pix de ontem venceu, mas eu não desisti de você" | Gerar um novo Pix (vai para o checkout da mesma oferta) |

- Pagou: a sequência para. Quem pagou depois de pelo menos uma mensagem fica como `recuperado`.
- PIX vencido ou cancelado: as mensagens com código são puladas e vai direto a 4.
- Pagamento recusado (antifraude, falha): para tudo.
- Nunca saem duas mensagens com menos de 30 min entre elas.
- Com `UNICO_API_TOKEN`, cada envio confere antes a venda na Unico Pag (os avisos da Unico Pag não
  têm reenvio: se o "pago" se perder, essa conferência evita cobrar quem já pagou).
- Os textos não falam de conteúdo adulto de propósito: é o que a Meta aprova e o que protege o número.
- São modelos de **marketing** na Meta (o tom pessoal não passa como "utilidade"): a Meta cobra
  cada mensagem entregue e pode segurar uma mensagem para quem já recebeu muito marketing
  (erro 131049). Nesse caso a sequência segue para a próxima.
- Texto novo = modelo novo: a Meta não deixa trocar o texto de um modelo aprovado à vontade. Mude o
  texto, troque o `nome` (ex.: `sophia_pix_1b`), publique e chame `/modelos`.
- Para tirar uma mensagem, apague o item de `ETAPAS`. Quem já estava na fila segue para a próxima.

## Ligar o número (uma vez)

1. **Número na BM** (WhatsApp Manager → Números de telefone → Adicionar): +55 21 92369-7855,
   verificação por SMS ou ligação. Se o número já estiver no app do WhatsApp, apague a conta no app
   antes (Configurações → Conta → Apagar conta), senão o código não chega. Nome de exibição e foto
   do perfil: os da Sophia (a foto pode ser a mesma `img/avatar.jpg` da página).
2. **Token permanente**: Configurações do negócio → Usuários do sistema → (admin) → Atribuir ativos →
   a conta do WhatsApp com controle total → Gerar token, sem validade, com
   `whatsapp_business_messaging` e `whatsapp_business_management`.
3. **Cloudflare** → Workers → `sophya-pix` → Settings → Variables and Secrets → Add → **Secret**:
   - `WHATSAPP_TOKEN`: o token do passo 2.
   - `UNICO_API_TOKEN` (recomendado): Unico Pag → Configurações → API.
4. **Unico Pag** → Integrações → Webhooks → nova URL `https://pix.mundodesophya.com/unico/<WEBHOOK_SECRET>`
   com os eventos de PIX gerado (aguardando pagamento), pago, cancelado e recusado.
5. Com o token salvo, `GET /admin/<ADMIN_SECRET>` mostra as contas e números que ele enxerga. Ponha
   `WABA_ID` e `PHONE_NUMBER_ID` em `wrangler.jsonc`, publique e então:
   - `POST /admin/<ADMIN_SECRET>/registrar` com `{"pin":"123456"}`, se o número aparecer sem `CONNECTED`
     (o PIN vira a verificação em duas etapas do número: guarde);
   - `POST /admin/<ADMIN_SECRET>/modelos` manda as 4 mensagens para aprovação da Meta;
   - `POST /admin/<ADMIN_SECRET>/teste` com `{"para":"21999998888","mensagem":"todas"}` manda a
     sequência inteira para o seu celular (ou `"mensagem": 2` para uma só).

`WEBHOOK_SECRET` e `ADMIN_SECRET` são segredos do Worker. Perdeu um? Gere outro com
`npx wrangler secret put ADMIN_SECRET` (e, no caso do webhook, troque a URL na Unico Pag).

## Acompanhar

`GET /admin/<ADMIN_SECRET>`: contagem por estado nos últimos 7 dias, quantos recuperados depois de
1, 2, 3 ou 4 mensagens, os 25 PIX mais recentes (telefone mascarado), a situação do número
(inclusive a nota de qualidade) e dos modelos na Meta. Logs: Cloudflare → `sophya-pix` → Logs.

| Estado | Quer dizer |
| --- | --- |
| `aguardando` | na fila, esperando a próxima mensagem (`etapa`) |
| `enviado` | recebeu a sequência toda e não pagou |
| `recuperado` | pagou depois de `enviadas` mensagens |
| `pago` | pagou antes da primeira mensagem |
| `cancelado` / `expirado` / `sem_telefone` | nada enviado |
| `erro` | a Meta recusou: o motivo fica em `detalhe` |

Fique de olho na nota de qualidade do número (`quality_rating`). Se cair para amarelo/vermelho,
muita gente está bloqueando ou denunciando: tire a mensagem 2 ou 3 de `ETAPAS`.

## Ajustes

Em `wrangler.jsonc` (`vars`), depois `npx wrangler deploy` (nesta pasta; na nuvem do Claude, com
`CLOUDFLARE_API_TOKEN=proxy-injected`):

- `VALIDADE_MIN`: validade do PIX no checkout (360).
- `LOJA`: hash da loja na Unico Pag, para ignorar PIX de outras lojas da conta (vazio = todas).

Banco do zero: `npx wrangler d1 execute sophya-pix --remote --file schema.sql`.
