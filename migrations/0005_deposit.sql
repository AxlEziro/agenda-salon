-- Sinal de 20% pago por Pix (manual).
-- deposit: none | pending (à espera do Pix) | paid | refund (cancelou com 24 h: devolver) | refunded | kept (cancelou tarde: fica com o salão)
ALTER TABLE appointments ADD COLUMN deposit_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE appointments ADD COLUMN deposit TEXT NOT NULL DEFAULT 'none';
