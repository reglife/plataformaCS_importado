"use client";

import { useState } from "react";
import type {
  BuyinClass,
  CareerStatsData,
  PlayergroupEvolutionData,
  ProfitMonitorData,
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

type ViewMode = "evolution" | "career";

function fmtDate(iso: string | null): string {
  if (!iso) return "sem dados";
  // Parse manual pra evitar drift de UTC (idem EvolutionTab.fmtDate).
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function ProfitMonitor({
  snapshotData,
  evolutionData,
  evolutionError,
  careerData,
  careerError,
}: Props) {
  const [view, setView] = useState<ViewMode>("evolution");
  const [search, setSearch] = useState("");
  const [classes, setClasses] = useState<Set<BuyinClass>>(
    () => new Set(ALL_CLASSES)
  );

  const toggleClass = (c: BuyinClass) => {
    setClasses((prev) => {
      const next = new Set(prev);
      if (next.has(c)) {
        if (next.size > 1) next.delete(c);
      } else next.add(c);
      return next;
    });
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

      {view === "evolution" && (
        <Toolbar
          search={search}
          onSearchChange={setSearch}
          classes={classes}
          onToggleClass={toggleClass}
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
