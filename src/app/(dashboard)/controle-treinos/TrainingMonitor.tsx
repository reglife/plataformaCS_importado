"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, ChevronRight, Search } from "lucide-react";
import type { TrainingStatRow } from "@/lib/ranking-db";
import type { SpotTrainingResult } from "@/services/reglifesim";

export interface TrainingStudent {
  id: string;
  name: string;
  email: string;
  segment: string | null;
  csName: string | null;
  stat: TrainingStatRow | null;
}

interface Props {
  rows: TrainingStudent[];
  turmas: string[];
  csMembers: { id: string; name: string }[];
  filters: { turma: string; cs: string; segment: string };
  statsError: string | null;
}

const CLIENT_CHUNK = 300; // emails por request ao /api/training-stats/refresh

function relativeTime(iso: string | null): string {
  if (!iso) return "nunca atualizado";
  const then = new Date(iso).getTime();
  const diffMin = Math.round((Date.now() - then) / 60000);
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin} min`;
  const h = Math.round(diffMin / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} d`;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export function TrainingMonitor({ rows, turmas, csMembers, filters, statsError }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const summary = useMemo(() => {
    let withData = 0;
    let totalReps = 0;
    let meetingVolume = 0; // >=1 spot ok
    let atRisk = 0; // sem dados ou 0 spots ok
    for (const r of filtered) {
      const s = r.stat;
      if (s && s.fetch_status === "ok") {
        withData += 1;
        totalReps += s.total_repetitions ?? 0;
        if ((s.spots_ok ?? 0) >= 1) meetingVolume += 1;
        else atRisk += 1;
      } else {
        atRisk += 1;
      }
    }
    return { withData, totalReps, meetingVolume, atRisk };
  }, [filtered]);

  function setFilter(key: "turma" | "cs" | "segment", value: string) {
    const params = new URLSearchParams();
    const next = { ...filters, [key]: value };
    if (next.turma) params.set("turma", next.turma);
    if (next.cs) params.set("cs", next.cs);
    if (next.segment) params.set("segment", next.segment);
    router.push(`/controle-treinos?${params.toString()}`);
  }

  async function runRefresh(emails: string[]) {
    if (emails.length === 0) return;
    if (
      !window.confirm(
        `Atualizar ${emails.length} aluno(s)? Isso dispara chamadas à API do RegLifeSim.`
      )
    )
      return;
    setRefreshing(true);
    setProgress({ done: 0, total: emails.length });
    try {
      let done = 0;
      for (const part of chunk(emails, CLIENT_CHUNK)) {
        const res = await fetch("/api/training-stats/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ emails: part }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `HTTP ${res.status}`);
        }
        done += part.length;
        setProgress({ done, total: emails.length });
      }
      router.refresh();
    } catch (e) {
      window.alert(`Falha no refresh: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setRefreshing(false);
      setProgress(null);
    }
  }

  return (
    <div className="space-y-4">
      {statsError && (
        <div className="rounded-lg border border-destructive-500/40 bg-destructive-500/10 px-4 py-3 text-sm text-destructive-500">
          Erro ao carregar treinos do Ranking: {statsError}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={filters.turma}
          onChange={(e) => setFilter("turma", e.target.value)}
          className="rounded-lg border border-neutral-800/60 bg-background-secondary px-3 py-2 text-sm text-neutral-200"
        >
          <option value="">Todas as turmas</option>
          {turmas.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select
          value={filters.cs}
          onChange={(e) => setFilter("cs", e.target.value)}
          className="rounded-lg border border-neutral-800/60 bg-background-secondary px-3 py-2 text-sm text-neutral-200"
        >
          <option value="">Todos os CS</option>
          {csMembers.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome ou email"
            className="rounded-lg border border-neutral-800/60 bg-background-secondary py-2 pl-9 pr-3 text-sm text-neutral-200"
          />
        </div>
        <button
          onClick={() => runRefresh(filtered.map((r) => r.email))}
          disabled={refreshing}
          className="ml-auto inline-flex items-center gap-2 rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-neutral-900 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing && progress
            ? `Atualizando ${progress.done}/${progress.total}`
            : "Atualizar grupo filtrado"}
        </button>
      </div>

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard label="Alunos no filtro" value={filtered.length} />
        <SummaryCard label="Com dados" value={summary.withData} />
        <SummaryCard label="Total de repetições" value={summary.totalReps.toLocaleString("pt-BR")} />
        <SummaryCard label="Em risco (0 spots OK / sem dado)" value={summary.atRisk} />
      </div>

      {/* Tabela */}
      <div className="overflow-x-auto rounded-lg border border-neutral-800/60">
        <table className="w-full text-sm">
          <thead className="bg-neutral-900/60 text-left text-xs uppercase tracking-wider text-neutral-500">
            <tr>
              <th className="px-3 py-2 w-8"></th>
              <th className="px-3 py-2">Aluno</th>
              <th className="px-3 py-2 text-right">Reps</th>
              <th className="px-3 py-2 text-right">Acurácia média</th>
              <th className="px-3 py-2 text-right">Spots OK</th>
              <th className="px-3 py-2 text-right">Torneios</th>
              <th className="px-3 py-2">Atualizado</th>
              <th className="px-3 py-2 w-8"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const s = r.stat;
              const isErr = s?.fetch_status === "error";
              const isOpen = expanded === r.id;
              return (
                <FragmentRow
                  key={r.id}
                  student={r}
                  isOpen={isOpen}
                  isErr={isErr}
                  onToggle={() => setExpanded(isOpen ? null : r.id)}
                  onRefreshOne={() => runRefresh([r.email])}
                  relativeTime={relativeTime}
                />
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-neutral-500">
                  Nenhum aluno no filtro atual.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-neutral-800/60 bg-background-secondary px-4 py-3">
      <p className="text-[11px] uppercase tracking-wider text-neutral-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-neutral-100">{value}</p>
    </div>
  );
}

function FragmentRow({
  student,
  isOpen,
  isErr,
  onToggle,
  onRefreshOne,
  relativeTime,
}: {
  student: TrainingStudent;
  isOpen: boolean;
  isErr: boolean;
  onToggle: () => void;
  onRefreshOne: () => void;
  relativeTime: (iso: string | null) => string;
}) {
  const s = student.stat;
  const spots: SpotTrainingResult[] = s?.spot_results ?? [];
  const goal = s?.goal_repetitions ?? 0;
  const minAcc = s?.min_accuracy_percent ?? 0;

  return (
    <>
      <tr className="border-t border-neutral-800/40 hover:bg-neutral-800/30">
        <td className="px-3 py-2">
          {spots.length > 0 && (
            <button onClick={onToggle} aria-label="expandir">
              <ChevronRight
                className={`h-4 w-4 text-neutral-500 transition-transform ${isOpen ? "rotate-90" : ""}`}
              />
            </button>
          )}
        </td>
        <td className="px-3 py-2">
          <div className="font-medium text-neutral-200">{student.name}</div>
          <div className="text-xs text-neutral-500">{student.email}</div>
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.total_repetitions != null ? s.total_repetitions.toLocaleString("pt-BR") : "—"}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.avg_accuracy != null ? `${s.avg_accuracy}%` : "—"}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.spots_ok != null ? `${s.spots_ok}/${s.spots_total ?? 0}` : "—"}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-neutral-200">
          {s?.tournaments_played != null
            ? `${s.tournaments_played}/${s.tournament_volume_target ?? 0}`
            : "—"}
        </td>
        <td className="px-3 py-2 text-xs">
          {isErr ? (
            <span className="text-destructive-500" title={s?.fetch_error ?? ""}>erro</span>
          ) : (
            <span className="text-neutral-500">{relativeTime(s?.fetched_at ?? null)}</span>
          )}
        </td>
        <td className="px-3 py-2">
          <button onClick={onRefreshOne} aria-label="atualizar aluno">
            <RefreshCw className="h-3.5 w-3.5 text-neutral-500 hover:text-primary-500" />
          </button>
        </td>
      </tr>
      {isOpen && spots.length > 0 && (
        <tr className="bg-neutral-900/40">
          <td colSpan={8} className="px-3 py-2">
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {spots.map((sp) => {
                const okReps = sp.repetitions >= goal;
                const okAcc = sp.accuracyPercent >= minAcc;
                const bad = !okReps || !okAcc;
                return (
                  <div
                    key={sp.spotName}
                    className={`flex items-center justify-between rounded-md px-3 py-1.5 text-xs ${
                      bad ? "bg-destructive-500/10" : "bg-neutral-800/40"
                    }`}
                  >
                    <span className="text-neutral-300">{sp.spotName}</span>
                    <span className="tabular-nums">
                      <span className={okReps ? "text-neutral-400" : "text-destructive-500"}>
                        {sp.repetitions.toLocaleString("pt-BR")} reps
                      </span>
                      <span className="text-neutral-600"> · </span>
                      <span className={okAcc ? "text-neutral-400" : "text-destructive-500"}>
                        {sp.accuracyPercent}%
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
