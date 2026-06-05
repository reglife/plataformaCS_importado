-- Indice em expires_at_before para acelerar filtros de transicoes
-- ACTIVE -> EXPIRED, que sao bucketadas pela data real da expiracao.

CREATE INDEX IF NOT EXISTS "enrollment_status_changes_expires_at_before_idx"
  ON "enrollment_status_changes"("expires_at_before");
