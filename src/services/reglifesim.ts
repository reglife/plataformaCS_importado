const REQUEST_TIMEOUT_MS = 30_000;

export interface SpotTrainingResult {
  spotName: string;
  repetitions: number;
  accuracyPercent: number;
}

export interface StudentEvaluation {
  studentEmail: string;
  trainingGoalRepetitions: number;
  trainingMinimumAccuracyPercent: number;
  trainingEvaluationPeriod: { startDate: string; endDate: string };
  spotTrainingResults: SpotTrainingResult[];
  tournamentVolumeTarget: number;
  sharkscope: {
    evaluationPeriod: { startDate: string; endDate: string };
    tournamentsPlayed: number;
  };
}

function getConfig() {
  const baseUrl = process.env.REGLIFESIM_API_URL || "https://api.reglifesim.com";
  const token = process.env.REGLIFESIM_API_TOKEN || "";
  if (!token) {
    throw new Error("REGLIFESIM_API_TOKEN nao configurada. Defina no .env");
  }
  return { baseUrl, token };
}

/**
 * Consulta a avaliação de treinos de um lote de emails.
 * Lança em timeout, erro de rede ou status HTTP != 2xx.
 * A API responde 200 com um array (um objeto por email enviado).
 */
export async function fetchStudentEvaluations(
  emails: string[]
): Promise<StudentEvaluation[]> {
  const { baseUrl, token } = getConfig();
  if (emails.length === 0) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/report/student-evaluation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": token,
      },
      body: JSON.stringify({ emails }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`RegLifeSim HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json)) {
      throw new Error("Resposta inesperada (esperava array)");
    }
    return json as StudentEvaluation[];
  } finally {
    clearTimeout(timer);
  }
}
