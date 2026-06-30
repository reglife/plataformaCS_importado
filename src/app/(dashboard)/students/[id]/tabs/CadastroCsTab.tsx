"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AlunoEstado } from "@/lib/aluno-db";
import type { StudentCore } from "../types";
import { Card } from "@/components/ui/card";
import { Loader2, Check } from "lucide-react";

function Field({ label, value, onChange, mono, type = "text" }: {
  label: string; value: string; onChange: (v: string) => void; mono?: boolean; type?: string;
}) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 text-xs">
      <span className="text-neutral-500 shrink-0">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`min-w-0 flex-1 rounded-md border border-neutral-800 bg-neutral-900/60 px-2 py-1 text-right text-neutral-200 focus:border-neutral-600 focus:outline-none ${mono ? "font-mono text-[11px]" : ""}`}
      />
    </label>
  );
}

export function CadastroCsTab({ student, aluno }: { student: StudentCore; aluno: AlunoEstado | null }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [name, setName] = useState(student.name);
  const [email, setEmail] = useState(student.email);
  const [phone, setPhone] = useState(student.phone ?? "");
  const [document, setDocument] = useState(student.document ?? "");
  const [cursEducaId, setCursEducaId] = useState(student.cursEducaId ?? "");
  const [sharkscope, setSharkscope] = useState(aluno?.sharkscope_nick ?? "");
  const [reglifesim, setReglifesim] = useState(aluno?.reglifesim_id ?? "");

  async function save() {
    setSaving(true);
    setErr(null);
    setSavedAt(false);
    try {
      const r1 = await fetch("/api/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: student.id,
          name, email,
          phone: phone || null,
          document: document || null,
          cursEducaId: cursEducaId || null,
        }),
      });
      if (!r1.ok) throw new Error("Falha ao salvar identidade");

      if (cursEducaId) {
        const r2 = await fetch("/api/aluno", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cursEducaId,
            patch: { sharkscope_nick: sharkscope || null, reglifesim_id: reglifesim || null },
          }),
        });
        if (!r2.ok) throw new Error("Falha ao salvar ficha");
      }
      setSavedAt(true);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Identidade &amp; CS</p>
          <div className="divide-y divide-neutral-800/40">
            <Field label="Nome" value={name} onChange={setName} />
            <Field label="Email" value={email} onChange={setEmail} />
            <Field label="Telefone" value={phone} onChange={setPhone} />
            <Field label="Documento" value={document} onChange={setDocument} />
          </div>
          <p className="mt-3 text-[11px] text-neutral-600">CSM e tags: gestão dedicada fica fora deste form (Bloco 2 é cadastro básico).</p>
        </Card>

        <Card className="p-6">
          <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Chaves &amp; Ficha</p>
          <div className="divide-y divide-neutral-800/40">
            <Field label="Curseduca ID" value={cursEducaId} onChange={setCursEducaId} mono />
            <Field label="SharkScope nick" value={sharkscope} onChange={setSharkscope} mono />
            <Field label="RegLife Sim ID" value={reglifesim} onChange={setReglifesim} mono />
          </div>
          {!cursEducaId && (
            <p className="mt-3 text-[11px] text-warning-500">Sem Curseduca ID, os campos de ficha (SharkScope/Sim) não são salvos — defina o ID primeiro.</p>
          )}
        </Card>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500 px-4 py-2 text-xs font-semibold text-neutral-900 hover:bg-primary-400 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          {saving ? "Salvando..." : "Salvar"}
        </button>
        {savedAt && <span className="text-xs text-success-500">Salvo ✓</span>}
        {err && <span className="text-xs text-destructive-500">{err}</span>}
      </div>
    </div>
  );
}
