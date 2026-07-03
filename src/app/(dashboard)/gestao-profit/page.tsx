import {
  getProfitMonitorData,
  getPlayergroupEvolutionData,
  getCareerStats,
  type ProfitMonitorData,
  type PlayergroupEvolutionData,
  type CareerStatsData,
} from "@/lib/ranking-db";
import { ProfitMonitor } from "./ProfitMonitor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function GestaoProfitPage() {
  let snapshotData: ProfitMonitorData = {
    rows: [],
    last_sync_semestral: null,
    last_sync_mensal: null,
  };
  let snapshotError: string | null = null;
  let evolutionData: PlayergroupEvolutionData | null = null;
  let evolutionError: string | null = null;
  let careerData: CareerStatsData | null = null;
  let careerError: string | null = null;

  const [snapRes, evoRes, careerRes] = await Promise.allSettled([
    getProfitMonitorData(),
    getPlayergroupEvolutionData(),
    getCareerStats(),
  ]);

  if (snapRes.status === "fulfilled") snapshotData = snapRes.value;
  else snapshotError = snapRes.reason instanceof Error ? snapRes.reason.message : String(snapRes.reason);

  if (evoRes.status === "fulfilled") evolutionData = evoRes.value;
  else evolutionError = evoRes.reason instanceof Error ? evoRes.reason.message : String(evoRes.reason);

  if (careerRes.status === "fulfilled") careerData = careerRes.value;
  else careerError = careerRes.reason instanceof Error ? careerRes.reason.message : String(careerRes.reason);

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Gestao de Profit</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Snapshot atual de profit semestral/mensal e evolucao desde a
          inscricao no Modo Carreira.
        </p>
      </div>
      <ProfitMonitor
        snapshotData={snapshotData}
        snapshotError={snapshotError}
        evolutionData={evolutionData}
        evolutionError={evolutionError}
        careerData={careerData}
        careerError={careerError}
      />
    </div>
  );
}
