"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { AlunoEstado } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Search, AlertTriangle, Clock, Star, IdCard, ChevronRight,
} from "lucide-react";
import {
  FASE_ORDER, faseLabel, FASE_VARIANT, atendimentoLabel, ATENDIMENTO_VARIANT,
  fmtUsd, fmtPct, fmtDate, initials, flagCount,
} from "./shared";

interface Props {
  alunos: AlunoEstado[];
  loadError: string | null;
}

type FaseFilter = "ALL" | (typeof FASE_ORDER)[number] | "sem_data";
type AtFilter = "ALL" | "eve" | "humano" | "ok";

export function FichasList({ alunos, loadError }: Props) {
  const [search, setSearch] = useState("");
  const [fase, setFase] = useState<FaseFilter>("ALL");
  const [atendimento, setAtendimento] = useState<AtFilter>("ALL");
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alunos
      .filter((a) => {
        if (fase !== "ALL" && a.fase !== fase) return false;
        if (atendimento !== "ALL" && a.status_atendimento !== atendimento) return false;
        if (onlyFlagged && flagCount(a) === 0) return false;
        if (q) {
          const hay = `${a.nome ?? ""} ${a.whatsapp ?? ""} ${a.email ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => flagCount(b) - flagCount(a) || (a.nome ?? "").localeCompare(b.nome ?? ""));
  }, [alunos, search, fase, atendimento, onlyFlagged]);

  if (loadError) {
    return (
      <Card className="p-6 text-sm text-destructive-500">
        Erro ao carregar fichas: {loadError}
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
          <Input
            placeholder="Buscar por nome, whatsapp ou email..."
            className="pl-9 h-8 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(["ALL", ...FASE_ORDER, "sem_data"] as FaseFilter[]).map((f) => (
            <Button
              key={f}
              variant={fase === f ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setFase(f)}
            >
              {f === "ALL" ? "Todas fases" : faseLabel(f)}
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {(["ALL", "eve", "humano", "ok"] as AtFilter[]).map((s) => (
            <Button
              key={s}
              variant={atendimento === s ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setAtendimento(s)}
            >
              {s === "ALL" ? "Todos atend." : atendimentoLabel(s)}
            </Button>
          ))}
        </div>
        <Button
          variant={onlyFlagged ? "default" : "ghost"}
          size="sm"
          className="h-8 text-xs gap-1.5"
          onClick={() => setOnlyFlagged((v) => !v)}
        >
          <AlertTriangle className="h-3.5 w-3.5" /> Só com flag
        </Button>
      </div>

      {/* Tabela */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-neutral-800/60">
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Aluno</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Fase</th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Flags</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Plano</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Profit</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Atend.</th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Próx. check-in</th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold text-neutral-500 uppercase tracking-wider"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/40">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <IdCard className="h-10 w-10 text-neutral-700" />
                      <p className="text-sm text-neutral-400">Nenhuma ficha encontrada</p>
                      <p className="text-xs text-neutral-600">
                        {alunos.length === 0
                          ? "A Evê / n8n ainda não populou a tabela de alunos."
                          : "Ajuste os filtros acima."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((a) => (
                  <tr key={a.id} className="group transition-colors hover:bg-neutral-800/20">
                    <td className="px-4 py-3">
                      <Link href={`/fichas/${a.id}`} className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-800 text-xs font-semibold text-neutral-300 ring-1 ring-neutral-700/50">
                          {initials(a.nome)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-neutral-100 truncate">{a.nome ?? "Sem nome"}</p>
                          <p className="text-[11px] text-neutral-500 truncate">{a.email ?? a.whatsapp ?? "—"}</p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={FASE_VARIANT[a.fase] ?? "secondary"}>{faseLabel(a.fase)}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        {a.flag_risco && <AlertTriangle className="h-4 w-4 text-destructive-500" aria-label="Em risco" />}
                        {a.flag_forms_pendente && <Clock className="h-4 w-4 text-warning-500" aria-label="Forms pendente" />}
                        {a.flag_alto_potencial && <Star className="h-4 w-4 text-success-500" aria-label="Alto potencial" />}
                        {flagCount(a) === 0 && <span className="text-xs text-neutral-600">—</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3"><span className="text-xs text-neutral-300 tabular-nums">{fmtPct(a.pct_plano)}</span></td>
                    <td className="px-4 py-3 text-right">
                      <span className={`text-xs tabular-nums ${a.profit_recente != null && a.profit_recente < 0 ? "text-destructive-500" : "text-neutral-300"}`}>
                        {fmtUsd(a.profit_recente)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={ATENDIMENTO_VARIANT[a.status_atendimento] ?? "secondary"} dot>
                        {atendimentoLabel(a.status_atendimento)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3"><span className="text-[11px] text-neutral-500">{fmtDate(a.proximo_checkin_em)}</span></td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/fichas/${a.id}`} className="inline-flex opacity-0 group-hover:opacity-100 transition-opacity">
                        <ChevronRight className="h-4 w-4 text-neutral-500" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-[11px] text-neutral-600">{filtered.length} de {alunos.length} fichas</p>
    </div>
  );
}
