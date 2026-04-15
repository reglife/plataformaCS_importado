-- Add member_group column to enrollments (safe / idempotent)
ALTER TABLE "enrollments" ADD COLUMN IF NOT EXISTS "member_group" TEXT;
CREATE INDEX IF NOT EXISTS "enrollments_member_group_idx" ON "enrollments"("member_group");
