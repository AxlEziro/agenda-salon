-- Registo de avisos de WhatsApp. A chave (appointment_id, kind) garante que o
-- mesmo aviso nunca sai duas vezes, mesmo que a tarefa diária corra de novo.
CREATE TABLE notifications (
  appointment_id TEXT NOT NULL,
  kind           TEXT NOT NULL,
  target         TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'skipped', 'failed')),
  error          TEXT NOT NULL DEFAULT '',
  created_at     INTEGER NOT NULL,
  PRIMARY KEY (appointment_id, kind)
);
