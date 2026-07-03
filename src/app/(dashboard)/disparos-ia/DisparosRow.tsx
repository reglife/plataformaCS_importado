"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { fmtDate, initials } from "@/lib/aluno-format";
import { ChevronRight, ChevronDown, Eye } from "lucide-react";
import type { LinhaSemana } from "@/lib/disparos";
import type { EvStatus } from "@/lib/ev-checkins";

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

function pctLabel(jogos: string | null, treinos: string | null): string {
  if (jogos == null && treinos == null) return "—";
  return `${jogos ?? "—"}% / ${treinos ?? "—"}%`;
}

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
          <Badge variant={STATUS_VARIANT[linha.statusResumo]} dot>
            {STATUS_LABEL[linha.statusResumo]}
          </Badge>
        </td>
        <td className="px-4 py-3 text-center text-xs text-neutral-400">
          {linha.totalCheckins}
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-wrap gap-1">
            {linha.intencoes.slice(0, 3).map((i) => (
              <span
                key={i}
                className="rounded bg-neutral-800/60 px-1.5 py-0.5 text-[10px] text-neutral-300"
              >
                {i}
              </span>
            ))}
            {linha.intencoes.length > 3 && (
              <span className="text-[10px] text-neutral-500">
                +{linha.intencoes.length - 3}
              </span>
            )}
          </div>
        </td>
        <td className="px-4 py-3 text-center text-xs text-neutral-400">
          {pctLabel(linha.pctJogos, linha.pctTreinos)}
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
              {linha.checkins.map((c) => (
                <li key={c.id} className="text-xs">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] text-neutral-500">
                      {fmtDate(c.created_at)}
                    </span>
                    <Badge variant={STATUS_VARIANT[c.status]} dot>
                      {STATUS_LABEL[c.status]}
                    </Badge>
                    {c.intencao && (
                      <span className="rounded bg-neutral-800/60 px-1.5 py-0.5 text-[10px] text-neutral-300">
                        {c.intencao}
                      </span>
                    )}
                    {(c.pct_jogos != null || c.pct_treinos != null) && (
                      <span className="text-[10px] text-neutral-500">
                        {pctLabel(c.pct_jogos, c.pct_treinos)}
                      </span>
                    )}
                  </div>
                  {c.mensagem && (
                    <p className="whitespace-pre-line text-neutral-300">
                      {c.mensagem}
                    </p>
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
          </td>
        </tr>
      )}
    </>
  );
}
