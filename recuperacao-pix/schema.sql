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
  produto TEXT,                    -- nome do(s) produto(s); fora de PRODUTO_FILTRO o PIX vira "outro_produto"
  criado_em INTEGER NOT NULL,      -- ms, quando o aviso chegou
  enviar_em INTEGER NOT NULL,      -- ms, quando sai a próxima mensagem
  estado TEXT NOT NULL,
  etapa INTEGER NOT NULL DEFAULT 0,     -- índice do próximo horário (HORARIOS em src/modelos.js)
  linha TEXT,                           -- linha de teste sorteada no primeiro envio (LINHAS em src/modelos.js)
  enviadas INTEGER NOT NULL DEFAULT 0,  -- mensagens já aceitas pela Meta
  vencido INTEGER NOT NULL DEFAULT 0,   -- 1 quando a Unico Pag avisou que o PIX foi cancelado/venceu
  tentativas INTEGER NOT NULL DEFAULT 0,
  detalhe TEXT,                    -- id da última mensagem ou o erro
  abriu_em INTEGER,                -- ms, primeira vez que abriu a página do Pix
  acesso_em INTEGER,               -- ms, quando o acesso foi mandado pelo WhatsApp (modelo de ACESSO)
  atualizado_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pix_fila ON pix (estado, enviar_em);

-- Cada mensagem aceita pela Meta: base das contas de envio, clique e recuperação por modelo.
CREATE TABLE IF NOT EXISTS envios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hash TEXT NOT NULL,
  etapa INTEGER NOT NULL,
  linha TEXT,
  modelo TEXT NOT NULL,
  wamid TEXT,
  enviado_em INTEGER NOT NULL,
  abriu_em INTEGER,                -- ms, primeira vez que tocou no botão desta mensagem
  teste INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS envios_hash ON envios (hash, etapa);
CREATE INDEX IF NOT EXISTS envios_modelo ON envios (modelo, enviado_em);

-- Situação de cada modelo na Meta (copiada de lá a cada 15 min): só APPROVED é usado.
CREATE TABLE IF NOT EXISTS modelos (
  nome TEXT PRIMARY KEY,
  status TEXT,
  categoria TEXT,
  motivo TEXT,
  testado_em INTEGER,               -- ms, quando o modelo aprovado foi para o número de teste (segredo TESTE_PARA)
  atualizado_em INTEGER NOT NULL
);

-- Estado do sistema: 'cron' = última execução da fila (fila ligada?, modelos aprovados, PIX processados).
CREATE TABLE IF NOT EXISTS sistema (
  chave TEXT PRIMARY KEY,
  valor TEXT,
  atualizado_em INTEGER NOT NULL
);

-- Quem deixou o WhatsApp (tela do PIX da Meu Exclusivo, mensagem para a Sophya) e o que aceitou receber.
-- aceita_pedido: avisos do pedido e o acesso. aceita_novidades: marketing (caixa marcada pela pessoa).
-- saiu_em: mandou "SAIR"; não recebe mais nada, nem a recuperação.
CREATE TABLE IF NOT EXISTS contatos (
  telefone TEXT PRIMARY KEY,
  nome TEXT,
  origem TEXT,                     -- pix (tela do PIX), whatsapp (mandou mensagem)
  aceita_pedido INTEGER NOT NULL DEFAULT 0,
  aceita_novidades INTEGER NOT NULL DEFAULT 0,
  comprou INTEGER NOT NULL DEFAULT 0,
  visitor_id TEXT,
  utm_source TEXT,
  utm_campaign TEXT,
  ultimo_hash TEXT,
  conversou_em INTEGER,            -- ms, última mensagem dela (abre 24 h de mensagem livre)
  saiu_em INTEGER,
  humano_ate INTEGER,              -- ms: até quando a assistente fica quieta (a pessoa pediu alguém da equipe)
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL
);

-- WhatsApp deixado para um PIX antes de o aviso da Unico Pag chegar (o aviso pega o número daqui).
CREATE TABLE IF NOT EXISTS contato_pix (
  hash TEXT PRIMARY KEY,
  telefone TEXT NOT NULL,
  criado_em INTEGER NOT NULL
);

-- Mensagens recebidas já tratadas (o webhook pode repetir a mesma).
CREATE TABLE IF NOT EXISTS recebidas (
  wamid TEXT PRIMARY KEY,
  recebida_em INTEGER NOT NULL
);

-- Contagem própria do funil da Meu Exclusivo (mandada pelo Worker da página, src/pix.js). visitante é um
-- resumo (SHA-256, 16 caracteres) de IP + navegador: nada que identifique a pessoa.
CREATE TABLE IF NOT EXISTS visitas (
  visitante TEXT NOT NULL,
  dia TEXT NOT NULL,               -- AAAA-MM-DD, horário de Brasília
  origem TEXT,                     -- app/aparelho: instagram/celular, navegador/computador...
  ref TEXT,                        -- site de onde veio (bio.mundodesophya.com, l.instagram.com...)
  prefetch INTEGER NOT NULL DEFAULT 0, -- 1 = o app carregou a página sozinho, a pessoa não abriu
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (visitante, dia)
);
-- Etapas que a página manda: "18" (passou pelo aviso de 18+), "assinar" (tocou num botão de assinar).
CREATE TABLE IF NOT EXISTS etapas (
  visitante TEXT NOT NULL,
  dia TEXT NOT NULL,
  etapa TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (visitante, dia, etapa)
);
CREATE TABLE IF NOT EXISTS pix_origem (
  hash TEXT PRIMARY KEY,           -- o mesmo hash da tabela pix
  visitante TEXT NOT NULL,
  visitor_id TEXT,                 -- FingerprintJS da página, quando houver
  plano TEXT,
  valor INTEGER,                   -- centavos
  dia TEXT NOT NULL,
  criado_em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pix_origem_dia ON pix_origem (dia);

-- Conversa no WhatsApp (o que a pessoa mandou e o que saiu daqui), lida pela assistente (src/assistente.js).
-- Fica 30 dias.
CREATE TABLE IF NOT EXISTS conversa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telefone TEXT NOT NULL,
  papel TEXT NOT NULL,             -- user (a pessoa) ou assistant (daqui)
  texto TEXT NOT NULL,
  em INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS conversa_telefone ON conversa (telefone, em);
