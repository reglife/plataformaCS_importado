/**
 * Probe da função pura de agregados. npx tsx scripts/verify-training-eval.ts
 */
import { computeTrainingAggregates } from "../src/lib/training-eval";
import type { StudentEvaluation } from "../src/services/reglifesim";

const ev: StudentEvaluation = {
  studentEmail: "x@y.com",
  trainingGoalRepetitions: 500,
  trainingMinimumAccuracyPercent: 80,
  trainingEvaluationPeriod: { startDate: "2026-05-01", endDate: "2026-07-09" },
  spotTrainingResults: [
    { spotName: "vs RFI", repetitions: 23010, accuracyPercent: 91 }, // OK
    { spotName: "RFI", repetitions: 9242, accuracyPercent: 94 }, // OK
    { spotName: "Squeeze", repetitions: 274, accuracyPercent: 88 }, // reps < 500 -> não OK
    { spotName: "Flop Cbet", repetitions: 364, accuracyPercent: 79 }, // reps < 500 e acc < 80 -> não OK
  ],
  tournamentVolumeTarget: 0,
  sharkscope: { evaluationPeriod: { startDate: "a", endDate: "b" }, tournamentsPlayed: 0 },
};

const agg = computeTrainingAggregates(ev);
console.log(agg);

function assert(cond: boolean, msg: string) {
  if (!cond) { console.error("ASSERT FALHOU:", msg); process.exit(1); }
}
assert(agg.total_repetitions === 23010 + 9242 + 274 + 364, "total_repetitions");
assert(agg.spots_total === 4, "spots_total");
assert(agg.spots_ok === 2, "spots_ok (só os 2 primeiros batem 500 reps e 80% acc)");
assert(agg.avg_accuracy > 0 && agg.avg_accuracy <= 100, "avg_accuracy no range");

// caso vazio
const empty = computeTrainingAggregates({ ...ev, spotTrainingResults: [] });
assert(empty.total_repetitions === 0 && empty.avg_accuracy === 0 && empty.spots_total === 0, "caso vazio");

console.log("OK");
process.exit(0);
