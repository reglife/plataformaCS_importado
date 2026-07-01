-- Adiciona a coluna first_purchase_at na tabela students.
-- O campo Student.firstPurchaseAt (@map("first_purchase_at")) foi adicionado ao
-- schema Prisma sem migration correspondente (drift via `prisma db push` local),
-- então em produção a coluna não existia e toda query de Student quebrava.
-- Idempotente (ADD COLUMN IF NOT EXISTS) — seguro rodar a cada boot via scripts/start.sh.
ALTER TABLE "students" ADD COLUMN IF NOT EXISTS "first_purchase_at" TIMESTAMP(3);
