-- Enrollment status change history: registra cada transicao de situation (ACTIVE/EXPIRED/CANCELLED)
-- detectada durante o sync com Curseduca.

CREATE TABLE IF NOT EXISTS "enrollment_status_changes" (
  "id"                TEXT NOT NULL PRIMARY KEY,
  "enrollment_id"     TEXT NOT NULL,
  "student_id"        TEXT NOT NULL,
  "member_group"      TEXT,
  "from_status"       TEXT,
  "to_status"         TEXT NOT NULL,
  "expires_at_before" TIMESTAMP(3),
  "expires_at_after"  TIMESTAMP(3),
  "changed_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "enrollment_status_changes_enrollment_id_fkey"
    FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "enrollment_status_changes_changed_at_idx"
  ON "enrollment_status_changes"("changed_at");

CREATE INDEX IF NOT EXISTS "enrollment_status_changes_member_group_changed_at_idx"
  ON "enrollment_status_changes"("member_group", "changed_at");

CREATE INDEX IF NOT EXISTS "enrollment_status_changes_from_to_changed_at_idx"
  ON "enrollment_status_changes"("from_status", "to_status", "changed_at");
