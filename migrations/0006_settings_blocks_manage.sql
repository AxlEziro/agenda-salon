-- Catálogo editável no painel (serviços com preços e horário), em JSON. Sem linha = valores do código.
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Horários bloqueados pela administradora (férias, almoço...). start = -1 bloqueia o dia inteiro.
CREATE TABLE blocks (
  date  TEXT NOT NULL,
  start INTEGER NOT NULL,
  PRIMARY KEY (date, start)
);

-- Link para a cliente ver, cancelar ou mudar a sua marcação.
ALTER TABLE appointments ADD COLUMN manage_token TEXT;
-- Quando a cliente mudou ou cancelou pelo link (para avisar a Yinalvis no painel).
ALTER TABLE appointments ADD COLUMN client_action TEXT;
ALTER TABLE appointments ADD COLUMN client_action_at TEXT;
-- As marcações que já existem também recebem o seu link (só acrescenta um valor).
UPDATE appointments SET manage_token = lower(hex(randomblob(12))) WHERE manage_token IS NULL;
