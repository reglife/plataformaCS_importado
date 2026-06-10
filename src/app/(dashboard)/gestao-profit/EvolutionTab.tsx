"use client";

import { useMemo, useState } from "react";
import { Users, DollarSign, Activity, ChevronDown, ChevronRight, XCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type {
  BuyinClass,
  PlayergroupEvolutionData,
  PlayergroupEvolutionRow,
  ProfitBreakdown,
} from "@/lib/ranking-db";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

interface Props {
  data: PlayergroupEvolutionData | null;
  loadError: string | null;
  search: string;
  classes: Set<BuyinClass>;
}

type SortKey = "name" | "inscription_at" | "profit_since" | "entries_since" | "last_month";

function fmtUsd(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

function fmtInt(n: number): string {
  return n.toLocaleString("pt-BR");
}

function fmtDate(iso: string): string {
  // Parse manual pra evitar drift de UTC: new Date('YYYY-MM-DD') interpreta como
  // UTC midnight, e toLocaleDateString('pt-BR') renderiza no fuso local (UTC-3),
  // o que faria todas as datas mostrarem o dia anterior.
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function sumBreakdown(b: ProfitBreakdown, classes: Set<BuyinClass>): number {
  let s = 0;
  if (classes.has("LOW")) s += b.LOW;
  if (classes.has("MEDIUM")) s += b.MEDIUM;
  if (classes.has("HIGH")) s += b.HIGH;
  return s;
}

interface EnrichedRow extends PlayergroupEvolutionRow {
  profit_total: number;
  entries_total: number;
  last_month_total: number;
}

function severeGap(r: EnrichedRow): boolean {
  if (!r.first_snapshot_after_inscription) return true;
  const ins = new Date(r.inscription_at).getTime();
  const first = new Date(r.first_snapshot_after_inscription).getTime();
  const diffDays = (first - ins) / 86400000;
  return diffDays > 35;
}

export function EvolutionTab({ data, loadError, search, classes }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>("profit_since");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const enriched: EnrichedRow[] = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.rows
      .filter((r) => {
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.nickname.toLowerCase().includes(q)
        );
      })
      .map((r) => ({
        ...r,
        profit_total: sumBreakdown(r.profit_since, classes),
        entries_total: sumBreakdown(r.entries_since, classes),
        last_month_total: sumBreakdown(r.last_month_profit, classes),
      }));
  }, [data, search, classes]);

  const sorted = useMemo(() => {
    const sign = sortDir === "asc" ? 1 : -1;
    const copy = [...enriched];
    copy.sort((a, b) => {
      switch (sortKey) {
        case "name":
          return sign * a.name.localeCompare(b.name);
        case "inscription_at":
          return sign * a.inscription_at.localeCompare(b.inscription_at);
        case "profit_since":
          return sign * (a.profit_total - b.profit_total);
        case "entries_since":
          return sign * (a.entries_total - b.entries_total);
        case "last_month":
          return sign * (a.last_month_total - b.last_month_total);
      }
    });
    return copy;
  }, [enriched, sortKey, sortDir]);

  const totals = useMemo(() => {
    let profit = 0;
    let entries = 0;
    for (const r of enriched) {
      profit += r.profit_total;
      entries += r.entries_total;
    }
    return { profit, entries, count: enriched.length };
  }, [enriched]);

  if (loadError) {
    return (
      <Card className="p-4 border-danger-500/40 bg-danger-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-danger-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-danger-500">
            Erro ao carregar evolucao: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  if (!data || data.rows.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-neutral-500 space-y-2">
        <p>Nenhuma inscricao carregada.</p>
        <p className="text-xs">
          Rode <code className="text-neutral-300">npx tsx scripts/import-playergroup-inscriptions.ts &lt;xlsx&gt;</code> para popular.
        </p>
      </Card>
    );
  }

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" || key === "inscription_at" ? "asc" : "desc");
    }
  };

  const toggleExpand = (pid: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  };

  const sortIndicator = (key: SortKey) =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  return (
    <>
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Inscritos com dados
              </p>
              <p className="text-2xl font-bold text-neutral-100 mt-1">
                {fmtInt(totals.count)}
              </p>
            </div>
            <Users className="h-5 w-5 text-neutral-400" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Profit acumulado
              </p>
              <p className="text-2xl font-bold text-success-500 mt-1">
                {fmtUsd(totals.profit)}
              </p>
            </div>
            <DollarSign className="h-5 w-5 text-success-500" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Torneios totais
              </p>
              <p className="text-2xl font-bold text-primary-500 mt-1">
                {fmtInt(totals.entries)}
              </p>
            </div>
            <Activity className="h-5 w-5 text-primary-500" />
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-neutral-100">
            Evolucao por playergroup
          </h3>
          <Badge variant="secondary">{sorted.length}</Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800/60">
                <th className="py-2 pr-2 w-6"></th>
                <th
                  className="py-2 pr-2 cursor-pointer select-none"
                  onClick={() => handleSort("name")}
                >
                  Aluno{sortIndicator("name")}
                </th>
                <th
                  className="py-2 px-2 cursor-pointer select-none"
                  onClick={() => handleSort("inscription_at")}
                >
                  Inscrito em{sortIndicator("inscription_at")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("profit_since")}
                >
                  Profit desde{sortIndicator("profit_since")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("entries_since")}
                >
                  Torneios{sortIndicator("entries_since")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("last_month")}
                >
                  Ultimo mes{sortIndicator("last_month")}
                </th>
                <th className="py-2 pl-2 text-right">Cobertura</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const isExpanded = expanded.has(r.player_id);
                const severe = severeGap(r);
                const partial =
                  !severe && r.months_covered < r.months_expected;
                return (
                  <ExpandableRow
                    key={r.player_id}
                    row={r}
                    classes={classes}
                    isExpanded={isExpanded}
                    severe={severe}
                    partial={partial}
                    onToggle={() => toggleExpand(r.player_id)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

interface ExpandableRowProps {
  row: EnrichedRow;
  classes: Set<BuyinClass>;
  isExpanded: boolean;
  severe: boolean;
  partial: boolean;
  onToggle: () => void;
}

function ExpandableRow({
  row,
  classes,
  isExpanded,
  severe,
  partial,
  onToggle,
}: ExpandableRowProps) {
  return (
    <>
      <tr
        className="border-b border-neutral-800/40 hover:bg-neutral-900/40 cursor-pointer"
        onClick={onToggle}
      >
        <td className="py-2 pr-2 text-neutral-500">
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </td>
        <td className="py-2 pr-2 min-w-0">
          <div className="text-neutral-100 truncate">{row.name}</div>
          <div className="text-[10px] text-neutral-500 truncate">
            {row.nickname}
          </div>
        </td>
        <td className="py-2 px-2 text-neutral-400 whitespace-nowrap">
          {fmtDate(row.inscription_at)}
        </td>
        <td className="py-2 px-2 text-right text-success-500 tabular-nums font-medium">
          {fmtUsd(row.profit_total)}
        </td>
        <td className="py-2 px-2 text-right text-neutral-100 tabular-nums">
          {fmtInt(row.entries_total)}
        </td>
        <td className="py-2 px-2 text-right text-neutral-400 tabular-nums">
          {fmtUsd(row.last_month_total)}
        </td>
        <td className="py-2 pl-2 text-right">
          <span
            className="inline-flex items-center gap-1 tabular-nums"
            title={
              severe
                ? `Inscricao em ${fmtDate(row.inscription_at)}, primeiro snapshot disponivel ${row.first_snapshot_after_inscription ? "em " + fmtDate(row.first_snapshot_after_inscription) : "inexistente"} — historico parcial significativo`
                : partial
                  ? "Faltam snapshots no meio do periodo"
                  : "Cobertura completa"
            }
          >
            <span className="text-neutral-300">
              {row.months_covered}/{row.months_expected || "-"}
            </span>
            {severe && (
              <Badge variant="danger" className="text-[9px] px-1 py-0">
                ⚠⚠
              </Badge>
            )}
            {partial && (
              <Badge variant="warning" className="text-[9px] px-1 py-0">
                ⚠
              </Badge>
            )}
          </span>
        </td>
      </tr>
      {isExpanded && (
        <tr className="bg-neutral-900/30">
          <td colSpan={7} className="px-4 py-3">
            <MonthlyDetail row={row} classes={classes} />
          </td>
        </tr>
      )}
    </>
  );
}

function MonthlyDetail({
  row,
  classes,
}: {
  row: EnrichedRow;
  classes: Set<BuyinClass>;
}) {
  const chartData = useMemo(
    () =>
      row.monthly_series.map((m) => ({
        date: m.date.slice(0, 7), // YYYY-MM
        profit: sumBreakdown(m.profit, classes),
        entries: sumBreakdown(m.entries, classes),
      })),
    [row.monthly_series, classes]
  );

  if (chartData.length === 0) {
    return (
      <p className="text-xs text-neutral-500">Sem snapshots disponiveis.</p>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-4 items-start">
      <div className="h-32 min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
          >
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10, fill: "#737373" }}
              axisLine={{ stroke: "#404040" }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "#737373" }}
              axisLine={{ stroke: "#404040" }}
              tickLine={false}
              width={48}
              tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
            />
            <Tooltip
              contentStyle={{
                background: "#171717",
                border: "1px solid #404040",
                borderRadius: 4,
                fontSize: 11,
              }}
              labelStyle={{ color: "#a3a3a3" }}
              formatter={(v, name) => {
                const num = typeof v === "number" ? v : Number(v) || 0;
                return name === "profit"
                  ? [fmtUsd(num), "Profit"]
                  : [fmtInt(num), "Torneios"];
              }}
            />
            <Line
              type="monotone"
              dataKey="profit"
              stroke="#22c55e"
              strokeWidth={2}
              dot={{ r: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <table className="text-[11px]">
        <thead className="text-neutral-500">
          <tr>
            <th className="pr-4 text-left">Mes</th>
            <th className="pr-4 text-right">Profit</th>
            <th className="text-right">Torneios</th>
          </tr>
        </thead>
        <tbody>
          {row.monthly_series.map((m) => (
            <tr key={m.date}>
              <td className="pr-4 text-neutral-300">{fmtDate(m.date)}</td>
              <td className="pr-4 text-right text-success-500 tabular-nums">
                {fmtUsd(sumBreakdown(m.profit, classes))}
              </td>
              <td className="text-right text-neutral-100 tabular-nums">
                {fmtInt(sumBreakdown(m.entries, classes))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
