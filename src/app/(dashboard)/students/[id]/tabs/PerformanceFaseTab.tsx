import type { AlunoEstado, AlunoSnapshot } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { EvolutionChart } from "@/components/aluno/EvolutionChart";
import { FASE_ORDER, faseLabel, fmtUsd, fmtInt, fmtPct, fmtDate } from "@/lib/aluno-format";
import { FaseControl } from "./FaseControl";

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" | "success" }) {
  return (
    <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
      <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">{label}</p>
      <p className={`text-xl font-bold mt-2 tabular-nums ${tone === "danger" ? "text-destructive-500" : tone === "success" ? "text-success-500" : "text-neutral-100"}`}>{value}</p>
      {sub && <p className="text-[11px] text-neutral-500 mt-0.5">{sub}</p>}
    </div>
  );
}

export function PerformanceFaseTab({ aluno, snapshots }: { aluno: AlunoEstado | null; snapshots: AlunoSnapshot[] }) {
  if (!aluno) {
    return (
      <Card className="p-6 text-sm text-neutral-500">
        Este aluno ainda não tem ficha Evê (sem linha em <code className="text-neutral-400">aluno</code> casada por
        curseduca_id). A ficha e o controle de fase ficam disponíveis após a primeira edição (Bloco 2).
      </Card>
    );
  }
  const faseIdx = FASE_ORDER.indexOf(aluno.fase);
  return (
    <div className="space-y-4">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Régua de 90 dias</p>
        {aluno.fase === "sem_data" ? (
          <p className="text-xs text-neutral-500">Sem data de compra registrada — régua indisponível.</p>
        ) : (
          <div className="flex items-center gap-1">
            {FASE_ORDER.map((f, i) => {
              const done = faseIdx >= 0 && i <= faseIdx;
              const current = i === faseIdx;
              return (
                <div key={f} className="flex-1">
                  <div className={`h-1.5 rounded-full ${done ? "bg-primary-500" : "bg-neutral-800"}`} />
                  <p className={`mt-2 text-[11px] ${current ? "text-primary-500 font-semibold" : done ? "text-neutral-300" : "text-neutral-600"}`}>
                    {faseLabel(f)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-neutral-500">
          <span>Compra: <span className="text-neutral-300">{fmtDate(aluno.data_compra)}</span></span>
          <span>Ingresso: <span className="text-neutral-300">{fmtDate(aluno.data_ingresso)}</span></span>
        </div>
        <div className="mt-4 border-t border-neutral-800/40 pt-3">
          <FaseControl cursEducaId={aluno.curseduca_id} faseAuto={aluno.fase_auto} faseOverride={aluno.fase_override} />
        </div>
      </Card>

      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Sinais de performance</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Profit recente" value={fmtUsd(aluno.profit_recente)}
            tone={aluno.profit_recente != null && aluno.profit_recente < 0 ? "danger" : aluno.profit_recente != null && aluno.profit_recente > 0 ? "success" : undefined} />
          <Stat label="Volume" value={fmtInt(aluno.volume_recente)} />
          <Stat label="Treinos" value={fmtInt(aluno.volume_treinos)} />
          <Stat label="Plano" value={fmtPct(aluno.pct_plano)} sub={`${fmtInt(aluno.spots_concluidos)}/${fmtInt(aluno.spots_total)} spots`} />
        </div>
        <div className="mt-4"><ProgressBar value={aluno.pct_plano ?? 0} size="md" /></div>
        <p className="mt-3 text-[11px] text-neutral-500">Sinais atualizados em: <span className="text-neutral-400">{fmtDate(aluno.sinais_atualizado_em)}</span></p>
      </Card>

      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Evolução quinzenal</p>
        <EvolutionChart snapshots={snapshots} />
      </Card>
    </div>
  );
}
