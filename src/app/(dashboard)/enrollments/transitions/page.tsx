import { TransitionsFilters } from "@/components/transitions/TransitionsFilters";
import { TransitionsKpiCards } from "@/components/transitions/TransitionsKpiCards";
import { TransitionsChart } from "@/components/transitions/TransitionsChart";
import { TransitionsTable } from "@/components/transitions/TransitionsTable";
import { loadSummary } from "@/lib/transitions";
import { subDays, endOfDay, startOfDay, format, parseISO } from "date-fns";

export const dynamic = "force-dynamic";

function resolveRange(period: string) {
  const today = new Date();
  const to = endOfDay(today);
  const map: Record<string, number> = { today: 0, "7d": 6, "30d": 29, "90d": 89 };
  const days = map[period] ?? 29;
  return { from: startOfDay(subDays(today, days)), to };
}

export default async function TransitionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Next 16: searchParams eh Promise em server components — sempre `await`.
  const sp = await searchParams;
  const period = typeof sp.period === "string" ? sp.period : "30d";
  const memberGroup = typeof sp.memberGroup === "string" ? sp.memberGroup : "";
  const includeAll = sp.includeAllTransitions === "true";

  const { from, to } = resolveRange(period);

  // Chama Prisma diretamente (sem fetch ao proprio endpoint), evitando depender
  // de NEXT_PUBLIC_APP_URL em producao.
  const data = await loadSummary({
    from,
    to,
    memberGroups: memberGroup ? [memberGroup] : [],
    includeAllTransitions: includeAll,
  });

  const showHistoryNotice =
    data.meta.firstEventAt && parseISO(data.meta.firstEventAt) > from;

  return (
    <div className="space-y-6 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-neutral-100">Renovacoes de Matriculas</h1>
        <p className="text-sm text-neutral-500">
          Transicoes diarias entre ACTIVE e EXPIRED — quantas matriculas encerram e quantas voltam apos renovacao.
        </p>
      </header>

      {showHistoryNotice && data.meta.firstEventAt && (
        <div className="rounded-lg border border-amber-900/50 bg-amber-900/10 px-4 py-2 text-xs text-amber-300">
          Historico de transicoes disponivel a partir de{" "}
          {format(parseISO(data.meta.firstEventAt), "dd/MM/yyyy")}.
        </div>
      )}

      <TransitionsFilters memberGroups={data.meta.memberGroups} />

      <TransitionsKpiCards
        today={data.kpis.today}
        last7d={data.kpis.last7d}
        last30d={data.kpis.last30d}
      />

      <TransitionsChart daily={data.daily} includeAll={includeAll} />

      <TransitionsTable
        daily={data.daily}
        includeAll={includeAll}
        memberGroup={memberGroup || null}
      />
    </div>
  );
}
