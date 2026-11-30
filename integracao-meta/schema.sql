-- Banco D1 "sophya-conversas" do Worker sophya-app.
-- Criar ou atualizar as tabelas (pode rodar de novo, nada é apagado):
--   npx wrangler d1 execute sophya-conversas --remote --file integracao-meta/schema.sql -c integracao-meta/wrangler.jsonc

-- Mensagens, comentários e toques em botões que chegam pelos webhooks da Meta.
-- A rotina diária do Worker apaga as linhas com mais de RETENCAO_DIAS dias.
CREATE TABLE IF NOT EXISTS eventos (
  id INTEGER PRIMARY KEY,
  recebido_em TEXT NOT NULL,     -- data e hora em que o Worker recebeu (ISO 8601, UTC)
  -- 'instagram' (DM e comentário), 'messenger' (DM da Página)
  -- ou 'facebook' (comentário em post da Página, campo "feed")
  canal TEXT NOT NULL CHECK (canal IN ('instagram', 'messenger', 'facebook')),
  tipo TEXT NOT NULL CHECK (tipo IN ('mensagem', 'comentario', 'postback', 'outro')),
  conta_id TEXT NOT NULL,        -- conta profissional do Instagram ou Página que recebeu
  usuario_id TEXT NOT NULL,      -- quem escreveu: IGSID (Instagram) ou PSID (Messenger)
  usuario_nome TEXT,             -- @ de quem comentou no Instagram, nome no Facebook
  texto TEXT,                    -- texto da mensagem ou do comentário (vazio em anexos)
  ref_id TEXT,                   -- mid da mensagem ou id do comentário
  bruto TEXT NOT NULL            -- o evento como a Meta mandou (JSON)
);

CREATE INDEX IF NOT EXISTS eventos_usuario ON eventos (usuario_id);
CREATE INDEX IF NOT EXISTS eventos_recebido ON eventos (recebido_em);
-- A Meta reenvia o mesmo aviso (até 36 h): o Worker grava com ON CONFLICT DO NOTHING
-- e este índice impede a mesma mensagem ou comentário duas vezes.
CREATE UNIQUE INDEX IF NOT EXISTS eventos_ref ON eventos (canal, tipo, ref_id) WHERE ref_id IS NOT NULL;

-- Pedidos de exclusão de dados: os que chegam da Meta (callback /meta/exclusao), os feitos por DM ou
-- comentário com "apagar meus dados" e os feitos à mão (CRIAR-APP-META.md, seção 7).
-- Nunca guarda o id puro da pessoa. O código aparece em /exclusao-de-dados?codigo=.
CREATE TABLE IF NOT EXISTS exclusoes (
  codigo TEXT PRIMARY KEY,       -- código de confirmação (12 símbolos de 0-9 e A-Z, sem I, L, O, U)
  pedido_em TEXT NOT NULL,       -- ISO 8601, UTC
  -- Identificador pseudonimizado: HMAC-SHA256 (hex) do id com a Chave secreta do app (META_APP_SECRET).
  -- Não dá para voltar ao id sem a chave, mas pela LGPD continua sendo dado pessoal (pseudonimizado).
  -- NULL quando a exclusão foi feita à mão.
  usuario_hash TEXT,
  status TEXT NOT NULL,
  apagados INTEGER NOT NULL DEFAULT 0  -- quantas linhas de eventos foram apagadas
);
