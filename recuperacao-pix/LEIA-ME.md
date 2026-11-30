# Recuperação de PIX pelo WhatsApp

Worker `sophya-pix` em https://pix.mundodesophya.com. Manda a mensagem de recuperação pelo número
**(21) 92369-7855**, pela API oficial do WhatsApp (Cloud API, na BM aprovada).

```
Unico Pag ──(PIX gerado)──► /unico/<WEBHOOK_SECRET> ──► D1 "sophya-pix"
                                                            │ cron a cada minuto
              10 min sem pagar e a venda segue aberta ◄─────┘
                                │
                                ▼
          WhatsApp: modelo "pix_aguardando" + botão "Copiar código Pix"
                                │
                                ▼
          https://pix.mundodesophya.com/p/<id>: QR Code e botão de copiar
```

- Pagou antes dos 10 min: não manda nada. Pagou depois da mensagem: o PIX fica como `recuperado`.
- PIX cancelado, recusado ou vencido (360 min, igual ao checkout): não manda.
- Com `UNICO_API_TOKEN`, confere a venda na Unico Pag antes de enviar (os avisos da Unico Pag não
  têm reenvio: se o "pago" se perder, essa conferência evita mandar cobrança para quem já pagou).
- Os códigos PIX somem do banco depois de 2 dias e as linhas depois de 90.

## Ligar o número (uma vez)

1. **Número na BM** (WhatsApp Manager → Números de telefone → Adicionar): +55 21 92369-7855,
   verificação por SMS ou ligação. Se o número já estiver no app do WhatsApp, apague a conta no app
   antes (Configurações → Conta → Apagar conta), senão o código não chega.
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
   - `POST /admin/<ADMIN_SECRET>/modelo` cria o modelo na Meta (aprovação costuma levar minutos);
   - `POST /admin/<ADMIN_SECRET>/teste` com `{"para":"21999998888"}` manda uma mensagem de teste.

`WEBHOOK_SECRET` e `ADMIN_SECRET` são segredos do Worker. Perdeu um? Gere outro com
`npx wrangler secret put ADMIN_SECRET` (e, no caso do webhook, troque a URL na Unico Pag).

## Acompanhar

`GET /admin/<ADMIN_SECRET>`: contagem por estado nos últimos 7 dias, os 25 PIX mais recentes
(telefone mascarado), a situação do número e do modelo na Meta. Logs: Cloudflare → `sophya-pix` → Logs.

| Estado | Quer dizer |
| --- | --- |
| `aguardando` | na fila, esperando dar o tempo |
| `enviado` | mensagem aceita pela Meta |
| `recuperado` | pagou depois da mensagem |
| `pago` | pagou antes (nada enviado) |
| `cancelado` / `expirado` / `sem_telefone` | não enviado |
| `erro` | a Meta recusou: o motivo fica em `detalhe` |

## Ajustes

Em `wrangler.jsonc` (`vars`), depois `npx wrangler deploy` (nesta pasta; na nuvem do Claude, com
`CLOUDFLARE_API_TOKEN=proxy-injected`):

- `ATRASO_MIN`: minutos até a mensagem (padrão 10).
- `LOJA`: hash da loja na Unico Pag, para ignorar PIX de outras lojas da conta (vazio = todas).
- `MODELO`: nome do modelo. Texto novo = modelo novo: mude o texto em `modeloPix` (`src/index.js`),
  troque o nome, publique e chame `/modelo`.

Banco do zero: `npx wrangler d1 execute sophya-pix --remote --file schema.sql`.
