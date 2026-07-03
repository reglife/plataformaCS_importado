"use client";

import { useMemo, useState } from "react";
import { Target, XCircle, TrendingUp, Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type {
  BuyinClass,
  CareerStatsData,
  PlayergroupEvolutionData,
  ProfitMonitorData,
  ProfitRow,
} from "@/lib/ranking-db";
import { Toolbar } from "./Toolbar";
import { EvolutionTab } from "./EvolutionTab";
import { CareerTab } from "./CareerTab";

interface Props {
  snapshotData: ProfitMonitorData;
  snapshotError: string | null;
  evolutionData: PlayergroupEvolutionData | null;
  evolutionError: string | null;
  careerData: CareerStatsData | null;
  careerError: string | null;
}

const ALL_CLASSES: BuyinClass[] = ["LOW", "MEDIUM", "HIGH"];

type ViewMode = "snapshot" | "evolution" | "career";

function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function fmtDate(iso: string | null): string {
  if (!iso) return "sem dados";
  // Parse manual pra evitar drift de UTC (idem EvolutionTab.fmtDate).
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function sumClasses(
  b: { LOW: number; MEDIUM: number; HIGH: number },
  classes: Set<BuyinClass>
): number {
  let s = 0;
  if (classes.has("LOW")) s += b.LOW;
  if (classes.has("MEDIUM")) s += b.MEDIUM;
  if (classes.has("HIGH")) s += b.HIGH;
  return s;
}

export function ProfitMonitor({
  snapshotData,
  snapshotError,
  evolutionData,
  evolutionError,
  careerData,
  careerError,
}: Props) {
  const [view, setView] = useState<ViewMode>("snapshot");
  const [search, setSearch] = useState("");
  const [classes, setClasses] = useState<Set<BuyinClass>>(
    () => new Set(ALL_CLASSES)
  );
  const [low1k, setLow1k] = useState(500);
  const [high1k, setHigh1k] = useState(1000);
  const [low10k, setLow10k] = useState(7000);
  const [high10k, setHigh10k] = useState(10000);

  const toggleClass = (c: BuyinClass) => {
    setClasses((prev) => {
      const next = new Set(prev);
      if (next.has(c)) {
        if (next.size > 1) next.delete(c);
      } else next.add(c);
      return next;
    });
  };

  const handleThresholdChange = (
    key: "low1k" | "high1k" | "low10k" | "high10k",
    v: number
  ) => {
    if (key === "low1k") setLow1k(v);
    else if (key === "high1k") setHigh1k(v);
    else if (key === "low10k") setLow10k(v);
    else setHigh10k(v);
  };

  return (
    <>
      <div className="text-[11px] text-neutral-500 flex gap-4">
        <span>
          Semestral atualizado em{" "}
          <strong>{fmtDate(snapshotData.last_sync_semestral)}</strong>
        </span>
        <span>
          Mensal atualizado em{" "}
          <strong>{fmtDate(snapshotData.last_sync_mensal)}</strong>
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Visao de gestao de profit"
        className="inline-flex rounded-md border border-neutral-800 bg-background-secondary p-0.5 text-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === "snapshot"}
          onClick={() => setView("snapshot")}
          className={`px-3 py-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/60 ${view === "snapshot" ? "bg-neutral-800 text-neutral-100" : "text-neutral-400 hover:text-neutral-200"}`}
        >
          Snapshot atual
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "evolution"}
          onClick={() => setView("evolution")}
          className={`px-3 py-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/60 ${view === "evolution" ? "bg-neutral-800 text-neutral-100" : "text-neutral-400 hover:text-neutral-200"}`}
        >
          Evolucao desde inscricao
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "career"}
          onClick={() => setView("career")}
          className={`px-3 py-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/60 ${view === "career" ? "bg-neutral-800 text-neutral-100" : "text-neutral-400 hover:text-neutral-200"}`}
        >
          Modo Carreira (ao vivo)
        </button>
      </div>

      {view !== "career" && (
        <Toolbar
          search={search}
          onSearchChange={setSearch}
          classes={classes}
          onToggleClass={toggleClass}
          thresholds={
            view === "snapshot"
              ? {
                  low1k,
                  high1k,
                  low10k,
                  high10k,
                  onChange: handleThresholdChange,
                }
              : undefined
          }
        />
      )}

      {view === "snapshot" && (
        <SnapshotView
          data={snapshotData}
          loadError={snapshotError}
          search={search}
          classes={classes}
          low1k={low1k}
          high1k={high1k}
          low10k={low10k}
          high10k={high10k}
        />
      )}
      {view === "evolution" && (
        <EvolutionTab
          data={evolutionData}
          loadError={evolutionError}
          search={search}
          classes={classes}
        />
      )}
      {view === "career" && (
        <CareerTab data={careerData} loadError={careerError} />
      )}
    </>
  );
}

interface SnapshotViewProps {
  data: ProfitMonitorData;
  loadError: string | null;
  search: string;
  classes: Set<BuyinClass>;
  low1k: number;
  high1k: number;
  low10k: number;
  high10k: number;
}

function SnapshotView({
  data,
  loadError,
  search,
  classes,
  low1k,
  high1k,
  low10k,
  high10k,
}: SnapshotViewProps) {
  const enriched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.rows
      .map((r) => ({
        ...r,
        semestral_total: sumClasses(r.semestral, classes),
        mensal_total: sumClasses(r.mensal, classes),
      }))
      .filter((r) => {
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.nickname.toLowerCase().includes(q)
        );
      });
  }, [data.rows, classes, search]);

  const near1k = useMemo(
    () =>
      enriched
        .filter(
          (r) => r.semestral_total >= low1k && r.semestral_total <= high1k
        )
        .sort(
          (a, b) =>
            1000 - a.semestral_total - (1000 - b.semestral_total)
        ),
    [enriched, low1k, high1k]
  );

  const near10k = useMemo(
    () =>
      enriched
        .filter(
          (r) => r.semestral_total >= low10k && r.semestral_total <= high10k
        )
        .sort(
          (a, b) =>
            10000 - a.semestral_total - (10000 - b.semestral_total)
        ),
    [enriched, low10k, high10k]
  );

  const over10k = useMemo(
    () => enriched.filter((r) => r.semestral_total >= 10000).length,
    [enriched]
  );

  if (loadError) {
    return (
      <Card className="p-4 border-danger-500/40 bg-danger-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-danger-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-danger-500">
            Erro ao carregar dados do Ranking: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  if (data.rows.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-neutral-500">
        Nenhum sync de rankings encontrado.
      </Card>
    );
  }

  return (
    <>
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Em alcance de 1k
              </p>
              <p className="text-2xl font-bold text-primary-500 mt-1">
                {near1k.length}
              </p>
            </div>
            <Target className="h-5 w-5 text-primary-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Em alcance de 10k
              </p>
              <p className="text-2xl font-bold text-success-500 mt-1">
                {near10k.length}
              </p>
            </div>
            <TrendingUp className="h-5 w-5 text-success-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Acima de 10k
              </p>
              <p className="text-2xl font-bold text-neutral-100 mt-1">
                {over10k}
              </p>
            </div>
            <Trophy className="h-5 w-5 text-neutral-400" />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WatchlistCard
          title="Proximos de USD 1k"
          milestone={1000}
          rows={near1k}
          accent="primary"
        />
        <WatchlistCard
          title="Proximos de USD 10k"
          milestone={10000}
          rows={near10k}
          accent="success"
        />
      </div>
    </>
  );
}

interface WatchlistCardProps {
  title: string;
  milestone: number;
  rows: (ProfitRow & { semestral_total: number; mensal_total: number })[];
  accent: "primary" | "success";
}

function WatchlistCard({ title, milestone, rows, accent }: WatchlistCardProps) {
  const accentClass =
    accent === "primary" ? "text-primary-500" : "text-success-500";
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className={`text-sm font-semibold ${accentClass}`}>{title}</h3>
        <Badge variant="secondary">{rows.length}</Badge>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-neutral-500 py-6 text-center">
          Nenhum jogador na faixa selecionada.
        </p>
      ) : (
        <div className="max-h-[520px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-background-secondary">
              <tr className="text-left text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800/60">
                <th className="py-2 pr-2">Aluno</th>
                <th className="py-2 px-2 text-right">Semestral</th>
                <th className="py-2 px-2 text-right">Mensal</th>
                <th className="py-2 pl-2 text-right">Faltam</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const missing = Math.max(0, milestone - r.semestral_total);
                return (
                  <tr
                    key={r.player_id}
                    className="border-b border-neutral-800/40 hover:bg-neutral-900/40"
                  >
                    <td className="py-2 pr-2 min-w-0">
                      <div className="text-neutral-100 truncate">{r.name}</div>
                      <div className="text-[10px] text-neutral-500 truncate">
                        {r.nickname}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-right text-neutral-100 tabular-nums">
                      {fmtUsd(r.semestral_total)}
                    </td>
                    <td className="py-2 px-2 text-right text-neutral-400 tabular-nums">
                      {fmtUsd(r.mensal_total)}
                    </td>
                    <td
                      className={`py-2 pl-2 text-right tabular-nums font-medium ${accentClass}`}
                    >
                      {fmtUsd(missing)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
