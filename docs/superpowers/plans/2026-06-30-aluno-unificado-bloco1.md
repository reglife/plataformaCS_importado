# Aluno Unificado — Bloco 1 (Leitura Unificada) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the separate Alunos modal and `/fichas` pages with a single tabbed student detail at `/students/[id]` that joins the Prisma `Student` with the Supabase `aluno`/`vw_aluno_estado` by `curseduca_id` (read-only).

**Architecture:** A server component at `/students/[id]` loads the Prisma student (with relations) and the matching Supabase aluno + snapshots, then renders a header plus four server-rendered tab contents inside a thin client tab-shell. The reusable ficha helpers/chart move out of `/fichas` into neutral homes; `/fichas` is retired with redirects.

**Tech Stack:** Next.js 16 (App Router, async `params`, RSC-as-props), React 19, Prisma (`@/lib/prisma`), `pg` via `@/lib/aluno-db`, recharts, Tailwind v4, lucide-react.

**Notes for the implementer:**
- Base branch is `feat/aluno-unificado` (off `feat/ficha-aluno`), so the ficha components from the previous feature exist at `src/app/(dashboard)/fichas/`.
- NO test runner exists (only eslint). Verify with `npx tsc --noEmit` (ignore the 4 KNOWN pre-existing errors in `next.config.ts` and `src/app/api/whatsapp/chats/route.ts`), `npm run lint` on touched files, `npm run build`, and runtime `curl` against `npm run dev`.
- `pg` returns `numeric` as strings — `aluno-db.ts` already casts to `::float8`. Don't change that.
- Client components must import lib types with `import type` (never value import) to keep `pg` out of the client bundle.
- This is Bloco 1 (READ-ONLY). The "Cadastro & CS" tab DISPLAYS fields; editing, `fase_override`, and "Novo aluno" are Bloco 2 (separate plan).
- Tab content components are server components passed as props (`content: ReactNode`) into a client shell — valid Next App Router RSC composition. Only the shell and the chart are `"use client"`.

---

### Task 1: Data layer — `getAlunoByCurseduca`

**Files:**
- Modify: `src/lib/aluno-db.ts` (append one function after `getAlunoEstado`)

- [ ] **Step 1: Add the function**

Append this export to `src/lib/aluno-db.ts` (reuses the existing `ALUNO_ESTADO_SELECT` constant and `withRankingClient`):

```ts
export async function getAlunoByCurseduca(
  cursEducaId: string | null
): Promise<AlunoEstado | null> {
  if (!cursEducaId) return null;
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoEstado>(
      `${ALUNO_ESTADO_SELECT} where curseduca_id = $1 limit 1`,
      [cursEducaId]
    );
    return res.rows[0] ?? null;
  });
}
```

- [ ] **Step 2: Type-check**

Run: `npx tsc --noEmit`
Expected: no new errors (only the 4 known pre-existing ones).

- [ ] **Step 3: Commit**

```bash
git add src/lib/aluno-db.ts
git commit -m "feat(aluno-unificado): getAlunoByCurseduca no aluno-db"
```

---

### Task 2: Relocate reusable helpers + chart into neutral homes; add detail types

The ficha helpers/chart currently live under `/fichas` (retired in Task 6). Copy them to neutral homes so the new detail doesn't depend on `/fichas`. The old `/fichas` files keep their own copies until Task 6 deletes the whole directory — no intermediate breakage.

**Files:**
- Create: `src/lib/aluno-format.ts` (copied from `src/app/(dashboard)/fichas/shared.ts`, plus student-status maps)
- Create: `src/components/aluno/EvolutionChart.tsx` (copied from `src/app/(dashboard)/fichas/[id]/EvolutionChart.tsx`)
- Create: `src/app/(dashboard)/students/[id]/types.ts`

- [ ] **Step 1: Create `src/lib/aluno-format.ts`**

```ts
import type { AlunoEstado } from "@/lib/aluno-db";

export type BadgeVariant = "default" | "success" | "warning" | "danger" | "secondary";

export const FASE_LABEL: Record<string, string> = {
  sem_data: "Sem data",
  ativacao: "Ativação",
  rotina: "Rotina",
  acompanhamento: "Acompanhamento",
  consolidacao: "Consolidação",
  pos_onboarding: "Pós-onboarding",
};

export const FASE_ORDER = ["ativacao", "rotina", "acompanhamento", "consolidacao", "pos_onboarding"];

export const FASE_VARIANT: Record<string, BadgeVariant> = {
  sem_data: "secondary",
  ativacao: "default",
  rotina: "default",
  acompanhamento: "warning",
  consolidacao: "success",
  pos_onboarding: "secondary",
};

export const ATENDIMENTO_LABEL: Record<string, string> = {
  eve: "Evê (IA)",
  humano: "Humano",
  ok: "OK",
};

export const ATENDIMENTO_VARIANT: Record<string, BadgeVariant> = {
  eve: "default",
  humano: "warning",
  ok: "success",
};

export const STUDENT_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Ativo",
  AT_RISK: "Em Risco",
  INACTIVE: "Inativo",
  CHURNED: "Churned",
  GRADUATED: "Graduado",
};

export const STUDENT_STATUS_VARIANT: Record<string, BadgeVariant> = {
  ACTIVE: "success",
  AT_RISK: "danger",
  INACTIVE: "secondary",
  CHURNED: "danger",
  GRADUATED: "default",
};

export function faseLabel(fase: string): string {
  return FASE_LABEL[fase] ?? fase;
}

export function atendimentoLabel(status: string): string {
  return ATENDIMENTO_LABEL[status] ?? status;
}

export function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function fmtUsd(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

export function fmtInt(n: number | null): string {
  if (n == null) return "—";
  return n.toLocaleString("pt-BR");
}

export function fmtPct(n: number | null): string {
  if (n == null) return "—";
  return `${Math.round(n)}%`;
}

export function initials(name: string | null): string {
  if (!name) return "??";
  return name.trim().split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}

export function waLink(whatsapp: string | null): string | null {
  if (!whatsapp) return null;
  const digits = whatsapp.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}` : null;
}

export function flagCount(a: AlunoEstado): number {
  return (a.flag_risco ? 1 : 0) + (a.flag_forms_pendente ? 1 : 0) + (a.flag_alto_potencial ? 1 : 0);
}
```

- [ ] **Step 2: Create `src/components/aluno/EvolutionChart.tsx`**

```tsx
"use client";

import { useMemo } from "react";
import type { AlunoSnapshot } from "@/lib/aluno-db";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Activity } from "lucide-react";

interface Props {
  snapshots: AlunoSnapshot[];
}

function fmtRef(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}`;
}

export function EvolutionChart({ snapshots }: Props) {
  const data = useMemo(
    () =>
      snapshots.map((s) => ({
        ref: fmtRef(s.referencia),
        profit: s.profit ?? 0,
        volume: s.volume ?? 0,
        treinos: s.volume_treinos ?? 0,
      })),
    [snapshots]
  );

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
        <Activity className="h-8 w-8 text-neutral-700" />
        <p className="text-sm text-neutral-400">Sem snapshots ainda</p>
        <p className="text-xs text-neutral-600">A evolução aparece quando o job quinzenal rodar.</p>
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
          <XAxis dataKey="ref" tick={{ fontSize: 11, fill: "#737373" }} stroke="#404040" />
          <YAxis tick={{ fontSize: 11, fill: "#737373" }} stroke="#404040" />
          <Tooltip
            contentStyle={{ background: "#171717", border: "1px solid #404040", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "#a3a3a3" }}
          />
          <Line type="monotone" dataKey="profit" name="Profit (US$)" stroke="#22c55e" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="volume" name="Volume" stroke="#6366f1" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="treinos" name="Treinos" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
```

- [ ] **Step 3: Create `src/app/(dashboard)/students/[id]/types.ts`**

```ts
import type { AlunoEstado, AlunoSnapshot } from "@/lib/aluno-db";

export interface StudentTagView { name: string; color: string; }
export interface StudentNoteView { id: string; content: string; csMemberName: string; createdAt: string; }
export interface TouchpointView { id: string; channel: string; direction: string; summary: string | null; createdAt: string; }

export interface StudentCore {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  document: string | null;
  cursEducaId: string | null;
  clintContactId: string | null;
  healthScore: number;
  status: string;
  progressPercent: number;
  enrollmentDate: string | null;
  lastAccessAt: string | null;
  csMemberName: string | null;
  tags: StudentTagView[];
  notes: StudentNoteView[];
  touchpoints: TouchpointView[];
}

export interface StudentDetailData {
  student: StudentCore;
  aluno: AlunoEstado | null;
  snapshots: AlunoSnapshot[];
}
```

- [ ] **Step 4: Type-check + lint the new files**

Run: `npx tsc --noEmit && npx eslint src/lib/aluno-format.ts src/components/aluno/EvolutionChart.tsx "src/app/(dashboard)/students/[id]/types.ts"`
Expected: no new tsc errors; eslint clean for these files.

- [ ] **Step 5: Commit**

```bash
git add src/lib/aluno-format.ts src/components/aluno/EvolutionChart.tsx "src/app/(dashboard)/students/[id]/types.ts"
git commit -m "feat(aluno-unificado): helpers/chart neutros + tipos do detalhe"
```

---

### Task 3: Read-only tab components

**Files:**
- Create: `src/app/(dashboard)/students/[id]/tabs/VisaoGeralTab.tsx`
- Create: `src/app/(dashboard)/students/[id]/tabs/PerformanceFaseTab.tsx`
- Create: `src/app/(dashboard)/students/[id]/tabs/CadastroCsTab.tsx`
- Create: `src/app/(dashboard)/students/[id]/tabs/HistoricoTab.tsx`

All four are server components (no `"use client"`).

- [ ] **Step 1: `VisaoGeralTab.tsx`**

```tsx
import type { AlunoEstado } from "@/lib/aluno-db";
import type { StudentCore } from "../types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CircularProgress } from "@/components/ui/progress-bar";
import { AlertTriangle, Clock, Star, Calendar } from "lucide-react";
import {
  faseLabel, FASE_VARIANT, atendimentoLabel, ATENDIMENTO_VARIANT, fmtUsd, fmtPct, fmtDate,
} from "@/lib/aluno-format";

export function VisaoGeralTab({ student, aluno }: { student: StudentCore; aluno: AlunoEstado | null }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 flex flex-col items-center justify-center gap-2">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Health</p>
          <CircularProgress value={student.healthScore} size={56} strokeWidth={5} />
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Fase</p>
          <p className="mt-2 text-base font-bold text-neutral-100">{aluno ? faseLabel(aluno.fase) : "—"}</p>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            {aluno?.dias_desde_compra != null ? `${aluno.dias_desde_compra} dias desde a compra` : "sem ficha Evê"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Profit recente</p>
          <p className={`mt-2 text-xl font-bold tabular-nums ${aluno?.profit_recente != null && aluno.profit_recente < 0 ? "text-destructive-500" : "text-neutral-100"}`}>
            {fmtUsd(aluno?.profit_recente ?? null)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">Plano</p>
          <p className="mt-2 text-xl font-bold text-primary-500 tabular-nums">{fmtPct(aluno?.pct_plano ?? null)}</p>
        </Card>
      </div>

      <Card className="p-5">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Alertas</p>
        {!aluno ? (
          <p className="text-xs text-neutral-500">Sem ficha Evê ainda — será criada na primeira edição (Bloco 2).</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {aluno.flag_risco && <Badge variant="danger" dot><AlertTriangle className="h-3 w-3" /> Em risco</Badge>}
            {aluno.flag_forms_pendente && <Badge variant="warning" dot><Clock className="h-3 w-3" /> Forms pendente</Badge>}
            {aluno.flag_alto_potencial && <Badge variant="success" dot><Star className="h-3 w-3" /> Alto potencial</Badge>}
            {!aluno.flag_risco && !aluno.flag_forms_pendente && !aluno.flag_alto_potencial && (
              <span className="text-xs text-neutral-500">Nenhum alerta ativo.</span>
            )}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-neutral-500">
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3" /> Próximo check-in: <span className="text-neutral-300">{fmtDate(aluno?.proximo_checkin_em ?? null)}</span>
          </span>
          {aluno && (
            <span>Atendimento: <Badge variant={ATENDIMENTO_VARIANT[aluno.status_atendimento] ?? "secondary"} dot>{atendimentoLabel(aluno.status_atendimento)}</Badge></span>
          )}
        </div>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: `PerformanceFaseTab.tsx`**

```tsx
import type { AlunoEstado, AlunoSnapshot } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { EvolutionChart } from "@/components/aluno/EvolutionChart";
import { FASE_ORDER, faseLabel, fmtUsd, fmtInt, fmtPct, fmtDate } from "@/lib/aluno-format";

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" | "success" }) {
  return (
    <div className="p-4 rounded-xl bg-neutral-900/60 border border-neutral-800/40">
      <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wide">{label}</p>
      <p className={`text-xl font-bold mt-2 tabular-nums ${tone === "danger" ? "text-destructive-500" : tone === "success" ? "text-success-500" : "text-neutral-100"}`}>{value}</p>
      {sub && <p className="text-[11px] text-neutral-500 mt-0.5">{sub}</p>}
    </div>
  );
}

export function PerformanceFaseTab({ aluno, snapshots }: { aluno: AlunoEstado | null; snapshots: AlunoSnapshot[] }) {
  if (!aluno) {
    return (
      <Card className="p-6 text-sm text-neutral-500">
        Este aluno ainda não tem ficha Evê (sem linha em <code className="text-neutral-400">aluno</code> casada por
        curseduca_id). A ficha e o controle de fase ficam disponíveis após a primeira edição (Bloco 2).
      </Card>
    );
  }
  const faseIdx = FASE_ORDER.indexOf(aluno.fase);
  return (
    <div className="space-y-4">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Régua de 90 dias</p>
        {aluno.fase === "sem_data" ? (
          <p className="text-xs text-neutral-500">Sem data de compra registrada — régua indisponível.</p>
        ) : (
          <div className="flex items-center gap-1">
            {FASE_ORDER.map((f, i) => {
              const done = faseIdx >= 0 && i <= faseIdx;
              const current = i === faseIdx;
              return (
                <div key={f} className="flex-1">
                  <div className={`h-1.5 rounded-full ${done ? "bg-primary-500" : "bg-neutral-800"}`} />
                  <p className={`mt-2 text-[11px] ${current ? "text-primary-500 font-semibold" : done ? "text-neutral-300" : "text-neutral-600"}`}>
                    {faseLabel(f)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-neutral-500">
          <span>Compra: <span className="text-neutral-300">{fmtDate(aluno.data_compra)}</span></span>
          <span>Ingresso: <span className="text-neutral-300">{fmtDate(aluno.data_ingresso)}</span></span>
        </div>
      </Card>

      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Sinais de performance</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Profit recente" value={fmtUsd(aluno.profit_recente)}
            tone={aluno.profit_recente != null && aluno.profit_recente < 0 ? "danger" : aluno.profit_recente != null && aluno.profit_recente > 0 ? "success" : undefined} />
          <Stat label="Volume" value={fmtInt(aluno.volume_recente)} />
          <Stat label="Treinos" value={fmtInt(aluno.volume_treinos)} />
          <Stat label="Plano" value={fmtPct(aluno.pct_plano)} sub={`${fmtInt(aluno.spots_concluidos)}/${fmtInt(aluno.spots_total)} spots`} />
        </div>
        <div className="mt-4"><ProgressBar value={aluno.pct_plano ?? 0} size="md" /></div>
        <p className="mt-3 text-[11px] text-neutral-500">Sinais atualizados em: <span className="text-neutral-400">{fmtDate(aluno.sinais_atualizado_em)}</span></p>
      </Card>

      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-4">Evolução quinzenal</p>
        <EvolutionChart snapshots={snapshots} />
      </Card>
    </div>
  );
}
```

- [ ] **Step 3: `CadastroCsTab.tsx`** (read-only display in Bloco 1)

```tsx
import type { AlunoEstado } from "@/lib/aluno-db";
import type { StudentCore } from "../types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { STUDENT_STATUS_LABEL, STUDENT_STATUS_VARIANT } from "@/lib/aluno-format";

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <dt className="text-neutral-500">{k}</dt>
      <dd className={`text-neutral-300 text-right ${mono ? "font-mono text-[11px]" : ""}`}>{v}</dd>
    </div>
  );
}

export function CadastroCsTab({ student, aluno }: { student: StudentCore; aluno: AlunoEstado | null }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Identidade & CS</p>
        <dl className="text-xs divide-y divide-neutral-800/40">
          <Row k="Nome" v={student.name} />
          <Row k="Email" v={student.email} />
          <Row k="Telefone" v={student.phone ?? "—"} />
          <Row k="Documento" v={student.document ?? "—"} />
          <Row k="CSM" v={student.csMemberName ?? "Não atribuído"} />
          <div className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-neutral-500">Status</dt>
            <dd><Badge variant={STUDENT_STATUS_VARIANT[student.status] ?? "secondary"} dot>{STUDENT_STATUS_LABEL[student.status] ?? student.status}</Badge></dd>
          </div>
        </dl>
        {student.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {student.tags.map((t) => (
              <span key={t.name} className="rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset"
                style={{ color: t.color, borderColor: `${t.color}40`, backgroundColor: `${t.color}14` }}>
                {t.name}
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Chaves & Ficha</p>
        <dl className="text-xs divide-y divide-neutral-800/40">
          <Row k="Curseduca ID" v={student.cursEducaId ?? "—"} mono />
          <Row k="Clint Contact" v={student.clintContactId ?? "—"} mono />
          <Row k="SharkScope nick" v={aluno?.sharkscope_nick ?? "—"} mono />
          <Row k="RegLife Sim ID" v={aluno?.reglifesim_id ?? "—"} mono />
        </dl>
        <p className="mt-4 text-[11px] text-neutral-600">A edição destes campos (e "Forçar fase") chega no Bloco 2.</p>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: `HistoricoTab.tsx`**

```tsx
import type { StudentNoteView, TouchpointView } from "../types";
import { Card } from "@/components/ui/card";
import { fmtDate } from "@/lib/aluno-format";
import { StickyNote, Radio } from "lucide-react";

export function HistoricoTab({ notes, touchpoints }: { notes: StudentNoteView[]; touchpoints: TouchpointView[] }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
          <StickyNote className="h-3.5 w-3.5" /> Notas da CS
        </p>
        {notes.length === 0 ? (
          <p className="text-xs text-neutral-500">Sem notas ainda.</p>
        ) : (
          <ul className="space-y-3">
            {notes.map((n) => (
              <li key={n.id} className="text-xs">
                <p className="text-neutral-300">{n.content}</p>
                <p className="text-[10px] text-neutral-600 mt-0.5">{n.csMemberName} · {fmtDate(n.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
          <Radio className="h-3.5 w-3.5" /> Touchpoints
        </p>
        {touchpoints.length === 0 ? (
          <p className="text-xs text-neutral-500">Sem touchpoints registrados.</p>
        ) : (
          <ul className="space-y-3">
            {touchpoints.map((t) => (
              <li key={t.id} className="text-xs">
                <p className="text-neutral-300">{t.summary ?? "—"}</p>
                <p className="text-[10px] text-neutral-600 mt-0.5">{t.channel} · {t.direction} · {fmtDate(t.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
```

- [ ] **Step 5: Type-check + lint**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/[id]/tabs/"*.tsx`
Expected: no new tsc errors; eslint clean.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(dashboard)/students/[id]/tabs"
git commit -m "feat(aluno-unificado): abas read-only do detalhe do aluno"
```

---

### Task 4: Tab shell (client) + detail page (server)

**Files:**
- Create: `src/app/(dashboard)/students/[id]/StudentTabs.tsx` (client shell)
- Create: `src/app/(dashboard)/students/[id]/page.tsx` (server: header + data load)

- [ ] **Step 1: `StudentTabs.tsx` (client shell)**

```tsx
"use client";

import { useState, type ReactNode } from "react";

export interface TabDef {
  key: string;
  label: string;
  content: ReactNode;
}

export function StudentTabs({ tabs }: { tabs: TabDef[] }) {
  const [active, setActive] = useState(tabs[0]?.key);
  const current = tabs.find((t) => t.key === active) ?? tabs[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 border-b border-neutral-800/60 pb-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActive(t.key)}
            className={`rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
              t.key === active
                ? "bg-primary-500/10 text-primary-500"
                : "text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div>{current?.content}</div>
    </div>
  );
}
```

- [ ] **Step 2: `page.tsx` (server)**

```tsx
import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getAlunoByCurseduca, getAlunoSnapshots } from "@/lib/aluno-db";
import { StudentTabs } from "./StudentTabs";
import { VisaoGeralTab } from "./tabs/VisaoGeralTab";
import { PerformanceFaseTab } from "./tabs/PerformanceFaseTab";
import { CadastroCsTab } from "./tabs/CadastroCsTab";
import { HistoricoTab } from "./tabs/HistoricoTab";
import type { StudentCore } from "./types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, MessageCircle, Mail } from "lucide-react";
import {
  faseLabel, FASE_VARIANT, atendimentoLabel, ATENDIMENTO_VARIANT,
  STUDENT_STATUS_LABEL, STUDENT_STATUS_VARIANT, initials, waLink,
} from "@/lib/aluno-format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function iso(d: Date | null): string | null {
  return d ? d.toISOString() : null;
}

export default async function StudentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const row = await prisma.student
    .findUnique({
      where: { id },
      include: {
        csMember: { select: { name: true } },
        tags: { include: { tag: true } },
        notes: { include: { csMember: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 20 },
        touchpoints: { orderBy: { createdAt: "desc" }, take: 20 },
      },
    })
    .catch(() => null);

  if (!row) notFound();

  const student: StudentCore = {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    document: row.document,
    cursEducaId: row.cursEducaId,
    clintContactId: row.clintContactId,
    healthScore: row.healthScore,
    status: row.status,
    progressPercent: row.progressPercent,
    enrollmentDate: iso(row.enrollmentDate),
    lastAccessAt: iso(row.lastAccessAt),
    csMemberName: row.csMember?.name ?? null,
    tags: row.tags.map((t) => ({ name: t.tag.name, color: t.tag.color })),
    notes: row.notes.map((n) => ({ id: n.id, content: n.content, csMemberName: n.csMember.name, createdAt: n.createdAt.toISOString() })),
    touchpoints: row.touchpoints.map((t) => ({ id: t.id, channel: t.channel, direction: t.direction, summary: t.summary, createdAt: t.createdAt.toISOString() })),
  };

  const aluno = await getAlunoByCurseduca(row.cursEducaId).catch(() => null);
  const snapshots = aluno ? await getAlunoSnapshots(aluno.id).catch(() => []) : [];

  const wa = waLink(student.phone);

  return (
    <div className="space-y-5 pb-6">
      <Link href="/students" className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-300">
        <ArrowLeft className="h-3.5 w-3.5" /> Voltar pra Alunos
      </Link>

      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-500/10 text-base font-bold text-primary-500 ring-1 ring-primary-500/20">
              {initials(student.name)}
            </div>
            <div>
              <h1 className="text-xl font-bold text-neutral-50">{student.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant={STUDENT_STATUS_VARIANT[student.status] ?? "secondary"} dot>{STUDENT_STATUS_LABEL[student.status] ?? student.status}</Badge>
                {aluno && <Badge variant={FASE_VARIANT[aluno.fase] ?? "secondary"}>{faseLabel(aluno.fase)}</Badge>}
                {aluno && <Badge variant={ATENDIMENTO_VARIANT[aluno.status_atendimento] ?? "secondary"} dot>{atendimentoLabel(aluno.status_atendimento)}</Badge>}
                <span className="text-[11px] text-neutral-500">{student.email}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer"
                 className="inline-flex items-center gap-1.5 rounded-lg bg-primary-500/10 px-3 py-2 text-xs font-medium text-primary-500 ring-1 ring-primary-500/20 hover:bg-primary-500/20">
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
              </a>
            )}
            <a href={`mailto:${student.email}`}
               className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-800/60 px-3 py-2 text-xs font-medium text-neutral-300 ring-1 ring-neutral-700/50 hover:bg-neutral-800">
              <Mail className="h-3.5 w-3.5" /> Email
            </a>
          </div>
        </div>
      </Card>

      <StudentTabs
        tabs={[
          { key: "geral", label: "Visão geral", content: <VisaoGeralTab student={student} aluno={aluno} /> },
          { key: "perf", label: "Performance & Fase", content: <PerformanceFaseTab aluno={aluno} snapshots={snapshots} /> },
          { key: "cadastro", label: "Cadastro & CS", content: <CadastroCsTab student={student} aluno={aluno} /> },
          { key: "historico", label: "Histórico", content: <HistoricoTab notes={student.notes} touchpoints={student.touchpoints} /> },
        ]}
      />
    </div>
  );
}
```

- [ ] **Step 3: Type-check, lint, build**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/[id]/StudentTabs.tsx" "src/app/(dashboard)/students/[id]/page.tsx" && npm run build`
Expected: no new tsc errors; eslint clean; build succeeds and lists `/students/[id]` as a dynamic route.

- [ ] **Step 4: Runtime check**

Start dev (`npm run dev`), find a real student id:
`node -e "const{PrismaClient}=require('./src/generated/prisma/client');" ` is awkward — instead query via the existing API: `curl -s 'http://localhost:3000/api/students?limit=1' | grep -o '"id":"[^"]*"' | head -1` to get an id, then `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/students/<id>` → expect 200, and `curl -s http://localhost:3000/students/<id> | grep -o "Visão geral"` → expect a match. Also `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/students/nao-existe` → expect 404. Stop dev.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(dashboard)/students/[id]/StudentTabs.tsx" "src/app/(dashboard)/students/[id]/page.tsx"
git commit -m "feat(aluno-unificado): detalhe /students/[id] com abas (leitura)"
```

---

### Task 5: Wire the Alunos list to the detail page (retire the modal)

**Files:**
- Modify: `src/app/(dashboard)/students/page.tsx`

The list currently opens an in-page modal via `setSelectedStudent`. Replace navigation to the new detail page and remove the now-dead modal.

- [ ] **Step 1: Make rows link to the detail**

In `src/app/(dashboard)/students/page.tsx`, add `import Link from "next/link";` at the top (after the existing imports). Then change the row "Ver detalhes" action button (the `Eye` button with `onClick={() => setSelectedStudent(student)}`) to a link. Replace this block:

```tsx
                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Ver detalhes"
                          onClick={() => setSelectedStudent(student)}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
```

with:

```tsx
                        <Link href={`/students/${student.id}`} title="Ver detalhes"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200">
                          <Eye className="h-3.5 w-3.5" />
                        </Link>
```

- [ ] **Step 2: Remove the dead modal + state**

In the same file:
1. Delete the `selectedStudent` state line: `const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);`
2. Delete the entire `{selectedStudent && ( ... )}` modal block at the bottom of the JSX (the `Student Detail Modal` comment through its closing `)}`).
3. Remove now-unused imports from the `lucide-react` import: `X`, `Phone`, `Mail`, `Calendar` are only used by the modal — remove any that the linter reports as unused after the modal is gone. Run lint to find them (Step 3) and remove exactly those flagged. Keep `Eye` (still used) and `MessageCircle` (still used by the WhatsApp action button in the row).

- [ ] **Step 3: Type-check + lint**

Run: `npx tsc --noEmit && npx eslint "src/app/(dashboard)/students/page.tsx"`
Expected: no new tsc errors; eslint clean (remove unused imports flagged until clean).

- [ ] **Step 4: Runtime check**

With `npm run dev` running, open `http://localhost:3000/students`, click a row's eye icon → navigates to `/students/<id>` (no modal). Confirm via `curl -s http://localhost:3000/students | grep -o '/students/' | head -1` that row links render.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(dashboard)/students/page.tsx"
git commit -m "feat(aluno-unificado): lista de Alunos navega pro detalhe (remove modal)"
```

---

### Task 6: Retire `/fichas` — remove nav item, delete routes, add redirects

**Files:**
- Modify: `src/components/layout/sidebar.tsx`
- Delete: `src/app/(dashboard)/fichas/` (whole directory)
- Modify: `next.config.ts`

- [ ] **Step 1: Remove the "Fichas" nav item**

In `src/components/layout/sidebar.tsx`, delete the line:
```tsx
  { href: "/fichas", label: "Fichas", icon: IdCard },
```
Then remove `IdCard` from the `lucide-react` import block (it becomes unused). Verify `IdCard` is not used elsewhere in the file first (it is only the Fichas entry).

- [ ] **Step 2: Delete the `/fichas` directory**

```bash
git rm -r "src/app/(dashboard)/fichas"
```

This removes the old `fichas/shared.ts`, `fichas/FichasList.tsx`, `fichas/page.tsx`, and `fichas/[id]/*` (their reusable parts were copied to neutral homes in Task 2).

- [ ] **Step 3: Add redirects in `next.config.ts`**

Add a `redirects` async function to the `nextConfig` object (after the `eslint` block):

```ts
const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    // Type errors don't block the production build — caught in CI separately
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  async redirects() {
    return [
      { source: "/fichas", destination: "/students", permanent: false },
      { source: "/fichas/:id", destination: "/students", permanent: false },
    ];
  },
};
```

- [ ] **Step 4: Verify no dangling references to `/fichas` code**

Run: `npx eslint "src/app/(dashboard)/students" src/components/aluno src/lib/aluno-format.ts src/components/layout/sidebar.tsx` and `npx tsc --noEmit`.
Expected: no errors referencing the deleted `fichas` modules (the new code imports `@/lib/aluno-format` and `@/components/aluno/EvolutionChart`, not `./fichas`). No new tsc errors.

- [ ] **Step 5: Build + redirect check**

Run: `npm run build` (expect success; `/fichas` no longer a page route). Then with `npm run dev`, `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/fichas` → expect `307` (Next redirect) and `curl -sL -o /dev/null -w "%{http_code}\n" http://localhost:3000/fichas` → final `200` (lands on /students).

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/sidebar.tsx next.config.ts
git commit -m "feat(aluno-unificado): aposenta /fichas (redirect) e remove item da sidebar"
```

---

### Task 7: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Build**

Run: `npm run build` — succeeds; `/students/[id]` present; `/fichas` and `/fichas/[id]` absent from page routes.

- [ ] **Step 2: Lint touched files**

Run: `npx eslint "src/app/(dashboard)/students" src/components/aluno src/lib/aluno-format.ts src/components/layout/sidebar.tsx`
Expected: clean (no errors).

- [ ] **Step 3: End-to-end runtime walkthrough**

With `npm run dev`:
- `/students` lists students; clicking a row's eye → `/students/<id>` (200), four tabs switch correctly, "Visão geral" shows KPIs, "Performance & Fase" shows the régua + chart when the student has a matching aluno (or the "sem ficha Evê" empty state otherwise — most students), "Cadastro & CS" shows identity + keys, "Histórico" shows notes/touchpoints or empty states.
- `/students/<id>` for an id that has a seeded aluno (a student whose `cursEducaId` matches a seeded `aluno.curseduca_id` — note: the Task-2 seed students from the ficha feature used `curseduca_id` like `CURS-1001`; a Prisma student must share that `cursEducaId` to join. If none match, the perf tab shows the empty state, which is correct.)
- `/fichas` → redirects to `/students`.

- [ ] **Step 4: Sanity on the join (document)**

The Prisma↔Supabase join is by `Student.cursEducaId === aluno.curseduca_id`. Most real students won't have a matching `aluno` row yet (table is near-empty), so the ficha tabs correctly show empty states. This is expected until the Evê/n8n populates `aluno`, and is the reason Bloco 2 adds on-demand creation.

---

## Self-Review

**Spec coverage (Bloco 1 scope):**
- 2-DB join by curseduca_id → Task 1 (`getAlunoByCurseduca`) + Task 4 (page joins prisma + aluno). ✓
- Tabbed detail at `/students/[id]` with the 4 approved tabs → Tasks 3 + 4. ✓
- Reuse ficha blocks/chart → Task 2 relocates them; Task 3 uses them. ✓
- Empty state when no aluno row → VisaoGeral + PerformanceFase tabs handle `aluno === null`. ✓
- List navigates to detail, modal retired → Task 5. ✓
- `/fichas` retired with redirects + sidebar item removed → Task 6. ✓
- `segment` dropped from UI → not rendered in any tab (status shown is `Student.status`, not `segment`). ✓
- Read-only (no writes) → no mutation in any task; editing is Bloco 2. ✓
- Out of scope (writes, fase_override, Novo aluno, list fase column) → not implemented. ✓

**Placeholder scan:** No TBD/TODO; every code step is complete and copy-pasteable; verification uses concrete commands + expected output. ✓

**Type consistency:** `StudentCore`, `StudentTagView`, `StudentNoteView`, `TouchpointView`, `StudentDetailData` (types.ts) match their construction in `page.tsx` and consumption in tabs. `AlunoEstado`/`AlunoSnapshot` come from `@/lib/aluno-db`. Helper names (`faseLabel`, `atendimentoLabel`, `fmtUsd`, `fmtInt`, `fmtPct`, `fmtDate`, `initials`, `waLink`, `FASE_ORDER`, `FASE_VARIANT`, `ATENDIMENTO_VARIANT`, `STUDENT_STATUS_LABEL`, `STUDENT_STATUS_VARIANT`) are defined in `@/lib/aluno-format` (Task 2) and used consistently. `StudentTabs`/`TabDef` (Task 4) match page.tsx usage. `getAlunoByCurseduca` (Task 1) signature matches its call. ✓
```
