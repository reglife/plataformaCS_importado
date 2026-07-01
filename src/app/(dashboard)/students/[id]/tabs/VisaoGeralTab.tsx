import type { AlunoEstado } from "@/lib/aluno-db";
import type { StudentCore } from "../types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CircularProgress } from "@/components/ui/progress-bar";
import { AlertTriangle, Clock, Star, Calendar } from "lucide-react";
import {
  faseLabel, atendimentoLabel, ATENDIMENTO_VARIANT, fmtUsd, fmtPct, fmtDate, waLink,
} from "@/lib/aluno-format";

export function VisaoGeralTab({ student, aluno }: { student: StudentCore; aluno: AlunoEstado | null }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 flex flex-col items-center justify-center gap-2">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Health</p>
          <CircularProgress value={student.healthScore} size={56} strokeWidth={5} />
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Fase</p>
          <p className="mt-2 text-base font-bold text-neutral-100">{aluno ? faseLabel(aluno.fase) : "—"}</p>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            {aluno?.dias_desde_compra != null ? `${aluno.dias_desde_compra} dias desde a compra` : "sem ficha Evê"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Profit recente</p>
          <p className={`mt-2 text-xl font-bold tabular-nums ${aluno?.profit_recente != null && aluno.profit_recente < 0 ? "text-destructive-500" : "text-neutral-100"}`}>
            {fmtUsd(aluno?.profit_recente ?? null)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Plano</p>
          <p className="mt-2 text-xl font-bold text-primary-500 tabular-nums">{fmtPct(aluno?.pct_plano ?? null)}</p>
        </Card>
      </div>

      <Card className="p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Alertas</p>
        {!aluno ? (
          <p className="text-xs text-neutral-500">Sem ficha Evê ainda — será criada na primeira edição (Bloco 2).</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {aluno.flag_risco && <Badge variant="danger" dot><AlertTriangle className="h-3 w-3" /> Em risco</Badge>}
            {aluno.flag_forms_pendente && <Badge variant="warning" dot><Clock className="h-3 w-3" /> Forms pendente</Badge>}
            {aluno.flag_alto_potencial && <Badge variant="success" dot><Star className="h-3 w-3" /> Alto potencial</Badge>}
            {!aluno.flag_risco && !aluno.flag_forms_pendente && !aluno.flag_alto_potencial && (
              <span className="text-xs text-neutral-500">Nenhum alerta ativo.</span>
            )}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-neutral-500">
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3" /> Próximo check-in: <span className="text-neutral-300">{fmtDate(aluno?.proximo_checkin_em ?? null)}</span>
          </span>
          {aluno && (
            <span>Atendimento: <Badge variant={ATENDIMENTO_VARIANT[aluno.status_atendimento] ?? "secondary"} dot>{atendimentoLabel(aluno.status_atendimento)}</Badge></span>
          )}
          {student.phone && (
            <span className="inline-flex items-center gap-1">
              Telefone:
              {(() => {
                const wa = waLink(student.phone);
                return wa ? (
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="text-primary-500 hover:underline">{student.phone}</a>
                ) : (
                  <span className="text-neutral-300">{student.phone}</span>
                );
              })()}
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}
