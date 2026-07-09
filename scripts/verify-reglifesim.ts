/**
 * Probe do service RegLifeSim. Chama a API real com um email de teste.
 *   npx tsx scripts/verify-reglifesim.ts
 */
import { config } from "dotenv";
config();
import { fetchStudentEvaluations } from "../src/services/reglifesim";

(async () => {
  const rows = await fetchStudentEvaluations(["deivid1504@unochapeco.edu.br"]);
  const r = rows[0];
  if (!r) throw new Error("Sem retorno");
  console.log("email:", r.studentEmail);
  console.log("goalReps:", r.trainingGoalRepetitions, "minAcc:", r.trainingMinimumAccuracyPercent);
  console.log("spots:", r.spotTrainingResults.length);
  console.log("primeiro spot:", JSON.stringify(r.spotTrainingResults[0]));
  console.log("tournamentsPlayed:", r.sharkscope.tournamentsPlayed);
  if (typeof r.studentEmail !== "string") throw new Error("shape invalido");
  console.log("OK");
})().then(() => process.exit(0)).catch((e) => {
  console.error("FALHOU:", e?.message ?? e);
  process.exit(1);
});
