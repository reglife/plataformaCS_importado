"use client";

import { useMemo, useState } from "react";
import { Target, Search, XCircle, TrendingUp, Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type {
  BuyinClass,
  ProfitMonitorData,
  ProfitRow,
} from "@/lib/ranking-db";

interface Props {
  data: ProfitMonitorData;
  loadError: string | null;
}

const ALL_CLASSES: BuyinClass[] = ["LOW", "MEDIUM", "HIGH"];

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
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR");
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

export function ProfitMonitor({ data, loadError }: Props) {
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
      <div className="text-[11px] text-neutral-500 flex gap-4">
        <span>
          Semestral atualizado em{" "}
          <strong>{fmtDate(data.last_sync_semestral)}</strong>
        </span>
        <span>
          Mensal atualizado em <strong>{fmtDate(data.last_sync_mensal)}</strong>
        </span>
      </div>

      <Card className="p-4 space-y-4">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-neutral-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou nickname..."
            className="h-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              Buyin classes:
            </span>
            {ALL_CLASSES.map((c) => (
              <label
                key={c}
                className="flex items-center gap-1.5 text-xs text-neutral-300 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={classes.has(c)}
                  onChange={() => toggleClass(c)}
                  className="h-3.5 w-3.5 accent-primary-500"
                />
                {c}
              </label>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <span className="font-semibold text-neutral-300">1k:</span>
            de
            <Input
              type="number"
              value={low1k}
              onChange={(e) => setLow1k(Number(e.target.value) || 0)}
              className="h-7 w-20 text-xs"
            />
            a
            <Input
              type="number"
              value={high1k}
              onChange={(e) => setHigh1k(Number(e.target.value) || 0)}
              className="h-7 w-20 text-xs"
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <span className="font-semibold text-neutral-300">10k:</span>
            de
            <Input
              type="number"
              value={low10k}
              onChange={(e) => setLow10k(Number(e.target.value) || 0)}
              className="h-7 w-24 text-xs"
            />
            a
            <Input
              type="number"
              value={high10k}
              onChange={(e) => setHigh10k(Number(e.target.value) || 0)}
              className="h-7 w-24 text-xs"
            />
          </div>
        </div>
      </Card>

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
