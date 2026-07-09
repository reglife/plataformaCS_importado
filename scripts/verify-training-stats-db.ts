/**
 * Probe: upsert de uma snapshot de teste + leitura via getLatestTrainingStats.
 *   npx tsx scripts/verify-training-stats-db.ts
 */
import { config } from "dotenv";
config();
import {
  upsertTrainingStat,
  getLatestTrainingStats,
  withRankingClient,
} from "../src/lib/ranking-db";

const EMAIL = "__probe__@reglife.test";

(async () => {
  await upsertTrainingStat({
    student_email: EMAIL,
    snapshot_date: "2026-07-09",
    goal_repetitions: 500,
    min_accuracy_percent: 80,
    period_start: "2026-05-01",
    period_end: "2026-07-09",
    total_repetitions: 32890,
    avg_accuracy: 92.5,
    spots_total: 4,
    spots_ok: 2,
    tournament_volume_target: 0,
    tournaments_played: 0,
    spot_results: [{ spotName: "vs RFI", repetitions: 23010, accuracyPercent: 91 }],
    raw: { probe: true },
    status: "ok",
    error: null,
  });

  const { rows } = await getLatestTrainingStats();
  const found = rows.find((r) => r.student_email === EMAIL);
  console.log("linha lida:", JSON.stringify(found));
  if (!found) throw new Error("upsert não apareceu na leitura");
  if (found.spots_ok !== 2) throw new Error("spots_ok errado");
  if (found.total_repetitions !== 32890) throw new Error("total_repetitions errado");

  // limpeza
  await withRankingClient((c) =>
    c.query("DELETE FROM training_stats WHERE student_email = $1", [EMAIL])
  );
  console.log("OK (linha de teste removida)");
})().then(() => process.exit(0)).catch((e) => {
  console.error("FALHOU:", e?.message ?? e);
  process.exit(1);
});
