"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { fmtDate, initials } from "@/lib/aluno-format";
import { ChevronRight, ChevronDown, Eye } from "lucide-react";
import type { LinhaSemana, Sentimento } from "@/lib/disparos";

const SENT_VARIANT: Record<Sentimento, "success" | "warning" | "danger"> = {
  ok: "success",
  atencao: "warning",
  risco: "danger",
};

const SENT_LABEL: Record<Sentimento, string> = {
  ok: "OK",
  atencao: "Atenção",
  risco: "Risco",
};

export function DisparosRow({
  linha,
  studentId,
}: {
  linha: LinhaSemana;
  studentId: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr
        className="group cursor-pointer border-b border-neutral-800/40 transition-colors hover:bg-neutral-800/20"
        onClick={() => setOpen((o) => !o)}
      >
        <td className="px-4 py-3">
          <div className="flex items-center gap-3">
            {open ? (
              <ChevronDown className="h-3.5 w-3.5 text-neutral-500" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-neutral-600" />
            )}
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-800 text-xs font-semibold text-neutral-300 ring-1 ring-neutral-700/50">
              {initials(linha.nome ?? "?")}
            </div>
            <span className="text-sm font-medium text-neutral-100">
              {linha.nome ?? "Sem nome"}
            </span>
          </div>
        </td>
        <td className="px-4 py-3">
          <Badge variant={SENT_VARIANT[linha.sentimentoPior]} dot>
            {SENT_LABEL[linha.sentimentoPior]}
          </Badge>
        </td>
        <td className="px-4 py-3 text-center text-xs text-neutral-400">
          {linha.diasAtivos}
        </td>
        <td className="px-4 py-3 text-center text-xs text-neutral-400">
          {linha.totalMensagens}
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1">
            {linha.assuntos.slice(0, 3).map((a) => (
              <span
                key={a}
                className="rounded bg-neutral-800/60 px-1.5 py-0.5 text-[10px] text-neutral-300"
              >
                {a}
              </span>
            ))}
            {linha.assuntos.length > 3 && (
              <span className="text-[10px] text-neutral-500">
                +{linha.assuntos.length - 3}
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-right">
          {studentId && (
            <Link
              href={`/students/${studentId}`}
              title="Ver ficha"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
            >
              <Eye className="h-3.5 w-3.5" />
            </Link>
          )}
        </td>
      </tr>

      {open && (
        <tr className="border-b border-neutral-800/40 bg-neutral-900/40">
          <td colSpan={6} className="px-4 py-3">
            <ul className="space-y-3 pl-10">
              {linha.dias.map((d) => (
                <li key={d.id} className="text-xs">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] text-neutral-500">
                      {fmtDate(d.dia)}
                    </span>
                    <Badge variant={SENT_VARIANT[d.sentimento]} dot>
                      {SENT_LABEL[d.sentimento]}
                    </Badge>
                    {d.assunto && (
                      <span className="text-[11px] font-medium text-neutral-300">
                        {d.assunto}
                      </span>
                    )}
                  </div>
                  <p className="text-neutral-300">{d.resumo}</p>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}
