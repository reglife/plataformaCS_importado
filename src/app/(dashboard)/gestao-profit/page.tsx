import { getProfitMonitorData, type ProfitMonitorData } from "@/lib/ranking-db";
import { ProfitMonitor } from "./ProfitMonitor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function GestaoProfitPage() {
  let data: ProfitMonitorData = {
    rows: [],
    last_sync_semestral: null,
    last_sync_mensal: null,
  };
  let loadError: string | null = null;
  try {
    data = await getProfitMonitorData();
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
  }

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Gestao de Profit</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Jogadores proximos de bater USD 1k e USD 10k de profit semestral. Os
          thresholds e as buyin classes sao configuraveis na toolbar.
        </p>
      </div>
      <ProfitMonitor data={data} loadError={loadError} />
    </div>
  );
}
