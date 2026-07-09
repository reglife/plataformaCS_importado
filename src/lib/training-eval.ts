import type { StudentEvaluation, SpotTrainingResult } from "@/services/reglifesim";

export interface TrainingAggregates {
  total_repetitions: number;
  avg_accuracy: number; // média ponderada por repetições, 0 se sem reps
  spots_total: number;
  spots_ok: number; // reps >= goal E accuracy >= min
}

/** Um spot é "OK" se bate volume E acurácia mínima. */
export function isSpotOk(
  spot: SpotTrainingResult,
  goalRepetitions: number,
  minAccuracyPercent: number
): boolean {
  return (
    spot.repetitions >= goalRepetitions &&
    spot.accuracyPercent >= minAccuracyPercent
  );
}

export function computeTrainingAggregates(
  ev: StudentEvaluation
): TrainingAggregates {
  const spots = ev.spotTrainingResults ?? [];
  const goal = ev.trainingGoalRepetitions ?? 0;
  const minAcc = ev.trainingMinimumAccuracyPercent ?? 0;

  let totalReps = 0;
  let accWeighted = 0;
  let spotsOk = 0;
  for (const s of spots) {
    totalReps += s.repetitions;
    accWeighted += s.accuracyPercent * s.repetitions;
    if (isSpotOk(s, goal, minAcc)) spotsOk += 1;
  }
  const avgAccuracy = totalReps > 0 ? accWeighted / totalReps : 0;

  return {
    total_repetitions: totalReps,
    avg_accuracy: Math.round(avgAccuracy * 100) / 100,
    spots_total: spots.length,
    spots_ok: spotsOk,
  };
}
