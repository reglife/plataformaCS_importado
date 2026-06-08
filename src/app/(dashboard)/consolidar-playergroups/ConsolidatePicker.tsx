"use client";

import { useMemo, useState } from "react";
import {
  Search,
  CheckSquare,
  Loader2,
  CheckCircle2,
  XCircle,
  Users2,
  Download,
  AlertTriangle,
  GitMerge,
  ShieldAlert,
  EyeOff,
  Eye,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type {
  PlayergroupListItem,
  PlayergroupValidationCategory,
} from "@/lib/ranking-db";

const TARGET = "RegLife-COM";
const MAX_SOURCES = 1000;

interface SourceError {
  playergroup_origem: string;
  erro: string;
  status: number;
}

interface RunResponse {
  success: boolean;
  error?: string;
  target?: string;
  total_playergroups?: number;
  total_playergroups_ok?: number;
  total_nicks_unicos?: number;
  total_success?: number;
  total_errors?: number;
  total_source_errors?: number;
  source_errors?: SourceError[];
  download_success_url?: string;
  download_error_url?: string;
}

type Phase = "idle" | "processing" | "done";

interface CategoryStyle {
  label: string;
  variant: "success" | "warning" | "danger" | "secondary";
}

function categoryStyle(c: PlayergroupValidationCategory | null): CategoryStyle {
  switch (c) {
    case "OK":
      return { label: "OK", variant: "success" };
    case "OPT_OUT":
      return { label: "OPT-OUT", variant: "warning" };
    case "NOT_FOUND":
      return { label: "NAO ENCONTRADO", variant: "danger" };
    case "EMPTY":
      return { label: "VAZIO", variant: "secondary" };
    case "OTHER":
      return { label: "ERRO", variant: "secondary" };
    default:
      return { label: "SEM VALIDACAO", variant: "secondary" };
  }
}

export function ConsolidatePicker({
  initial,
  loadError,
}: {
  initial: PlayergroupListItem[];
  loadError: string | null;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<RunResponse | null>(null);
  const [showNotFound, setShowNotFound] = useState(false);

  // Conta cada categoria pra exibir resumo
  const counts = useMemo(() => {
    const c = {
      total: initial.length,
      OK: 0,
      OPT_OUT: 0,
      NOT_FOUND: 0,
      EMPTY: 0,
      OTHER: 0,
      unvalidated: 0,
    };
    for (const r of initial) {
      if (r.category === null) c.unvalidated += 1;
      else c[r.category] += 1;
    }
    return c;
  }, [initial]);

  const optOuts = useMemo(
    () => initial.filter((r) => r.category === "OPT_OUT"),
    [initial]
  );

  // Lista principal: aplica busca; oculta NOT_FOUND quando showNotFound=false
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initial.filter((r) => {
      if (!showNotFound && r.category === "NOT_FOUND") return false;
      if (!q) return true;
      return (
        r.nickname.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q)
      );
    });
  }, [initial, search, showNotFound]);

  const toggle = (nickname: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(nickname)) next.delete(nickname);
      else next.add(nickname);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of filtered) next.add(r.nickname);
      return next;
    });
  };

  const selectOnlyOk = () => {
    setSelected(() => {
      const next = new Set<string>();
      for (const r of filtered) {
        if (r.category === "OK") next.add(r.nickname);
      }
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  const canRun =
    selected.size > 0 && selected.size <= MAX_SOURCES && phase === "idle";

  const run = async () => {
    setErrorMsg(null);
    setResult(null);
    setPhase("processing");
    try {
      const res = await fetch("/api/consolidar-playergroups/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playergroups: Array.from(selected) }),
      });
      const data: RunResponse = await res.json();
      if (!data.success) {
        setErrorMsg(data.error || "Erro ao consolidar");
        setPhase("idle");
        return;
      }
      setResult(data);
      setPhase("done");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro de conexao");
      setPhase("idle");
    }
  };

  if (loadError) {
    return (
      <Card className="p-4 border-danger-500/40 bg-danger-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-danger-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-danger-500">
            Erro ao carregar lista do banco: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  return (
    <>
      {errorMsg && (
        <Card className="p-4 border-danger-500/40 bg-danger-500/10">
          <div className="flex items-start gap-3">
            <XCircle className="h-5 w-5 text-danger-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-danger-500">{errorMsg}</div>
          </div>
        </Card>
      )}

      {phase === "idle" && (
        <>
          {/* Resumo de validacao */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">
                Estado dos playergroups
              </h3>
              {counts.unvalidated > 0 && (
                <Badge variant="secondary" className="text-[10px]">
                  {counts.unvalidated} sem validacao - rode `npx tsx
                  scripts/validate-all-playergroups.ts`
                </Badge>
              )}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-lg bg-success-500/10 border border-success-500/30 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-success-500">
                  OK
                </p>
                <p className="text-lg font-bold text-success-500">
                  {counts.OK}
                </p>
              </div>
              <div className="rounded-lg bg-warning-500/10 border border-warning-500/30 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-warning-500">
                  Opt-out
                </p>
                <p className="text-lg font-bold text-warning-500">
                  {counts.OPT_OUT}
                </p>
              </div>
              <div className="rounded-lg bg-danger-500/10 border border-danger-500/30 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-danger-500">
                  Nao encontrado
                </p>
                <p className="text-lg font-bold text-danger-500">
                  {counts.NOT_FOUND}
                </p>
              </div>
              <div className="rounded-lg bg-neutral-800/40 border border-neutral-700/40 px-3 py-2">
                <p className="text-[10px] uppercase tracking-wider text-neutral-400">
                  Total
                </p>
                <p className="text-lg font-bold text-neutral-100">
                  {counts.total}
                </p>
              </div>
            </div>
          </Card>

          {/* Picker */}
          <Card className="p-5">
            <div className="flex items-center gap-2 mb-3">
              <Search className="h-4 w-4 text-neutral-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome ou nickname..."
                className="h-9"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={selectAllVisible}
                >
                  <CheckSquare className="h-4 w-4" />
                  Selecionar visiveis ({filtered.length})
                </Button>
                <Button
                  variant="success"
                  size="sm"
                  onClick={selectOnlyOk}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Apenas OK ({filtered.filter((r) => r.category === "OK").length})
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearSelection}
                  disabled={selected.size === 0}
                >
                  Limpar selecao
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowNotFound((v) => !v)}
                >
                  {showNotFound ? (
                    <>
                      <EyeOff className="h-4 w-4" />
                      Ocultar nao encontrados
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4" />
                      Mostrar nao encontrados ({counts.NOT_FOUND})
                    </>
                  )}
                </Button>
              </div>
              <Badge variant={selected.size > MAX_SOURCES ? "danger" : "secondary"}>
                {selected.size} selecionado{selected.size === 1 ? "" : "s"} (max{" "}
                {MAX_SOURCES})
              </Badge>
            </div>

            <div className="max-h-[480px] overflow-y-auto border border-neutral-800/60 rounded-lg divide-y divide-neutral-800/60">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-sm text-neutral-500">
                  Nenhum playergroup encontrado.
                </div>
              ) : (
                filtered.map((r) => {
                  const checked = selected.has(r.nickname);
                  const style = categoryStyle(r.category);
                  return (
                    <label
                      key={r.nickname}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-neutral-900/60 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(r.nickname)}
                        className="h-4 w-4 accent-primary-500"
                      />
                      <Badge
                        variant={style.variant}
                        className="text-[9px] w-[110px] justify-center shrink-0"
                      >
                        {style.label}
                      </Badge>
                      <span className="text-sm text-neutral-100 truncate">
                        {r.nickname}
                      </span>
                      <span className="text-xs text-neutral-500 truncate ml-auto">
                        {r.name}
                      </span>
                    </label>
                  );
                })
              )}
            </div>

            <div className="mt-5 flex items-center justify-between">
              <p className="text-[11px] text-neutral-500">
                Os nicks serao adicionados ao playergroup{" "}
                <code className="text-primary-500">{TARGET}</code> na SharkScope.
              </p>
              <Button onClick={run} disabled={!canRun} className="h-9 px-5">
                <GitMerge className="h-4 w-4" />
                Consolidar {selected.size} em {TARGET}
              </Button>
            </div>

            {selected.size > MAX_SOURCES && (
              <Card className="p-3 mt-3 border-warning-500/40 bg-warning-500/10">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-warning-500 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-warning-500">
                    Limite de {MAX_SOURCES} playergroups por execucao excedido.
                    Desmarque {selected.size - MAX_SOURCES} pra continuar.
                  </div>
                </div>
              </Card>
            )}
          </Card>

          {/* Watchlist OPT_OUT embutida */}
          {optOuts.length > 0 && (
            <Card className="p-4 border-warning-500/40 bg-warning-500/5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-warning-500" />
                  <h3 className="text-sm font-semibold text-warning-500">
                    Alunos com Opt-Out na SharkScope
                  </h3>
                </div>
                <Badge variant="warning">{optOuts.length}</Badge>
              </div>
              <p className="text-[11px] text-neutral-400 mb-3">
                Estes playergroups tem pelo menos 1 nick com{" "}
                <code>optedin=false</code> na SharkScope, entao o profit nao
                aparece (mensagem &quot;Optar participar&quot;). O CS pode contatar o
                aluno pra pedir o opt-in. Eles ainda podem ser consolidados — os
                nicks sao adicionados normalmente ao{" "}
                <code className="text-warning-500">{TARGET}</code>.
              </p>
              <div className="max-h-[300px] overflow-y-auto border border-warning-500/20 rounded-lg divide-y divide-warning-500/10">
                {optOuts.map((r) => (
                  <div
                    key={r.nickname}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-neutral-100 truncate">{r.name}</p>
                      <p className="text-[10px] text-neutral-500 truncate">
                        {r.nickname}
                      </p>
                    </div>
                    <a
                      href={`https://www.sharkscope.com/#Find-Player-Group//playergroup=${encodeURIComponent(r.nickname)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-warning-500 hover:underline whitespace-nowrap"
                    >
                      ver no SharkScope &rarr;
                    </a>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      {phase === "processing" && (
        <Card className="p-10">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm text-neutral-300">
              Buscando membros e adicionando em{" "}
              <code className="text-primary-500">{TARGET}</code>...
            </p>
            <p className="text-xs text-neutral-500">
              Isso pode levar alguns minutos.
            </p>
          </div>
        </Card>
      )}

      {phase === "done" && result && (
        <>
          <div className="grid grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    PlayerGroups OK
                  </p>
                  <p className="text-2xl font-bold text-primary-500 mt-1">
                    {result.total_playergroups_ok ?? 0} /{" "}
                    {result.total_playergroups ?? 0}
                  </p>
                </div>
                <GitMerge className="h-5 w-5 text-primary-500" />
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Nicks unicos
                  </p>
                  <p className="text-2xl font-bold text-neutral-100 mt-1">
                    {result.total_nicks_unicos ?? 0}
                  </p>
                </div>
                <Users2 className="h-5 w-5 text-neutral-400" />
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Sucessos
                  </p>
                  <p className="text-2xl font-bold text-success-500 mt-1">
                    {result.total_success ?? 0}
                  </p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-success-500" />
              </div>
            </Card>
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Erros
                  </p>
                  <p className="text-2xl font-bold text-danger-500 mt-1">
                    {result.total_errors ?? 0}
                  </p>
                </div>
                <XCircle className="h-5 w-5 text-danger-500" />
              </div>
            </Card>
          </div>

          {(result.source_errors?.length ?? 0) > 0 && (
            <Card className="p-4 border-warning-500/40 bg-warning-500/10">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-warning-500 mb-2">
                Playergroups com erro de fetch ({result.source_errors?.length})
              </h3>
              <div className="max-h-[200px] overflow-y-auto space-y-1">
                {result.source_errors?.map((e) => (
                  <div
                    key={e.playergroup_origem}
                    className="text-xs text-neutral-300 flex items-center justify-between"
                  >
                    <span className="truncate">{e.playergroup_origem}</span>
                    <span className="text-neutral-500 ml-2">{e.erro}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400 mb-3">
              Baixar relatorios
            </h3>
            <div className="flex gap-2 flex-wrap">
              <a
                href={result.download_success_url}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-success-500/40 bg-success-500/10 text-success-500 text-sm font-medium hover:bg-success-500/20"
              >
                <Download className="h-4 w-4" />
                Sucessos.csv
              </a>
              <a
                href={result.download_error_url}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-danger-500/40 bg-danger-500/10 text-danger-500 text-sm font-medium hover:bg-danger-500/20"
              >
                <Download className="h-4 w-4" />
                Erros.csv
              </a>
            </div>
          </Card>

          <div>
            <Button
              variant="secondary"
              onClick={() => {
                setPhase("idle");
                setResult(null);
                setSelected(new Set());
              }}
            >
              Consolidar outro lote
            </Button>
          </div>
        </>
      )}
    </>
  );
}
