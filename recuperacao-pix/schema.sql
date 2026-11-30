-- PIX gerados na Unico Pag, à espera das mensagens de recuperação no WhatsApp.
-- estado: aguardando → enviando → (próxima etapa: aguardando de novo) → enviado
--         recuperado (pagou depois de alguma mensagem) ou pago / cancelado / expirado / sem_telefone / erro
CREATE TABLE IF NOT EXISTS pix (
  hash TEXT PRIMARY KEY,           -- hash da venda na Unico Pag
  link TEXT NOT NULL UNIQUE,       -- id aleatório da página /p/<link> (botão da mensagem)
  telefone TEXT,                   -- 55 + DDD + número
  nome TEXT,
  valor INTEGER,                   -- centavos
  codigo TEXT,                     -- Pix copia e cola
  qr TEXT,                         -- QR Code em base64 (PNG), quando vem no aviso
  loja TEXT,
  oferta TEXT,                     -- caminho do checkout (pay.unicopag.com.br/<oferta>), para gerar outro PIX
  criado_em INTEGER NOT NULL,      -- ms, quando o aviso chegou
  enviar_em INTEGER NOT NULL,      -- ms, quando sai a próxima mensagem
  estado TEXT NOT NULL,
  etapa INTEGER NOT NULL DEFAULT 0,     -- índice da próxima mensagem da sequência (ETAPAS em src/index.js)
  enviadas INTEGER NOT NULL DEFAULT 0,  -- mensagens já aceitas pela Meta
  vencido INTEGER NOT NULL DEFAULT 0,   -- 1 quando a Unico Pag avisou que o PIX foi cancelado/venceu
  tentativas INTEGER NOT NULL DEFAULT 0,
  detalhe TEXT,                    -- id da última mensagem ou o erro
  abriu_em INTEGER,                -- ms, primeira vez que abriu a página do Pix
  atualizado_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pix_fila ON pix (estado, enviar_em);
