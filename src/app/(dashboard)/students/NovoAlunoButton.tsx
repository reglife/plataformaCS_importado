"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus, Loader2, X } from "lucide-react";

export function NovoAlunoButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  async function create() {
    setSaving(true);
    setErr(null);
    try {
      const cursEducaId = `MANUAL-${crypto.randomUUID().slice(0, 8)}`;
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, phone: phone || null, cursEducaId }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Erro");
      const student = await res.json();
      router.push(`/students/${student.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao criar");
      setSaving(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500 px-3 py-2 text-xs font-semibold text-neutral-900 hover:bg-primary-400"
      >
        <UserPlus className="h-3.5 w-3.5" /> Novo aluno
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => !saving && setOpen(false)}>
          <div className="m-4 w-full max-w-md rounded-2xl border border-neutral-800/60 bg-background-secondary p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-neutral-50">Novo aluno</h3>
              <button onClick={() => setOpen(false)} className="text-neutral-500 hover:text-neutral-300"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2">
              <input autoFocus placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-200 focus:border-neutral-600 focus:outline-none" />
              <input placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-md border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-200 focus:border-neutral-600 focus:outline-none" />
              <input placeholder="Telefone (opcional)" value={phone} onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-md border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-sm text-neutral-200 focus:border-neutral-600 focus:outline-none" />
            </div>
            {err && <p className="mt-2 text-xs text-destructive-500">{err}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setOpen(false)} disabled={saving} className="rounded-lg px-3 py-2 text-xs text-neutral-400 hover:text-neutral-200">Cancelar</button>
              <button onClick={create} disabled={saving || !name || !email}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500 px-4 py-2 text-xs font-semibold text-neutral-900 hover:bg-primary-400 disabled:opacity-60">
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
                {saving ? "Criando..." : "Criar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
