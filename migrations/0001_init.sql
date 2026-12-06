-- Marcações. date = 'YYYY-MM-DD' e start = minutos desde a meia-noite, ambos na hora do salão (São Paulo).
CREATE TABLE appointments (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,
  start      INTEGER NOT NULL,
  staff      TEXT NOT NULL,
  service    TEXT NOT NULL,
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL DEFAULT '',
  note       TEXT NOT NULL DEFAULT '',
  source     TEXT NOT NULL CHECK (source IN ('web', 'salon')),
  status     TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'done', 'miss', 'cancel')),
  lang       TEXT NOT NULL DEFAULT 'pt',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Impede duas marcações ativas da mesma profissional no mesmo horário,
-- mesmo que duas pessoas reservem ao mesmo tempo.
CREATE UNIQUE INDEX ux_appointments_slot ON appointments (staff, date, start) WHERE status <> 'cancel';
CREATE INDEX ix_appointments_date ON appointments (date);

-- PIN de cada profissional, guardado só como hash.
CREATE TABLE staff_pins (
  staff TEXT PRIMARY KEY,
  hash  TEXT NOT NULL
);

CREATE TABLE sessions (
  token      TEXT PRIMARY KEY,
  staff      TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Tentativas de PIN falhadas, para travar ataques de força bruta.
CREATE TABLE login_failures (
  staff TEXT NOT NULL,
  at    INTEGER NOT NULL
);
CREATE INDEX ix_login_failures ON login_failures (staff, at);
