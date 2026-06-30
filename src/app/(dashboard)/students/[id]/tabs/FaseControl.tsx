"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FASE_ORDER, faseLabel } from "@/lib/aluno-format";
import { Loader2 } from "lucide-react";

interface Props {
  cursEducaId: string | null;
  faseAuto: string;
  faseOverride: string | null;
}

export function FaseControl({ cursEducaId, faseAuto, faseOverride }: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!cursEducaId) {
    return <p className="text-[11px] text-neutral-600">Defina o Curseduca ID (aba Cadastro) pra controlar a fase.</p>;
  }

  async function save(value: string | null) {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/aluno", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cursEducaId, patch: { fase_override: value } }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Erro");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] text-neutral-500">
        Fase automática: <span className="text-neutral-300">{faseLabel(faseAuto)}</span>
      </span>
      <div className="flex-1" />
      <select
        value={faseOverride ?? ""}
        disabled={saving}
        onChange={(e) => save(e.target.value || null)}
        className="rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs text-neutral-200"
      >
        <option value="">Automática (sem override)</option>
        {FASE_ORDER.map((f) => (
          <option key={f} value={f}>Forçar: {faseLabel(f)}</option>
        ))}
      </select>
      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin text-neutral-500" />}
      {err && <span className="text-[11px] text-destructive-500">{err}</span>}
    </div>
  );
}
