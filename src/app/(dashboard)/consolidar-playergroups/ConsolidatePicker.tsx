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
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const TARGET = "RegLife-COM";
const MAX_SOURCES = 1000;

interface Row { nickname: string; name: string }

interface SourceError { playergroup_origem: string; erro: string; status: number }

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

export function ConsolidatePicker({
  initial,
  loadError,
}: {
  initial: Row[];
  loadError: string | null;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<RunResponse | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return initial;
    return initial.filter(
      (r) =>
        r.nickname.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q)
    );
  }, [initial, search]);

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
      <Card className="p-4 border-destructive-500/40 bg-destructive-500/10">
        <div className="flex items-start gap-3">
          <XCircle className="h-5 w-5 text-destructive-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-destructive-500">
            Erro ao carregar lista do banco: {loadError}
          </div>
        </div>
      </Card>
    );
  }

  return (
    <>
      {errorMsg && (
        <Card className="p-4 border-destructive-500/40 bg-destructive-500/10">
          <div className="flex items-start gap-3">
            <XCircle className="h-5 w-5 text-destructive-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-destructive-500">{errorMsg}</div>
          </div>
        </Card>
      )}

      {phase === "idle" && (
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

          <div className="flex items-center justify-between mb-3">
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={selectAllVisible}
                disabled={phase === "processing"}
              >
                <CheckSquare className="h-4 w-4" />
                Selecionar visiveis ({filtered.length})
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearSelection}
                disabled={selected.size === 0 || phase === "processing"}
              >
                Limpar selecao
              </Button>
            </div>
            <Badge variant={selected.size > MAX_SOURCES ? "danger" : "secondary"}>
              {selected.size} selecionado{selected.size === 1 ? "" : "s"} (max {MAX_SOURCES})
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
                      disabled={phase === "processing"}
                    />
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
              {phase === "processing" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Consolidando...
                </>
              ) : (
                <>
                  <GitMerge className="h-4 w-4" />
                  Consolidar {selected.size} em {TARGET}
                </>
              )}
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
                    {result.total_playergroups_ok ?? 0} / {result.total_playergroups ?? 0}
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
                  <p className="text-2xl font-bold text-destructive-500 mt-1">
                    {result.total_errors ?? 0}
                  </p>
                </div>
                <XCircle className="h-5 w-5 text-destructive-500" />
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
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-destructive-500/40 bg-destructive-500/10 text-destructive-500 text-sm font-medium hover:bg-destructive-500/20"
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
