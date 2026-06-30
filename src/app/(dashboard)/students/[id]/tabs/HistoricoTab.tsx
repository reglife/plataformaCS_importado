import type { StudentNoteView, TouchpointView } from "../types";
import { Card } from "@/components/ui/card";
import { fmtDate } from "@/lib/aluno-format";
import { StickyNote, Radio } from "lucide-react";

export function HistoricoTab({ notes, touchpoints }: { notes: StudentNoteView[]; touchpoints: TouchpointView[] }) {
  return (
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
  );
}
