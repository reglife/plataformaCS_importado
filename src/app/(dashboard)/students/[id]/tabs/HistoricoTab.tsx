import type { StudentNoteView, TouchpointView } from "../types";
import type { AlunoResumoDiario } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/aluno-format";
import { StickyNote, Radio, Bot } from "lucide-react";

const SENTIMENTO_VARIANT: Record<AlunoResumoDiario["sentimento"], "success" | "warning" | "danger"> = {
  ok: "success",
  atencao: "warning",
  risco: "danger",
};

const SENTIMENTO_LABEL: Record<AlunoResumoDiario["sentimento"], string> = {
  ok: "OK",
  atencao: "Atenção",
  risco: "Risco",
};

export function HistoricoTab({
  notes,
  touchpoints,
  resumos,
}: {
  notes: StudentNoteView[];
  touchpoints: TouchpointView[];
  resumos: AlunoResumoDiario[];
}) {
  return (
    <div className="space-y-3">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
          <Bot className="h-3.5 w-3.5" /> Conversas com o EV
        </p>
        {resumos.length === 0 ? (
          <p className="text-xs text-neutral-500">Sem conversas com o EV ainda.</p>
        ) : (
          <ul className="space-y-4">
            {resumos.map((r) => (
              <li key={r.id} className="text-xs">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-[10px] text-neutral-500">{fmtDate(r.dia)}</span>
                  <Badge variant={SENTIMENTO_VARIANT[r.sentimento]} dot>
                    {SENTIMENTO_LABEL[r.sentimento]}
                  </Badge>
                  {r.assunto && (
                    <span className="text-[11px] font-medium text-neutral-300">{r.assunto}</span>
                  )}
                </div>
                <p className="text-neutral-300">{r.resumo}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
            <StickyNote className="h-3.5 w-3.5" /> Notas da CS
          </p>
          {notes.length === 0 ? (
            <p className="text-xs text-neutral-500">Sem notas ainda.</p>
          ) : (
            <ul className="space-y-3">
              {notes.map((n) => (
                <li key={n.id} className="text-xs">
                  <p className="text-neutral-300">{n.content}</p>
                  <p className="text-[10px] text-neutral-600 mt-0.5">{n.csMemberName} · {fmtDate(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5" /> Touchpoints
          </p>
          {touchpoints.length === 0 ? (
            <p className="text-xs text-neutral-500">Sem touchpoints registrados.</p>
          ) : (
            <ul className="space-y-3">
              {touchpoints.map((t) => (
                <li key={t.id} className="text-xs">
                  <p className="text-neutral-300">{t.summary ?? "—"}</p>
                  <p className="text-[10px] text-neutral-600 mt-0.5">{t.channel} · {t.direction} · {fmtDate(t.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
