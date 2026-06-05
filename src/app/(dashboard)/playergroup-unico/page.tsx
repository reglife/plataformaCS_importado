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
  Layers,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const PLAYERGROUP_NAME = "RegLife-COM";

interface UploadResponse {
  success: boolean;
  error?: string;
  playergroup?: string;
  total_nicks?: number;
  total_success?: number;
  total_errors?: number;
  truncated?: boolean;
  download_success_url?: string;
  download_error_url?: string;
}

type Phase = "idle" | "file-selected" | "processing" | "done";

export default function PlayergroupUnicoPage() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setPhase("idle");
    setFile(null);
    setResult(null);
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onSelectFile = (f: File | null) => {
    setErrorMsg(null);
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

  const onDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0] ?? null;
    onSelectFile(f);
  }, []);

  const process = async () => {
    if (!file) return;
    setPhase("processing");
    setErrorMsg(null);

    const form = new FormData();
    form.append("file", file);

    try {
      const res = await fetch("/api/playergroup-unico/upload", {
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
      setPhase("done");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro de conexao";
      setErrorMsg(msg);
      setPhase("file-selected");
    }
  };

  return (
    <div className="space-y-5 pb-6 max-w-5xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-neutral-100">
          Criar PlayerGroup Unico
        </h1>
        <p className="text-sm text-neutral-500 mt-1">
          Suba um CSV com jogadores e nicks. Todos os nicks serao adicionados ao
          playergroup <code className="text-neutral-300">{PLAYERGROUP_NAME}</code>
          {" "}na SharkScope. Esta pagina nao insere nada no banco do Ranking.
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

          <div className="mt-5 flex justify-end">
            <Button onClick={process} disabled={!file} className="h-9 px-5">
              Processar arquivo
            </Button>
          </div>

          <Card className="p-4 mt-5 border-primary-500/40 bg-primary-500/5">
            <div className="flex items-start gap-3">
              <Layers className="h-5 w-5 text-primary-500 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-neutral-300">
                Todos os nicks do arquivo serao adicionados ao playergroup{" "}
                <code className="text-primary-500 font-semibold">
                  {PLAYERGROUP_NAME}
                </code>
                . As colunas <code>Jogador</code> e <code>Prefixo</code> sao
                ignoradas. Re-uploads sao seguros: nicks ja presentes nao geram
                erro.
              </div>
            </div>
          </Card>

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
              Cabecalho obrigatorio. Primeira coluna = nome do jogador (ignorada),
              segunda = prefixo (ignorada), demais = sites. Aceita separador{" "}
              <code>,</code> ou <code>;</code>. Maximo de 5000 linhas por upload.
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
              Adicionando nicks ao playergroup{" "}
              <code className="text-primary-500">{PLAYERGROUP_NAME}</code>...
            </p>
            <p className="text-xs text-neutral-500">
              Isso pode levar alguns minutos para arquivos grandes.
            </p>
          </div>
        </Card>
      )}

      {/* Done */}
      {phase === "done" && result && (
        <>
          {result.truncated && (
            <Card className="p-3 border-warning-500/40 bg-warning-500/10">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 text-warning-500 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-warning-500">
                  Arquivo grande: foram processadas apenas as primeiras 5000 linhas.
                </div>
              </div>
            </Card>
          )}

          <div className="grid grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    Nicks unicos
                  </p>
                  <p className="text-2xl font-bold text-primary-500 mt-1">
                    {result.total_nicks ?? 0}
                  </p>
                </div>
                <Users2 className="h-5 w-5 text-primary-500" />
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
            <Card className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">
                    PlayerGroup
                  </p>
                  <p className="text-sm font-bold text-neutral-100 mt-1 truncate">
                    {result.playergroup ?? PLAYERGROUP_NAME}
                  </p>
                </div>
                <Layers className="h-5 w-5 text-neutral-400" />
              </div>
            </Card>
          </div>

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

          <div>
            <Button variant="secondary" onClick={reset}>
              Processar outro arquivo
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
