-- Galeria de designs do salão: fotos que a administradora sobe para as clientes escolherem.
-- "active = 0" esconde o design da galeria, mas a foto continua visível nas marcações que o usaram.
CREATE TABLE designs (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX ix_designs_category ON designs (category, active, created_at);

ALTER TABLE appointments ADD COLUMN design_id TEXT;
