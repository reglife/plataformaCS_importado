const BASE_URL =
  "https://www.sharkscope.com/api/iduy/networks/Player%20Group/players";
const REQUEST_TIMEOUT_MS = 15_000;

export interface CareerStatsOk {
  ok: true;
  profit: number; // Profit (USD) no range
  tournaments: number; // Count (torneios) no range
  raw: unknown; // JSON bruto do PlayerGroup (auditoria + metricas futuras)
}
export interface CareerStatsFail {
  ok: false;
  status: number;
  error: string;
}
export type CareerStatsResult = CareerStatsOk | CareerStatsFail;

function getCredentials() {
  return {
    username: process.env.SHARKSCOPE_USERNAME || "",
    password: process.env.SHARKSCOPE_PASSWORD || "",
  };
}

/** Data (00:00 UTC) -> timestamp unix em segundos, como o filtro do SharkScope espera. */
export function dateToUnix(d: Date): number {
  return Math.floor(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0) / 1000
  );
}

/**
 * Extrai um mapa @id -> valor do array Statistic do PlayerGroup.
 * Aceita Statistic como array ou objeto unico; valores vem como string.
 */
function extractStatistics(json: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  // navegacao defensiva ate Response.PlayerResponse.PlayerView.PlayerGroup.Statistics.Statistic
  const j = json as {
    Response?: {
      PlayerResponse?: {
        PlayerView?: { PlayerGroup?: { Statistics?: { Statistic?: unknown } } };
      };
    };
  } | null;
  const stat =
    j?.Response?.PlayerResponse?.PlayerView?.PlayerGroup?.Statistics?.Statistic;
  const arr = Array.isArray(stat) ? stat : stat ? [stat] : [];
  for (const s of arr) {
    if (s && typeof s === "object") {
      const id = (s as Record<string, unknown>)["@id"];
      const val = (s as Record<string, unknown>)["$"];
      if (id != null) out[String(id)] = val == null ? "" : String(val);
    }
  }
  return out;
}

function toNumber(v: string | undefined): number {
  if (v == null || v === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Consulta o SharkScope o profit/volume do playergroup no range [from, to].
 * Nunca lanca: falhas viram { ok:false }.
 */
export async function fetchCareerStats(
  playergroup: string,
  from: Date,
  to: Date
): Promise<CareerStatsResult> {
  const { username, password } = getCredentials();
  if (!username || !password) {
    return {
      ok: false,
      status: 0,
      error: "Credenciais do SharkScope nao configuradas no .env",
    };
  }

  const url = new URL(`${BASE_URL}/${encodeURIComponent(playergroup)}`);
  url.searchParams.set(
    "filter",
    `Date:${dateToUnix(from)}~${dateToUnix(to)}`
  );
  url.searchParams.set("Username", username);
  url.searchParams.set("Password", password);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        ok: false,
        status: res.status,
        error: `HTTP ${res.status}: ${body.slice(0, 120)}`,
      };
    }
    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return {
        ok: false,
        status: res.status,
        error: `Resposta nao-JSON: ${text.slice(0, 120)}`,
      };
    }
    const stats = extractStatistics(json);
    if (Object.keys(stats).length === 0) {
      return {
        ok: false,
        status: res.status,
        error: "Playergroup sem estatisticas (nao encontrado ou vazio)",
      };
    }
    return {
      ok: true,
      profit: toNumber(stats.Profit),
      tournaments: Math.trunc(toNumber(stats.Count)),
      raw: json,
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, status: 0, error: "Timeout na requisicao" };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, status: 0, error: `Erro na requisicao: ${msg}` };
  } finally {
    clearTimeout(timeout);
  }
}
