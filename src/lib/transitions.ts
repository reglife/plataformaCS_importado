import { parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";

export type RawEvent = {
  changedAt: Date;
  fromStatus: string | null;
  toStatus: string;
  memberGroup: string | null;
  studentId: string;
  expiresAtBefore: Date | null;
};

/**
 * Data efetiva da transicao, que pode diferir de changedAt:
 * - ACTIVE -> EXPIRED: usa expiresAtBefore (= data real em que a matricula
 *   expirou). O sync pode ter detectado dias depois; o que importa pro user
 *   eh o dia da expiracao.
 * - Demais transicoes (renovacao, cancelamento, reativacao): usa changedAt
 *   como melhor proxy, pois nao temos um campo dedicado a esses eventos.
 */
export function effectiveDateForEvent(ev: RawEvent): Date {
  if (ev.fromStatus === "ACTIVE" && ev.toStatus === "EXPIRED" && ev.expiresAtBefore) {
    return ev.expiresAtBefore;
  }
  return ev.changedAt;
}

// Todas as contagens em DailyAgg sao de ALUNOS UNICOS por dia.
// Um aluno que teve 5 matriculas expirando no mesmo dia conta 1 em `expired`.
// Um aluno que teve uma expiracao e uma renovacao no mesmo dia conta em ambas.
export type DailyAgg = {
  date: string;                     // YYYY-MM-DD
  expired: number;                  // alunos unicos com ACTIVE -> EXPIRED
  renewed: number;                  // alunos unicos com EXPIRED -> ACTIVE
  net: number;                      // renewed - expired
  cancelled: number;                // alunos unicos com ACTIVE -> CANCELLED
  reactivatedFromCancelled: number; // alunos unicos com CANCELLED -> ACTIVE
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
 * Agrupa eventos brutos em buckets diarios contando ALUNOS UNICOS por dia.
 * - 5 matriculas do mesmo aluno expirando no mesmo dia => conta 1 em expired.
 * - Aluno com expiracao E renovacao no mesmo dia => conta 1 em expired E 1
 *   em renewed (saldo do dia pode dar 0).
 * - Dias sem eventos aparecem no array com contagens zero.
 */
export function aggregateDaily(
  events: RawEvent[],
  from: Date,
  to: Date
): DailyAgg[] {
  type BucketSets = {
    date: string;
    expired: Set<string>;
    renewed: Set<string>;
    cancelled: Set<string>;
    reactivatedFromCancelled: Set<string>;
  };
  const buckets = new Map<string, BucketSets>();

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
      expired: new Set(),
      renewed: new Set(),
      cancelled: new Set(),
      reactivatedFromCancelled: new Set(),
    });
  }

  for (const ev of events) {
    const key = toLocalDateString(effectiveDateForEvent(ev));
    const bucket = buckets.get(key);
    if (!bucket) continue;

    if (ev.fromStatus === "ACTIVE" && ev.toStatus === "EXPIRED") bucket.expired.add(ev.studentId);
    else if (ev.fromStatus === "EXPIRED" && ev.toStatus === "ACTIVE") bucket.renewed.add(ev.studentId);
    else if (ev.fromStatus === "ACTIVE" && ev.toStatus === "CANCELLED") bucket.cancelled.add(ev.studentId);
    else if (ev.fromStatus === "CANCELLED" && ev.toStatus === "ACTIVE") bucket.reactivatedFromCancelled.add(ev.studentId);
  }

  const result: DailyAgg[] = Array.from(buckets.values()).map((b) => ({
    date: b.date,
    expired: b.expired.size,
    renewed: b.renewed.size,
    net: b.renewed.size - b.expired.size,
    cancelled: b.cancelled.size,
    reactivatedFromCancelled: b.reactivatedFromCancelled.size,
  }));
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * KPI de alunos unicos em um intervalo de dias [fromDateLocal, toDateLocal]
 * (ambos inclusivos, formato YYYY-MM-DD em SP).
 *
 * Por que nao somar `daily[i].expired` no intervalo: um aluno que expirou em
 * 2 dias diferentes do range deve contar 1 (nao 2). Por isso esta funcao
 * opera nos eventos brutos, nao no daily agregado.
 */
export function kpiFromEvents(events: RawEvent[], fromDateLocal: string, toDateLocal: string): KpiBucket {
  const expired = new Set<string>();
  const renewed = new Set<string>();
  for (const ev of events) {
    const day = toLocalDateString(effectiveDateForEvent(ev));
    if (day < fromDateLocal || day > toDateLocal) continue;
    if (ev.fromStatus === "ACTIVE" && ev.toStatus === "EXPIRED") expired.add(ev.studentId);
    else if (ev.fromStatus === "EXPIRED" && ev.toStatus === "ACTIVE") renewed.add(ev.studentId);
  }
  return { expired: expired.size, renewed: renewed.size, net: renewed.size - expired.size };
}

/**
 * @deprecated Use kpiFromEvents. Mantida apenas para compatibilidade.
 * Soma simples dos buckets diarios sofre de dupla-contagem quando o mesmo
 * aluno aparece em mais de um dia.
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

  // Filtramos por DATA EFETIVA da transicao, que varia por tipo:
  // - ACTIVE -> EXPIRED: filtrar por expiresAtBefore (data real da expiracao)
  // - demais transicoes: filtrar por changedAt
  // Por isso fazemos duas queries paralelas e concatenamos.
  const memberGroupWhere = memberGroups.length > 0 ? { memberGroup: { in: memberGroups } } : {};
  const selectFields = {
    changedAt: true,
    fromStatus: true,
    toStatus: true,
    memberGroup: true,
    studentId: true,
    expiresAtBefore: true,
  } as const;

  const [expiredEvents, otherEvents, firstEvent, groupsRaw] = await Promise.all([
    prisma.enrollmentStatusChange.findMany({
      where: {
        fromStatus: "ACTIVE",
        toStatus: "EXPIRED",
        expiresAtBefore: { gte: from, lte: to },
        ...memberGroupWhere,
      },
      select: selectFields,
    }),
    prisma.enrollmentStatusChange.findMany({
      where: {
        NOT: { AND: [{ fromStatus: "ACTIVE" }, { toStatus: "EXPIRED" }] },
        changedAt: { gte: from, lte: to },
        ...memberGroupWhere,
      },
      select: selectFields,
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

  const events = [...expiredEvents, ...otherEvents];

  const daily = aggregateDaily(events, from, to);

  // KPIs ancorados em "hoje" (local SP). Usamos events brutos para evitar
  // dupla-contagem de aluno que aparece em mais de um dia do range.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const todayLocal = toLocalDateString(new Date());
  const todayMidnightSp = parseISO(`${todayLocal}T00:00:00.000-03:00`);
  const dateNDaysBack = (n: number) => toLocalDateString(new Date(todayMidnightSp.getTime() - n * DAY_MS));
  const kpis = {
    today:   kpiFromEvents(events, todayLocal,         todayLocal),
    last7d:  kpiFromEvents(events, dateNDaysBack(6),   todayLocal),
    last30d: kpiFromEvents(events, dateNDaysBack(29),  todayLocal),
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
