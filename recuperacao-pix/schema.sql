-- PIX gerados na Unico Pag, à espera da mensagem de recuperação no WhatsApp.
-- estado: aguardando → enviando → enviado → recuperado (pagou depois da mensagem)
--         ou pago / cancelado / expirado / sem_telefone / erro
CREATE TABLE IF NOT EXISTS pix (
  hash TEXT PRIMARY KEY,           -- hash da venda na Unico Pag
  link TEXT NOT NULL UNIQUE,       -- id aleatório da página /p/<link> (botão da mensagem)
  telefone TEXT,                   -- 55 + DDD + número
  nome TEXT,
  valor INTEGER,                   -- centavos
  codigo TEXT,                     -- Pix copia e cola
  qr TEXT,                         -- QR Code em base64 (PNG), quando vem no aviso
  loja TEXT,
  criado_em INTEGER NOT NULL,      -- ms, quando o aviso chegou
  enviar_em INTEGER NOT NULL,      -- ms
  estado TEXT NOT NULL,
  tentativas INTEGER NOT NULL DEFAULT 0,
  detalhe TEXT,                    -- id da mensagem ou o erro
  abriu_em INTEGER,                -- ms, primeira vez que abriu a página do Pix
  atualizado_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pix_fila ON pix (estado, enviar_em);
