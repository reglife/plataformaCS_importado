/**
 * DDL idempotente da tabela training_stats (banco Supabase do Ranking).
 * Guarda snapshots datados da avaliação de treinos (RegLifeSim), 1 linha por
 * (student_email, snapshot_date) para permitir histórico/evolução. Rode uma vez:
 *   npx tsx scripts/ddl-training-stats.ts
 */
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

const DDL = `
CREATE TABLE IF NOT EXISTS training_stats (
  student_email             text        NOT NULL,
  snapshot_date             date        NOT NULL,
  goal_repetitions          integer,
  min_accuracy_percent      integer,
  period_start              date,
  period_end                date,
  total_repetitions         bigint,
  avg_accuracy              numeric,
  spots_total               integer,
  spots_ok                  integer,
  tournament_volume_target  integer,
  tournaments_played        integer,
  spot_results              jsonb,
  raw                       jsonb,
  fetched_at                timestamptz,
  fetch_status              text,
  fetch_error               text,
  PRIMARY KEY (student_email, snapshot_date)
);
CREATE INDEX IF NOT EXISTS ix_training_stats_fetched_at ON training_stats(fetched_at);
CREATE INDEX IF NOT EXISTS ix_training_stats_email ON training_stats(student_email);
`;

withRankingClient(async (c) => {
  await c.query(DDL);
  const r = await c.query<{ n: string }>(
    "SELECT COUNT(*)::text AS n FROM training_stats"
  );
  console.log("training_stats OK. linhas atuais:", r.rows[0].n);
})
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("ERRO DDL:", e?.message ?? e);
    process.exit(1);
  });
