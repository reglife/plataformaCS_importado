/**
 * DDL idempotente da tabela career_stats (banco Supabase do Ranking).
 * Guarda o ultimo pull ao vivo do SharkScope (profit/torneios) por playergroup,
 * no range inscricao->hoje. Rode uma vez:
 *   npx tsx scripts/ddl-career-stats.ts
 */
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

const DDL = `
CREATE TABLE IF NOT EXISTS career_stats (
  nickname      text PRIMARY KEY,
  profit        numeric,
  tournaments   integer,
  range_from    date,
  range_to      date,
  raw_stats     jsonb,
  fetched_at    timestamptz,
  fetch_status  text,
  fetch_error   text
);
CREATE INDEX IF NOT EXISTS ix_career_stats_fetched_at ON career_stats(fetched_at);
`;

withRankingClient(async (c) => {
  await c.query(DDL);
  const r = await c.query<{ n: string }>(
    "SELECT COUNT(*)::text AS n FROM career_stats"
  );
  console.log("career_stats OK. linhas atuais:", r.rows[0].n);
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("ERRO DDL:", e?.message ?? e);
    process.exit(1);
  });
