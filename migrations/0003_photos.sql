-- Foto de referência do design que a cliente quer (opcional, uma por marcação).
-- A imagem chega já reduzida pelo navegador (máx. 1280 px, JPEG).
CREATE TABLE photos (
  appointment_id TEXT PRIMARY KEY,
  mime           TEXT NOT NULL,
  data           BLOB NOT NULL,
  created_at     INTEGER NOT NULL
);
