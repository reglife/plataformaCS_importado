"use client";

import { useMemo, useState, useCallback, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  DollarSign,
  Activity,
  RefreshCw,
  Search,
  XCircle,
  Target,
  TrendingUp,
  Trophy,
  Dices,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { CareerStatsData, CareerStatsRow } from "@/lib/ranking-db";

interface Props {
  data: CareerStatsData | null;
  loadError: string | null;
}

type SortKey = "name" | "inscription_at" | "profit" | "tournaments" | "fetched_at";
type SortDir = "asc" | "desc";
type WindowMode = "since_inscription" | "last_30d";

const BATCH_SIZE = 20;

// Estado local sobreposto (feedback imediato durante o refresh, antes do router.refresh).
interface Overlay {
  profit: number | null;
  tournaments: number | null;
  fetched_at: string | null;
  fetch_status: "ok" | "error";
  fetch_error: string | null;
}

interface Progress {
  running: boolean;
  done: number;
  total: number;
  ok: number;
  errors: number;
}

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
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function relativeTime(iso: string | null): string {
  if (!iso) return "nunca";
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  if (!Number.isFinite(diff)) return "";
  const min = Math.floor(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const days = Math.floor(h / 24);
  return `há ${days} d`;
}

export function CareerTab({ data, loadError }: Props) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [onlyNever, setOnlyNever] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("profit");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [windowMode, setWindowMode] = useState<WindowMode>("since_inscription");
  const [overlay, setOverlay] = useState<Map<string, Overlay>>(new Map());
  const [progress, setProgress] = useState<Progress>({
    running: false,
    done: 0,
    total: 0,
    ok: 0,
    errors: 0,
  });

  // Aplica o overlay local sobre as linhas vindas do servidor.
  // No modo "últimos 30 dias" os dados são só ao vivo (não persistidos), então
  // as linhas sem overlay não podem exibir os números "desde inscrição" do banco:
  // ficam em branco até serem consultadas nessa janela.
  const baseRows: CareerStatsRow[] = useMemo(() => {
    if (!data) return [];
    const live = windowMode === "last_30d";
    if (overlay.size === 0 && !live) return data.rows;
    return data.rows.map((r) => {
      const o = overlay.get(r.nickname);
      if (!o) {
        if (!live) return r;
        return {
          ...r,
          profit: null,
          tournaments: null,
          fetched_at: null,
          fetch_status: null,
          fetch_error: null,
        };
      }
      return {
        ...r,
        profit: o.profit,
        tournaments: o.tournaments,
        fetched_at: o.fetched_at,
        fetch_status: o.fetch_status,
        fetch_error: o.fetch_error,
      };
    });
  }, [data, overlay, windowMode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseRows.filter((r) => {
      if (onlyNever && r.fetched_at) return false;
      if (!q) return true;
      return (
        (r.name ?? "").toLowerCase().includes(q) ||
        r.nickname.toLowerCase().includes(q)
      );
    });
  }, [baseRows, search, onlyNever]);

  const sorted = useMemo(() => {
    const sign = sortDir === "asc" ? 1 : -1;
    const copy = [...filtered];
    const nullsLast = (a: number | null, b: number | null): number | null => {
      if (a == null && b == null) return 0;
      if (a == null) return 1; // nulos sempre por ultimo, independente da direcao
      if (b == null) return -1;
      return null;
    };
    copy.sort((a, b) => {
      switch (sortKey) {
        case "name":
          return sign * (a.name ?? "").localeCompare(b.name ?? "");
        case "inscription_at":
          return sign * a.inscription_at.localeCompare(b.inscription_at);
        case "profit": {
          const n = nullsLast(a.profit, b.profit);
          return n ?? sign * ((a.profit as number) - (b.profit as number));
        }
        case "tournaments": {
          const n = nullsLast(a.tournaments, b.tournaments);
          return (
            n ?? sign * ((a.tournaments as number) - (b.tournaments as number))
          );
        }
        case "fetched_at": {
          const av = a.fetched_at ? Date.parse(a.fetched_at) : null;
          const bv = b.fetched_at ? Date.parse(b.fetched_at) : null;
          const n = nullsLast(av, bv);
          return n ?? sign * ((av as number) - (bv as number));
        }
      }
    });
    return copy;
  }, [filtered, sortKey, sortDir]);

  const totals = useMemo(() => {
    let profit = 0;
    let tournaments = 0;
    let withData = 0;
    for (const r of filtered) {
      if (r.fetch_status === "ok" && r.profit != null) {
        profit += r.profit;
        tournaments += r.tournaments ?? 0;
        withData++;
      }
    }
    return { profit, tournaments, withData };
  }, [filtered]);

  // Marcos de profit (periodo) e de jogos (torneios), so linhas com dados ok.
  // Profit: em alcance de 1k = 750..999, de 10k = 9000..9999, acima de 10k >= 10000.
  // Jogos: proximo de 500 = 400..499, acima de 500 > 500,
  //        proximo de 2 mil = 1500..1999, acima de 2 mil > 2000.
  const milestones = useMemo(() => {
    let near1k = 0;
    let near10k = 0;
    let over10k = 0;
    let near500g = 0;
    let over500g = 0;
    let near2kg = 0;
    let over2kg = 0;
    for (const r of filtered) {
      if (r.fetch_status !== "ok") continue;
      const p = r.profit;
      if (p != null) {
        if (p >= 750 && p < 1000) near1k++;
        if (p >= 9000 && p < 10000) near10k++;
        if (p >= 10000) over10k++;
      }
      const t = r.tournaments;
      if (t != null) {
        if (t >= 400 && t < 500) near500g++;
        if (t > 500) over500g++;
        if (t >= 1500 && t < 2000) near2kg++;
        if (t > 2000) over2kg++;
      }
    }
    return { near1k, near10k, over10k, near500g, over500g, near2kg, over2kg };
  }, [filtered]);

  const runRefresh = useCallback(
    async (nicknames: string[]) => {
      if (nicknames.length === 0 || progress.running) return;
      setProgress({
        running: true,
        done: 0,
        total: nicknames.length,
        ok: 0,
        errors: 0,
      });

      for (let i = 0; i < nicknames.length; i += BATCH_SIZE) {
        const batch = nicknames.slice(i, i + BATCH_SIZE);
        try {
          const resp = await fetch("/api/career-stats/refresh", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nicknames: batch, window: windowMode }),
          });
          const json = (await resp.json()) as {
            results?: Array<{
              nickname: string;
              status: "ok" | "error";
              profit?: number;
              tournaments?: number;
              error?: string;
            }>;
          };
          const results = json.results ?? [];
          const nowIso = new Date().toISOString();
          setOverlay((prev) => {
            const next = new Map(prev);
            for (const r of results) {
              next.set(r.nickname, {
                profit: r.status === "ok" ? r.profit ?? null : null,
                tournaments: r.status === "ok" ? r.tournaments ?? null : null,
                fetched_at: nowIso,
                fetch_status: r.status,
                fetch_error: r.error ?? null,
              });
            }
            return next;
          });
          setProgress((p) => ({
            ...p,
            done: p.done + batch.length,
            ok: p.ok + results.filter((r) => r.status === "ok").length,
            errors: p.errors + results.filter((r) => r.status === "error").length,
          }));
        } catch {
          // lote inteiro falhou (rede) — conta como erros e segue
          setProgress((p) => ({
            ...p,
            done: p.done + batch.length,
            errors: p.errors + batch.length,
          }));
        }
      }

      setProgress((p) => ({ ...p, running: false }));
      // Modo 30 dias é só ao vivo (nada persistido): reconciliar com o banco
      // apagaria os números da janela. Só reconcilia no modo "desde inscrição".
      if (windowMode === "since_inscription") {
        router.refresh(); // reconcilia com o banco
      }
    },
    [progress.running, router, windowMode]
  );

  // Troca de janela: limpa o overlay e o progresso para não misturar números
  // de janelas diferentes na mesma tabela.
  const switchWindow = useCallback(
    (mode: WindowMode) => {
      if (progress.running) return;
      setWindowMode((cur) => {
        if (cur === mode) return cur;
        setOverlay(new Map());
        setProgress({ running: false, done: 0, total: 0, ok: 0, errors: 0 });
        return mode;
      });
    },
    [progress.running]
  );

  const isLast30 = windowMode === "last_30d";

  const handleRefreshAll = () => {
    const nicks = filtered.map((r) => r.nickname);
    if (nicks.length === 0) return;
    const janela = isLast30 ? "últimos 30 dias" : "desde a inscrição";
    const ok = window.confirm(
      `Isso vai consultar ${nicks.length} jogador(es) no SharkScope (janela: ${janela}) e pode gastar créditos. Continuar?`
    );
    if (ok) runRefresh(nicks);
  };

  if (loadError) {
    return (
      <Card className="p-4 border-danger-500/40 bg-danger-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-danger-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-danger-500">
            Erro ao carregar acompanhamento: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  if (!data || data.rows.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-neutral-500 space-y-2">
        <p>Nenhuma inscrição carregada.</p>
        <p className="text-xs">
          Rode{" "}
          <code className="text-neutral-300">
            npx tsx scripts/import-playergroup-inscriptions.ts &lt;xlsx&gt;
          </code>{" "}
          para popular.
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
  const sortInd = (key: SortKey) =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  const pct =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <>
      {/* Toolbar propria (buyin class das outras abas nao se aplica aqui) */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Seletor de janela: desde inscrição (banco) x últimos 30 dias (ao vivo) */}
        <div className="inline-flex rounded-md border border-neutral-800 bg-background-secondary p-0.5">
          <button
            type="button"
            onClick={() => switchWindow("since_inscription")}
            disabled={progress.running}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors disabled:cursor-not-allowed ${
              !isLast30
                ? "bg-primary-500 text-white"
                : "text-neutral-400 hover:text-neutral-100"
            }`}
          >
            Desde inscrição
          </button>
          <button
            type="button"
            onClick={() => switchWindow("last_30d")}
            disabled={progress.running}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors disabled:cursor-not-allowed ${
              isLast30
                ? "bg-primary-500 text-white"
                : "text-neutral-400 hover:text-neutral-100"
            }`}
          >
            Últimos 30 dias
          </button>
        </div>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou nickname..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-background-secondary border border-neutral-800 text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:ring-2 focus:ring-primary-500/60"
          />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-neutral-400 select-none cursor-pointer">
          <input
            type="checkbox"
            checked={onlyNever}
            onChange={(e) => setOnlyNever(e.target.checked)}
            className="accent-primary-500"
          />
          Só nunca atualizados
        </label>
        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={progress.running || filtered.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-primary-500 text-white hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary-500/60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${progress.running ? "animate-spin" : ""}`}
          />
          {progress.running
            ? `Atualizando ${progress.done}/${progress.total}...`
            : `Atualizar ${filtered.length} jogador${filtered.length === 1 ? "" : "es"}`}
        </button>
      </div>

      {progress.running || progress.total > 0 ? (
        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-neutral-800 overflow-hidden">
            <div
              className="h-full bg-primary-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="text-[11px] text-neutral-500">
            {progress.done}/{progress.total} concluídos · {progress.ok} ok ·{" "}
            {progress.errors} erro(s)
          </div>
        </div>
      ) : null}

      {isLast30 ? (
        /* Aviso da janela ao vivo — dados só de sessão, não persistidos. */
        <Card className="p-3 border-primary-500/30 bg-primary-500/5">
          <p className="text-xs text-neutral-400">
            Janela <strong className="text-neutral-100">últimos 30 dias</strong>{" "}
            (ao vivo). Clique em atualizar para consultar o SharkScope nesse
            período — os números não são salvos e valem só para esta sessão. Os
            marcos de longo prazo ficam ocultos aqui.
          </p>
        </Card>
      ) : (
        <>
          {/* Marcos de profit (periodo inscricao -> hoje) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard
              label="Em alcance de 1k"
              value={fmtInt(milestones.near1k)}
              tone="text-primary-500"
              icon={<Target className="h-5 w-5 text-primary-500" />}
            />
            <StatCard
              label="Em alcance de 10k"
              value={fmtInt(milestones.near10k)}
              tone="text-success-500"
              icon={<TrendingUp className="h-5 w-5 text-success-500" />}
            />
            <StatCard
              label="Acima de 10k"
              value={fmtInt(milestones.over10k)}
              tone="text-neutral-100"
              icon={<Trophy className="h-5 w-5 text-neutral-400" />}
            />
          </div>

          {/* Marcos de jogos (torneios no periodo) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Proximos de 500 jogos"
              value={fmtInt(milestones.near500g)}
              tone="text-primary-500"
              icon={<Target className="h-5 w-5 text-primary-500" />}
            />
            <StatCard
              label="Acima de 500 jogos"
              value={fmtInt(milestones.over500g)}
              tone="text-neutral-100"
              icon={<Dices className="h-5 w-5 text-neutral-400" />}
            />
            <StatCard
              label="Proximos de 2 mil jogos"
              value={fmtInt(milestones.near2kg)}
              tone="text-primary-500"
              icon={<Target className="h-5 w-5 text-primary-500" />}
            />
            <StatCard
              label="Acima de 2 mil jogos"
              value={fmtInt(milestones.over2kg)}
              tone="text-success-500"
              icon={<Trophy className="h-5 w-5 text-success-500" />}
            />
          </div>
        </>
      )}

      {/* Cards de resumo (conjunto filtrado) */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Jogadores com dados
              </p>
              <p className="text-2xl font-bold text-neutral-100 mt-1">
                {fmtInt(totals.withData)}
              </p>
            </div>
            <Users className="h-5 w-5 text-neutral-400" />
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                Profit somado
              </p>
              <p
                className={`text-2xl font-bold mt-1 ${totals.profit >= 0 ? "text-success-500" : "text-danger-500"}`}
              >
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
                Torneios somados
              </p>
              <p className="text-2xl font-bold text-primary-500 mt-1">
                {fmtInt(totals.tournaments)}
              </p>
            </div>
            <Activity className="h-5 w-5 text-primary-500" />
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-neutral-100">
            Acompanhamento por jogador{" "}
            {isLast30 ? "(últimos 30 dias)" : "(inscrição → hoje)"}
          </h3>
          <Badge variant="secondary">{sorted.length}</Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800/60">
                <th
                  className="py-2 pr-2 cursor-pointer select-none"
                  onClick={() => handleSort("name")}
                >
                  Aluno{sortInd("name")}
                </th>
                <th
                  className="py-2 px-2 cursor-pointer select-none"
                  onClick={() => handleSort("inscription_at")}
                >
                  Inscrito em{sortInd("inscription_at")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("profit")}
                >
                  Profit (período){sortInd("profit")}
                </th>
                <th
                  className="py-2 px-2 text-right cursor-pointer select-none"
                  onClick={() => handleSort("tournaments")}
                >
                  Torneios{sortInd("tournaments")}
                </th>
                <th
                  className="py-2 px-2 cursor-pointer select-none"
                  onClick={() => handleSort("fetched_at")}
                >
                  Atualizado{sortInd("fetched_at")}
                </th>
                <th className="py-2 pl-2 text-right w-8"></th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => (
                <CareerRow
                  key={r.nickname}
                  row={r}
                  busy={progress.running}
                  onRefreshOne={() => runRefresh([r.nickname])}
                />
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function StatCard({
  label,
  value,
  icon,
  tone = "text-neutral-100",
}: {
  label: string;
  value: string;
  icon: ReactNode;
  tone?: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
            {label}
          </p>
          <p className={`text-2xl font-bold mt-1 ${tone}`}>{value}</p>
        </div>
        {icon}
      </div>
    </Card>
  );
}

function CareerRow({
  row,
  busy,
  onRefreshOne,
}: {
  row: CareerStatsRow;
  busy: boolean;
  onRefreshOne: () => void;
}) {
  const hasData = row.fetched_at != null;
  const isError = row.fetch_status === "error";
  return (
    <tr className="border-b border-neutral-800/40 hover:bg-neutral-900/40">
      <td className="py-2 pr-2 min-w-0">
        <div className="text-neutral-100 truncate">{row.name ?? "Sem nome"}</div>
        <div className="text-[10px] text-neutral-500 truncate">
          {row.nickname}
        </div>
      </td>
      <td className="py-2 px-2 text-neutral-400 whitespace-nowrap">
        {fmtDate(row.inscription_at)}
      </td>
      <td className="py-2 px-2 text-right tabular-nums font-medium whitespace-nowrap">
        {isError ? (
          <Badge variant="danger" className="text-[9px]" title={row.fetch_error ?? ""}>
            erro
          </Badge>
        ) : row.profit == null ? (
          <span className="text-neutral-600">—</span>
        ) : (
          <span
            className={row.profit >= 0 ? "text-success-500" : "text-danger-500"}
          >
            {fmtUsd(row.profit)}
          </span>
        )}
      </td>
      <td className="py-2 px-2 text-right tabular-nums text-neutral-100">
        {row.tournaments == null ? (
          <span className="text-neutral-600">—</span>
        ) : (
          fmtInt(row.tournaments)
        )}
      </td>
      <td className="py-2 px-2 whitespace-nowrap">
        {hasData ? (
          <span className="text-neutral-400" title={row.range_to ? `até ${fmtDate(row.range_to)}` : ""}>
            {relativeTime(row.fetched_at)}
          </span>
        ) : (
          <Badge variant="secondary" className="text-[9px]">
            nunca atualizado
          </Badge>
        )}
      </td>
      <td className="py-2 pl-2 text-right">
        <button
          type="button"
          onClick={onRefreshOne}
          disabled={busy}
          title="Atualizar este jogador"
          className="text-neutral-500 hover:text-primary-500 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </td>
    </tr>
  );
}
