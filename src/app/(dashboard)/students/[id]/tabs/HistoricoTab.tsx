import type { StudentNoteView, TouchpointView } from "../types";
import type { EvCheckin, EvStatus } from "@/lib/ev-checkins";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/aluno-format";
import { StickyNote, Radio, Bot } from "lucide-react";

const STATUS_VARIANT: Record<EvStatus, "success" | "warning" | "secondary"> = {
  respondido: "success",
  enviado: "warning",
  pendente: "secondary",
};

const STATUS_LABEL: Record<EvStatus, string> = {
  respondido: "Respondido",
  enviado: "Enviado",
  pendente: "Pendente",
};

export function HistoricoTab({
  notes,
  touchpoints,
  checkins,
}: {
  notes: StudentNoteView[];
  touchpoints: TouchpointView[];
  checkins: EvCheckin[];
}) {
  return (
    <div className="space-y-3">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
          <Bot className="h-3.5 w-3.5" /> Check-ins do EV
        </p>
        {checkins.length === 0 ? (
          <p className="text-xs text-neutral-500">Sem check-ins do EV ainda.</p>
        ) : (
          <ul className="space-y-4">
            {checkins.map((c) => (
              <li key={c.id} className="text-xs">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-[10px] text-neutral-500">{c.semana}</span>
                  <Badge variant={STATUS_VARIANT[c.status]} dot>
                    {STATUS_LABEL[c.status]}
                  </Badge>
                  {c.intencao && (
                    <span className="rounded bg-neutral-800/60 px-1.5 py-0.5 text-[10px] text-neutral-300">
                      {c.intencao}
                    </span>
                  )}
                </div>
                {c.mensagem && (
                  <p className="whitespace-pre-line text-neutral-300">{c.mensagem}</p>
                )}
                {c.relato && (
                  <p className="mt-1 border-l-2 border-neutral-700 pl-2 text-neutral-400">
                    <span className="text-[10px] uppercase tracking-wider text-neutral-600">
                      Relato do aluno:{" "}
                    </span>
                    {c.relato}
                  </p>
                )}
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
