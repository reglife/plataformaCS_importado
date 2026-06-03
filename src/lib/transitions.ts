import { parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";

export type RawEvent = {
  changedAt: Date;
  fromStatus: string | null;
  toStatus: string;
  memberGroup: string | null;
};

export type DailyAgg = {
  date: string;                     // YYYY-MM-DD
  expired: number;                  // ACTIVE -> EXPIRED
  renewed: number;                  // EXPIRED -> ACTIVE
  net: number;                      // renewed - expired
  cancelled: number;                // ACTIVE -> CANCELLED
  reactivatedFromCancelled: number; // CANCELLED -> ACTIVE
};

export type KpiBucket = { expired: number; renewed: number; net: number };

const TZ_OFFSET_HOURS = -3; // America/Sao_Paulo (fixo; nao usa horario de verao)

/**
 * Converte um Date UTC para YYYY-MM-DD no fuso de Sao Paulo.
 * Centralizar aqui evita usar toISOString() (que esta em UTC) acidentalmente.
 */
export function toLocalDateString(d: Date): string {
  const offsetMs = TZ_OFFSET_HOURS * 60 * 60 * 1000;
  const local = new Date(d.getTime() + offsetMs);
  // Usa campos UTC do Date deslocado: assim o resultado e independente do
  // fuso do sistema onde o codigo executa.
  const y = local.getUTCFullYear();
  const m = String(local.getUTCMonth() + 1).padStart(2, "0");
  const day = String(local.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Agrupa eventos brutos em buckets diarios. Garante que dias sem eventos no
 * range aparecam zerados (eachDayOfInterval).
 */
export function aggregateDaily(
  events: RawEvent[],
  from: Date,
  to: Date
): DailyAgg[] {
  const buckets = new Map<string, DailyAgg>();

  // Geramos buckets entre o primeiro e o ultimo dia LOCAL (SP) cobertos pelo
  // intervalo [from, to]. Iteramos por dia no espaco "pseudo-UTC" deslocado
  // pelo offset de SP para que o resultado independa do fuso do sistema.
  const offsetMs = TZ_OFFSET_HOURS * 60 * 60 * 1000;
  const startLocal = new Date(from.getTime() + offsetMs);
  const endLocal = new Date(to.getTime() + offsetMs);
  const startDayUtc = Date.UTC(
    startLocal.getUTCFullYear(),
    startLocal.getUTCMonth(),
    startLocal.getUTCDate(),
  );
  const endDayUtc = Date.UTC(
    endLocal.getUTCFullYear(),
    endLocal.getUTCMonth(),
    endLocal.getUTCDate(),
  );
  const DAY_MS = 24 * 60 * 60 * 1000;
  // Avanca em saltos fixos de 24h. Funciona porque America/Sao_Paulo nao
  // observa DST hoje (TZ_OFFSET_HOURS e fixo). Se for adaptado para outro
  // fuso com horario de verao, trocar este loop por um iterador calendar-aware.
  for (let t = startDayUtc; t <= endDayUtc; t += DAY_MS) {
    const d = new Date(t);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    const key = `${y}-${m}-${day}`;
    buckets.set(key, {
      date: key,
      expired: 0,
      renewed: 0,
      net: 0,
      cancelled: 0,
      reactivatedFromCancelled: 0,
    });
  }

  for (const ev of events) {
    const key = toLocalDateString(ev.changedAt);
    const bucket = buckets.get(key);
    if (!bucket) continue;

    if (ev.fromStatus === "ACTIVE" && ev.toStatus === "EXPIRED") bucket.expired++;
    else if (ev.fromStatus === "EXPIRED" && ev.toStatus === "ACTIVE") bucket.renewed++;
    else if (ev.fromStatus === "ACTIVE" && ev.toStatus === "CANCELLED") bucket.cancelled++;
    else if (ev.fromStatus === "CANCELLED" && ev.toStatus === "ACTIVE") bucket.reactivatedFromCancelled++;
  }

  for (const b of buckets.values()) b.net = b.renewed - b.expired;

  return Array.from(buckets.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Soma de expired/renewed/net em um subconjunto contiguo de buckets terminando
 * em `todayLocal`. `daysBack=0` significa apenas hoje (1 bucket); `daysBack=6`
 * ultimos 7 dias.
 *
 * Importante: se `todayLocal` nao estiver em `daily` (range selecionado nao
 * cobre hoje), retorna zeros. Em consumos via /summary anchored em today
 * (caso da pagina) isso nunca acontece; consumidores que passam ranges
 * arbitrarios devem entender essa semantica.
 */
export function kpiForRange(daily: DailyAgg[], todayLocal: string, daysBack: number): KpiBucket {
  const todayIdx = daily.findIndex((d) => d.date === todayLocal);
  if (todayIdx < 0) return { expired: 0, renewed: 0, net: 0 };
  const startIdx = Math.max(0, todayIdx - daysBack);
  const slice = daily.slice(startIdx, todayIdx + 1);
  const expired = slice.reduce((s, d) => s + d.expired, 0);
  const renewed = slice.reduce((s, d) => s + d.renewed, 0);
  return { expired, renewed, net: renewed - expired };
}

export function dateRange(fromIso: string, toIso: string): { from: Date; to: Date } {
  return { from: parseISO(fromIso), to: parseISO(toIso) };
}

/**
 * Date range para "ultimos N dias" no fuso de Sao Paulo, terminando no final
 * do dia LOCAL atual. Usar isto em vez de subDays/startOfDay/endOfDay (que
 * usam o TZ do servidor) garante consistencia com aggregateDaily.
 *
 * daysBack=0 -> apenas hoje (range cobre 00:00 -> 23:59:59 SP).
 * daysBack=29 -> ultimos 30 dias.
 */
export function localRangeDaysBack(daysBack: number): { from: Date; to: Date } {
  const todayLocal = toLocalDateString(new Date());
  // todayLocal -> YYYY-MM-DD em SP. Convertemos para Date com offset explicito.
  const to = parseISO(`${todayLocal}T23:59:59.999-03:00`);
  // Subtrai dias usando aritmetica simples em ms (sem DST em SP, e seguro).
  const DAY_MS = 24 * 60 * 60 * 1000;
  const fromMs = parseISO(`${todayLocal}T00:00:00.000-03:00`).getTime() - daysBack * DAY_MS;
  const from = new Date(fromMs);
  return { from, to };
}

// =====================================================================
// loadSummary: executa a query + agregacao. Usado tanto pelo endpoint
// /summary quanto diretamente pela pagina (evita fetch self-loop).
// =====================================================================

export type SummaryPayload = {
  kpis: {
    today:   KpiBucket;
    last7d:  KpiBucket;
    last30d: KpiBucket;
  };
  daily: DailyAgg[];
  meta: { firstEventAt: string | null; memberGroups: string[] };
};

export async function loadSummary(opts: {
  from: Date;
  to: Date;
  memberGroups: string[];
  includeAllTransitions: boolean;
}): Promise<SummaryPayload> {
  const { from, to, memberGroups, includeAllTransitions } = opts;

  // Tres queries independentes -> roda em paralelo para reduzir latencia.
  const [events, firstEvent, groupsRaw] = await Promise.all([
    prisma.enrollmentStatusChange.findMany({
      where: {
        changedAt: { gte: from, lte: to },
        ...(memberGroups.length > 0 ? { memberGroup: { in: memberGroups } } : {}),
      },
      select: { changedAt: true, fromStatus: true, toStatus: true, memberGroup: true },
    }),
    prisma.enrollmentStatusChange.findFirst({
      orderBy: { changedAt: "asc" },
      select: { changedAt: true },
    }),
    prisma.enrollmentStatusChange.findMany({
      select: { memberGroup: true },
      distinct: ["memberGroup"],
      where: { memberGroup: { not: null } },
    }),
  ]);

  const daily = aggregateDaily(events, from, to);

  const todayLocal = toLocalDateString(new Date());
  const kpis = {
    today:   kpiForRange(daily, todayLocal, 0),
    last7d:  kpiForRange(daily, todayLocal, 6),
    last30d: kpiForRange(daily, todayLocal, 29),
  };
  const memberGroupsList = groupsRaw
    .map((g) => g.memberGroup as string)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));

  const dailyOut = daily.map((d) =>
    includeAllTransitions ? d : { ...d, cancelled: 0, reactivatedFromCancelled: 0 }
  );

  return {
    kpis,
    daily: dailyOut,
    meta: {
      firstEventAt: firstEvent?.changedAt.toISOString() ?? null,
      memberGroups: memberGroupsList,
    },
  };
}
