"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

type Props = {
  memberGroups: string[];
};

const PERIODS = [
  { value: "today",  label: "Hoje" },
  { value: "7d",     label: "Ultimos 7 dias" },
  { value: "30d",    label: "Ultimos 30 dias" },
  { value: "90d",    label: "Ultimos 90 dias" },
];

export function TransitionsFilters({ memberGroups }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const currentPeriod = params.get("period") ?? "30d";
  const currentGroup  = params.get("memberGroup") ?? "";
  const includeAll    = params.get("includeAllTransitions") === "true";

  function updateParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    startTransition(() => {
      router.push(`?${next.toString()}`);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-800/60 bg-background-secondary p-4">
      <label className="flex items-center gap-2 text-xs text-neutral-400">
        Periodo
        <select
          value={currentPeriod}
          onChange={(e) => updateParam("period", e.target.value)}
          className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-neutral-200"
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-xs text-neutral-400">
        Turma
        <select
          value={currentGroup}
          onChange={(e) => updateParam("memberGroup", e.target.value || null)}
          className="rounded-md border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm text-neutral-200 max-w-xs"
        >
          <option value="">Todas</option>
          {memberGroups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2 text-xs text-neutral-400">
        <input
          type="checkbox"
          checked={includeAll}
          onChange={(e) => updateParam("includeAllTransitions", e.target.checked ? "true" : null)}
          className="h-4 w-4 rounded border-neutral-700 bg-neutral-900"
        />
        Incluir cancelamentos
      </label>

      {pending && <span className="text-xs text-neutral-500">atualizando...</span>}
    </div>
  );
}
