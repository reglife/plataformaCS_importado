"use client";

import { useCallback, useRef, useState } from "react";
import {
  Upload,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  XCircle,
  Users2,
  Download,
  AlertTriangle,
  Database,
  SkipForward,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface PlayerGroup {
  nome_jogador: string;
  playergroup: string;
  nicks: { site: string; nick: string }[];
}

interface SkippedGroup {
  playergroup: string;
  nome_jogador: string;
}

interface UploadResponse {
  success: boolean;
  error?: string;
  token?: string;
  playergroups?: PlayerGroup[];
  skipped?: SkippedGroup[];
  total_success?: number;
  total_errors?: number;
  total_skipped?: number;
  truncated?: boolean;
  dedup_available?: boolean;
  download_success_url?: string;
  download_error_url?: string;
}

interface ConfirmResponse {
  success: boolean;
  inserted?: number;
  errors?: string[];
  error?: string;
  data?: { id: number; name: string; nickname: string; network: string }[];
}

type Phase =
  | "idle"
  | "file-selected"
  | "processing"
  | "results"
  | "confirming"
  | "done";

export default function AtualizaPlayergroupsPage() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [suffix, setSuffix] = useState("-COM");
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [insertErrors, setInsertErrors] = useState<string[]>([]);
  const [result, setResult] = useState<UploadResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setPhase("idle");
    setFile(null);
    setResult(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    setInsertErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onSelectFile = (f: File | null) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!f) {
      setFile(null);
      setPhase("idle");
      return;
    }
    if (!f.name.toLowerCase().endsWith(".csv")) {
      setErrorMsg("Arquivo invalido. Selecione um .csv");
      setFile(null);
      setPhase("idle");
      return;
    }
    setFile(f);
    setPhase("file-selected");
  };

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);
      const f = e.dataTransfer.files?.[0] ?? null;
      onSelectFile(f);
    },
    []
  );

  const process = async () => {
    if (!file) return;
    setPhase("processing");
    setErrorMsg(null);
    setSuccessMsg(null);

    const form = new FormData();
    form.append("file", file);
    form.append("suffix", suffix || "-COM");

    try {
      const res = await fetch("/api/atualiza-playergroups/upload", {
        method: "POST",
        body: form,
      });
      const data: UploadResponse = await res.json();
      if (!data.success) {
        setErrorMsg(data.error || "Erro ao processar arquivo");
        setPhase("file-selected");
        return;
      }
      setResult(data);
      setPhase("results");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro de conexao";
      setErrorMsg(msg);
      setPhase("file-selected");
    }
  };

  const confirmInsert = async () => {
    if (!result?.token) return;
    setPhase("confirming");
    setErrorMsg(null);
    setSuccessMsg(null);
    setInsertErrors([]);

    try {
      const res = await fetch(
        `/api/atualiza-playergroups/confirm-insert?token=${result.token}`,
        { method: "POST" }
      );
      const data: ConfirmResponse = await res.json();
      if (!data.success) {
        setErrorMsg(data.error || "Erro ao inserir no banco");
        setPhase("results");
        return;
      }
      setSuccessMsg(
        `${data.inserted ?? 0} playergroups inseridos com sucesso no banco do Ranking.`
      );
      if (data.errors && data.errors.length > 0) setInsertErrors(data.errors);
      setPhase("done");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro de conexao";
      setErrorMsg(msg);
      setPhase("results");
    }
  };

  return (
    <div className="space-y-5 pb-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-neutral-100">
          Atualiza PlayerGroups
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Suba um CSV com jogadores e nicks por site. A ferramenta cria os
          playergroups na SharkScope e, em seguida, insere no banco do Ranking
          RegLife.
        </p>
      </div>

      {/* Alerts */}
      {errorMsg && (
        <Card className="p-4 border-destructive-500/40 bg-destructive-500/10">
          <div className="flex items-start gap-3">
            <XCircle className="h-5 w-5 text-destructive-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-destructive-500">{errorMsg}</div>
          </div>
        </Card>
      )}
      {successMsg && (
        <Card className="p-4 border-success-500/40 bg-success-500/10">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-success-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-success-500">{successMsg}</div>
          </div>
        </Card>
      )}

      {/* Upload */}
      {(phase === "idle" || phase === "file-selected") && (
        <Card className="p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            className={`relative rounded-xl border-2 border-dashed transition-all px-6 py-10 text-center ${
              isDragging
                ? "border-primary-500 bg-primary-500/5"
                : "border-neutral-700/60 hover:border-neutral-600"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => onSelectFile(e.target.files?.[0] ?? null)}
            />
            <div className="flex flex-col items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-primary-500/10 flex items-center justify-center">
                <Upload className="h-6 w-6 text-primary-500" />
              </div>
              {file ? (
                <div className="flex items-center gap-2 text-sm text-neutral-200">
                  <FileSpreadsheet className="h-4 w-4 text-primary-500" />
                  {file.name}
                  <span className="text-xs text-neutral-500">
                    ({Math.ceil(file.size / 1024)} KB)
                  </span>
                </div>
              ) : (
                <p className="text-sm text-neutral-400">
                  Arraste um CSV ou clique para selecionar
                </p>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                {file ? "Trocar arquivo" : "Selecionar arquivo"}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-4 mt-5 items-end">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-400 mb-1.5">
                Sufixo do PlayerGroup
              </label>
              <Input
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                placeholder="-COM"
              />
              <p className="text-[11px] text-neutral-500 mt-1">
                O nome final fica <code className="text-neutral-300">&lt;Prefixo&gt;{suffix || "-COM"}</code>
              </p>
            </div>
            <Button
              onClick={process}
              disabled={!file}
              className="h-9 px-5"
            >
              Processar arquivo
            </Button>
          </div>

          <div className="mt-5 border-t border-neutral-800/60 pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 mb-2">
              Formato esperado
            </p>
            <pre className="text-[11px] text-neutral-400 bg-neutral-900/60 border border-neutral-800/60 rounded-lg p-3 overflow-x-auto">
{`Jogador,Prefixo,GGPoker,PokerStars,888poker,Winamax
Joao Silva,JS,joao_gg,joaopstars,,
Maria Souza,MS,maria_gg,,maria888,maria_winax`}
            </pre>
            <p className="text-[11px] text-neutral-500 mt-2">
              Cabecalho obrigatorio. Primeira coluna = nome do jogador, segunda =
              prefixo, demais = sites. Aceita separador <code>,</code> ou
              <code>;</code>. Maximo de 1000 linhas por upload.
            </p>
          </div>
        </Card>
      )}

      {/* Processing */}
      {phase === "processing" && (
        <Card className="p-10">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-7 w-7 animate-spin text-primary-500" />
            <p className="text-sm text-neutral-300">
              Processando arquivo e criando playergroups na SharkScope...
            </p>
            <p className="text-xs text-neutral-500">
              Isso pode levar alguns minutos para arquivos grandes.
            </p>
          </div>
        </Card>
      )}

      {/* Results */}
      {(phase === "results" ||
        phase === "confirming" ||
        phase === "done") &&
        result && (
          <>
            {result.truncated && (
              <Card className="p-3 border-warning-500/40 bg-warning-500/10">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-warning-500 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-warning-500">
                    Arquivo grande: foram processadas apenas as primeiras 1000 linhas.
                  </div>
                </div>
              </Card>
            )}

            {result.dedup_available === false && (
              <Card className="p-3 border-warning-500/40 bg-warning-500/10">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-warning-500 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-warning-500">
                    Nao foi possivel consultar o banco do Ranking para checar
                    duplicatas. Playergroups que ja existem podem ter sido criados
                    novamente na SharkScope.
                  </div>
                </div>
              </Card>
            )}

            <div className="grid grid-cols-4 gap-4">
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
              <Card className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                      PlayerGroups
                    </p>
                    <p className="text-2xl font-bold text-primary-500 mt-1">
                      {result.playergroups?.length ?? 0}
                    </p>
                  </div>
                  <Users2 className="h-5 w-5 text-primary-500" />
                </div>
              </Card>
              <Card className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                      Ja existiam
                    </p>
                    <p
                      className="text-2xl font-bold mt-1"
                      style={{ color: "var(--color-warning-500, #f59e0b)" }}
                    >
                      {result.total_skipped ?? 0}
                    </p>
                  </div>
                  <SkipForward className="h-5 w-5 text-warning-500" />
                </div>
              </Card>
            </div>

            {(result.skipped?.length ?? 0) > 0 && (
              <Card className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">
                    Pulados (ja existiam no banco)
                  </h3>
                  <Badge variant="warning" className="text-[10px]">
                    {result.skipped?.length} pulado
                    {(result.skipped?.length ?? 0) === 1 ? "" : "s"}
                  </Badge>
                </div>
                <p className="text-[11px] text-neutral-500 mb-3">
                  Os playergroups abaixo nao foram criados na SharkScope porque
                  ja constam na tabela <code>players</code> do Ranking. Se quiser
                  recriar, remova manualmente do banco e rode o upload de novo.
                </p>
                <div className="max-h-[240px] overflow-y-auto space-y-1.5 pr-1">
                  {result.skipped?.map((s) => (
                    <div
                      key={s.playergroup}
                      className="flex items-center justify-between gap-3 border border-neutral-800/60 rounded-lg px-3 py-2 bg-neutral-900/40"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-warning-500 truncate">
                          {s.playergroup}
                        </p>
                        <p className="text-xs text-neutral-400 truncate">
                          {s.nome_jogador || "Sem nome"}
                        </p>
                      </div>
                      <SkipForward className="h-4 w-4 text-warning-500 flex-shrink-0" />
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">
                  Baixar relatorios
                </h3>
              </div>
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

            <Card className="p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400 mb-3">
                PlayerGroups criados ({result.playergroups?.length ?? 0})
              </h3>
              <div className="max-h-[420px] overflow-y-auto space-y-2 pr-1">
                {result.playergroups?.map((pg) => (
                  <div
                    key={pg.playergroup}
                    className="border border-neutral-800/60 rounded-lg p-3 bg-neutral-900/40"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-primary-500 truncate">
                          {pg.playergroup}
                        </p>
                        <p className="text-xs text-neutral-400 truncate">
                          {pg.nome_jogador || "Sem nome"}
                        </p>
                      </div>
                      <Badge variant="secondary" className="text-[10px]">
                        {pg.nicks.length} nick{pg.nicks.length === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    {pg.nicks.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {pg.nicks.map((n, i) => (
                          <span
                            key={`${pg.playergroup}-${i}`}
                            className="inline-flex items-center gap-1 text-[10px] text-neutral-300 bg-neutral-800/80 border border-neutral-700/60 rounded px-1.5 py-0.5"
                          >
                            <span className="text-neutral-500">{n.site}:</span>
                            <span>{n.nick}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )) || null}
              </div>
            </Card>

            {phase !== "done" && (result.playergroups?.length ?? 0) > 0 && (
              <Card className="p-5 border-primary-500/40 bg-primary-500/5">
                <div className="flex items-start gap-3">
                  <Database className="h-5 w-5 text-primary-500 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <h3 className="text-sm font-semibold text-neutral-100">
                      Inserir no banco do Ranking
                    </h3>
                    <p className="text-xs text-neutral-400 mt-1">
                      Os playergroups acima ja foram criados na SharkScope. Deseja
                      tambem persistir esses registros na tabela{" "}
                      <code className="text-neutral-300">players</code> do
                      Supabase do Ranking RegLife?
                    </p>
                    <div className="flex gap-2 mt-4">
                      <Button
                        variant="success"
                        onClick={confirmInsert}
                        disabled={phase === "confirming"}
                      >
                        {phase === "confirming" ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Inserindo...
                          </>
                        ) : (
                          "Confirmar e inserir"
                        )}
                      </Button>
                      <Button variant="outline" onClick={reset}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            )}

            {phase === "done" && insertErrors.length > 0 && (
              <Card className="p-4 border-warning-500/40 bg-warning-500/10">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-warning-500 flex-shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <h3 className="text-sm font-semibold text-warning-500">
                      Avisos da insercao ({insertErrors.length})
                    </h3>
                    <ul className="mt-2 space-y-1 text-xs text-neutral-300 list-disc pl-4">
                      {insertErrors.map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Card>
            )}

            {phase === "done" && (
              <div>
                <Button variant="secondary" onClick={reset}>
                  Processar outro arquivo
                </Button>
              </div>
            )}
          </>
        )}
    </div>
  );
}
