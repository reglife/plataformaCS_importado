# EV → Resumo diário na ficha — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o EV (n8n) gravar um resumo diário por aluno no Supabase e exibi-lo na aba Histórico da ficha.

**Architecture:** Nova tabela `aluno_resumo_diario` no Supabase (ranking DB), com 1 linha por `(aluno_id, dia)`. O EV/n8n faz upsert direto (fora deste repo). A ficha (`/students/[id]`) lê a tabela pelo mesmo caminho dos snapshots (`aluno.id`) e renderiza uma seção nova na aba Histórico.

**Tech Stack:** Next.js (server components), `pg` via `withRankingClient` (Supabase ranking DB), Prisma (Postgres local, não afetado aqui), TypeScript.

**Nota sobre testes:** o repo **não tem** framework de testes unitários (sem vitest/jest). A verificação segue o estilo real do projeto: script de setup idempotente, script de verificação autolimpante (insere/lê/apaga no DB real), `npx tsc --noEmit` e `npx eslint`, e checagem manual de UI. Rodar scripts `.ts` com `npx tsx <arquivo>`.

---

### Task 1: Criar tabela `aluno_resumo_diario` no Supabase

**Files:**
- Create: `scripts/setup-aluno-resumo-diario-table.ts`

Segue o padrão de `scripts/setup-playergroup-inscriptions-table.ts` (dotenv + `withRankingClient`, tudo `IF NOT EXISTS` = idempotente).

- [ ] **Step 1: Escrever o script de criação**

```ts
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

async function main() {
  await withRankingClient(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS aluno_resumo_diario (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        aluno_id       uuid NOT NULL REFERENCES aluno(id) ON DELETE CASCADE,
        dia            date NOT NULL,
        resumo         text NOT NULL,
        sentimento     text NOT NULL DEFAULT 'ok'
                         CHECK (sentimento IN ('ok','atencao','risco')),
        assunto        text,
        qtd_mensagens  int DEFAULT 0,
        created_at     timestamptz NOT NULL DEFAULT now(),
        updated_at     timestamptz NOT NULL DEFAULT now(),
        UNIQUE (aluno_id, dia)
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_aluno_resumo_diario_aluno
        ON aluno_resumo_diario (aluno_id, dia DESC);
    `);
    const res = await client.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM aluno_resumo_diario"
    );
    console.log("aluno_resumo_diario OK — linhas atuais:", res.rows[0].count);
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

- [ ] **Step 2: Rodar o script (cria a tabela)**

Run: `npx tsx scripts/setup-aluno-resumo-diario-table.ts`
Expected: `aluno_resumo_diario OK — linhas atuais: 0`

- [ ] **Step 3: Rodar de novo (confirma idempotência)**

Run: `npx tsx scripts/setup-aluno-resumo-diario-table.ts`
Expected: mesmo output, sem erro (`CREATE TABLE/INDEX IF NOT EXISTS` não falha).

- [ ] **Step 4: Confirmar estrutura (constraint unique + FK + índice)**

Crie um script temporário `scripts/_check-tabela.ts`:

```ts
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";

await withRankingClient(async (client) => {
  const cons = await client.query(
    `select conname, pg_get_constraintdef(oid) as def
     from pg_constraint where conrelid = 'public.aluno_resumo_diario'::regclass`
  );
  for (const r of cons.rows) console.log(r.conname, "=>", r.def);
});
process.exit(0);
```

Run: `npx tsx scripts/_check-tabela.ts`
Expected: aparecem a PRIMARY KEY, a FK `aluno_id → aluno(id) ON DELETE CASCADE`, o CHECK do `sentimento` e o UNIQUE `(aluno_id, dia)`.
Depois: `rm scripts/_check-tabela.ts`

- [ ] **Step 5: Commit**

```bash
git add scripts/setup-aluno-resumo-diario-table.ts
git commit -m "feat(ficha): tabela aluno_resumo_diario (Supabase) p/ resumos do EV"
```

---

### Task 2: Função de leitura `getAlunoResumosDiarios` + tipo

**Files:**
- Modify: `src/lib/aluno-db.ts` (adicionar tipo + função ao final do arquivo)

- [ ] **Step 1: Adicionar o tipo e a função no fim de `src/lib/aluno-db.ts`**

```ts
export interface AlunoResumoDiario {
  id: string;
  dia: string;            // date -> ::text (ex.: "2026-07-01")
  resumo: string;
  sentimento: "ok" | "atencao" | "risco";
  assunto: string | null;
  qtd_mensagens: number | null;
  created_at: string;
  updated_at: string;
}

/**
 * Lista os resumos diários do EV pra um aluno (mais recentes primeiro, até 30 dias).
 * date/timestamptz vêm como ::text (string).
 */
export async function getAlunoResumosDiarios(
  alunoId: string
): Promise<AlunoResumoDiario[]> {
  return withRankingClient(async (client) => {
    const res = await client.query<AlunoResumoDiario>(
      `select
         id,
         dia::text          as dia,
         resumo,
         sentimento,
         assunto,
         qtd_mensagens,
         created_at::text   as created_at,
         updated_at::text   as updated_at
       from aluno_resumo_diario
       where aluno_id = $1
       order by dia desc
       limit 30`,
      [alunoId]
    );
    return res.rows;
  });
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep "aluno-db" || echo "OK aluno-db"`
Expected: `OK aluno-db` (erros pré-existentes em `next.config.ts`/`whatsapp/chats` são esperados e não contam).

- [ ] **Step 3: Verificação real da função (insere → lê → apaga)**

Crie `scripts/_verify-resumos.ts` (usa um dos alunos de teste existentes, `CURS-1001`, e limpa tudo no fim):

```ts
import { config } from "dotenv";
config();
import { withRankingClient } from "../src/lib/ranking-db";
import { getAlunoResumosDiarios } from "../src/lib/aluno-db";

const alunoId = await withRankingClient(async (client) => {
  const r = await client.query<{ id: string }>(
    "select id from aluno where curseduca_id = 'CURS-1001' limit 1"
  );
  return r.rows[0]?.id ?? null;
});
if (!alunoId) { console.error("aluno de teste CURS-1001 nao encontrado"); process.exit(1); }

try {
  await withRankingClient(async (client) => {
    await client.query(
      `insert into aluno_resumo_diario (aluno_id, dia, resumo, sentimento, assunto)
       values ($1, '2026-06-30', 'resumo antigo', 'ok', 'assunto A'),
              ($1, '2026-07-01', 'resumo novo',  'risco', 'assunto B')
       on conflict (aluno_id, dia) do nothing`,
      [alunoId]
    );
  });

  const rows = await getAlunoResumosDiarios(alunoId);
  console.log("linhas retornadas:", rows.length);
  console.log("primeira dia (deve ser 2026-07-01):", rows[0]?.dia, "sentimento:", rows[0]?.sentimento);
  if (rows[0]?.dia !== "2026-07-01" || rows[0]?.sentimento !== "risco") {
    throw new Error("ordenacao/tipo incorretos");
  }
  console.log("OK: ordena por dia desc e tipa sentimento");
} finally {
  await withRankingClient(async (client) => {
    await client.query(
      `delete from aluno_resumo_diario
       where aluno_id = $1 and dia in ('2026-06-30','2026-07-01')`,
      [alunoId]
    );
  });
  console.log("cleanup feito");
}
process.exit(0);
```

Run: `npx tsx scripts/_verify-resumos.ts`
Expected:
```
linhas retornadas: 2
primeira dia (deve ser 2026-07-01): 2026-07-01 sentimento: risco
OK: ordena por dia desc e tipa sentimento
cleanup feito
```
Depois: `rm scripts/_verify-resumos.ts`

- [ ] **Step 4: Commit**

```bash
git add src/lib/aluno-db.ts
git commit -m "feat(ficha): getAlunoResumosDiarios le resumos do EV do Supabase"
```

---

### Task 3: Carregar os resumos na página da ficha

**Files:**
- Modify: `src/app/(dashboard)/students/[id]/page.tsx`

- [ ] **Step 1: Importar a nova função**

Trocar a linha de import (atual):

```ts
import { getAlunoByCurseduca, getAlunoSnapshots } from "@/lib/aluno-db";
```

por:

```ts
import { getAlunoByCurseduca, getAlunoSnapshots, getAlunoResumosDiarios } from "@/lib/aluno-db";
```

- [ ] **Step 2: Carregar `resumos` após os snapshots**

Logo depois desta linha (existente):

```ts
  const snapshots = aluno ? await getAlunoSnapshots(aluno.id).catch(() => []) : [];
```

adicionar:

```ts
  const resumos = aluno ? await getAlunoResumosDiarios(aluno.id).catch(() => []) : [];
```

- [ ] **Step 3: Passar `resumos` para a aba Histórico**

Trocar a linha do tab `historico` (atual):

```tsx
          { key: "historico", label: "Histórico", content: <HistoricoTab notes={student.notes} touchpoints={student.touchpoints} /> },
```

por:

```tsx
          { key: "historico", label: "Histórico", content: <HistoricoTab notes={student.notes} touchpoints={student.touchpoints} resumos={resumos} /> },
```

(Neste ponto o typecheck vai reclamar que `HistoricoTab` não tem a prop `resumos` — será resolvido na Task 4. Ok commitar junto na Task 4, ou seguir direto pra Task 4 antes de rodar o typecheck.)

- [ ] **Step 4: Seguir para a Task 4 antes de verificar**

Não commitar isolado: `page.tsx` e `HistoricoTab.tsx` mudam juntos (mesma responsabilidade). O commit sai no fim da Task 4.

---

### Task 4: Seção "Conversas com o EV" na aba Histórico

**Files:**
- Modify: `src/app/(dashboard)/students/[id]/tabs/HistoricoTab.tsx`

- [ ] **Step 1: Reescrever `HistoricoTab.tsx` com a nova seção (largura cheia, acima do grid)**

```tsx
import type { StudentNoteView, TouchpointView } from "../types";
import type { AlunoResumoDiario } from "@/lib/aluno-db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { fmtDate } from "@/lib/aluno-format";
import { StickyNote, Radio, Bot } from "lucide-react";

const SENTIMENTO_VARIANT: Record<AlunoResumoDiario["sentimento"], "success" | "warning" | "destructive"> = {
  ok: "success",
  atencao: "warning",
  risco: "destructive",
};

const SENTIMENTO_LABEL: Record<AlunoResumoDiario["sentimento"], string> = {
  ok: "OK",
  atencao: "Atenção",
  risco: "Risco",
};

export function HistoricoTab({
  notes,
  touchpoints,
  resumos,
}: {
  notes: StudentNoteView[];
  touchpoints: TouchpointView[];
  resumos: AlunoResumoDiario[];
}) {
  return (
    <div className="space-y-3">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-1.5">
          <Bot className="h-3.5 w-3.5" /> Conversas com o EV
        </p>
        {resumos.length === 0 ? (
          <p className="text-xs text-neutral-500">Sem conversas com o EV ainda.</p>
        ) : (
          <ul className="space-y-4">
            {resumos.map((r) => (
              <li key={r.id} className="text-xs">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-[10px] text-neutral-500">{fmtDate(r.dia)}</span>
                  <Badge variant={SENTIMENTO_VARIANT[r.sentimento]} dot>
                    {SENTIMENTO_LABEL[r.sentimento]}
                  </Badge>
                  {r.assunto && (
                    <span className="text-[11px] font-medium text-neutral-300">{r.assunto}</span>
                  )}
                </div>
                <p className="text-neutral-300">{r.resumo}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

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
    </div>
  );
}
```

- [ ] **Step 2: Typecheck (agora page.tsx + HistoricoTab casam)**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "students/\[id\]" || echo "OK ficha"`
Expected: `OK ficha`

- [ ] **Step 3: Lint dos arquivos alterados**

Run: `npx eslint "src/app/(dashboard)/students/[id]/page.tsx" "src/app/(dashboard)/students/[id]/tabs/HistoricoTab.tsx" "src/lib/aluno-db.ts"`
Expected: sem erros.

- [ ] **Step 4: Checagem manual de UI**

Com o app rodando (`npm run dev`, DB local no ar):
1. Abrir a ficha de um aluno **sem** resumos → aba Histórico mostra "Sem conversas com o EV ainda." + Notas/Touchpoints normais.
2. Inserir 1 resumo de teste no Supabase pra esse aluno (SQL abaixo), recarregar → aparece a seção "Conversas com o EV" com data, badge de sentimento e assunto. Depois apagar a linha de teste.

```sql
insert into aluno_resumo_diario (aluno_id, dia, resumo, sentimento, assunto)
values ('<aluno_id>', current_date, 'Aluno tirou dúvida sobre spots e ficou satisfeito.', 'ok', 'dúvida sobre spots');
```

- [ ] **Step 5: Commit (page + tab juntos)**

```bash
git add "src/app/(dashboard)/students/[id]/page.tsx" "src/app/(dashboard)/students/[id]/tabs/HistoricoTab.tsx"
git commit -m "feat(ficha): secao Conversas com o EV na aba Historico"
```

---

### Task 5: Documentar o upsert do EV pro n8n

**Files:**
- Create: `docs/ev-resumo-diario-n8n.md`

Doc curto pra copiar/colar na configuração do EV no n8n (a escrita não é código deste repo).

- [ ] **Step 1: Escrever o doc**

```markdown
# EV → resumo diário: configuração no n8n

Após o EV gerar o resumo do dia, gravar na tabela `aluno_resumo_diario` (Supabase,
mesma conexão Postgres que já atualiza a `aluno`). Resumo diário rolante: sobrescreve
a linha do dia.

## Resolver o aluno_id
O EV já identifica o aluno (por whatsapp/curseduca_id) pra atualizar a `aluno`. Reusar
esse `aluno.id` (uuid). Se não existir linha em `aluno`, não gravar resumo.

## Fuso horário
O `dia` deve ser o dia em America/São_Paulo. Se o Postgres estiver em UTC, calcular no
n8n e passar como parâmetro em vez de `current_date`:
`{{ $now.setZone('America/Sao_Paulo').toFormat('yyyy-MM-dd') }}`

## SQL (node Postgres)
```
insert into aluno_resumo_diario (aluno_id, dia, resumo, sentimento, assunto, qtd_mensagens)
values ($1, $2, $3, $4, $5, $6)
on conflict (aluno_id, dia) do update
  set resumo = excluded.resumo,
      sentimento = excluded.sentimento,
      assunto = excluded.assunto,
      qtd_mensagens = excluded.qtd_mensagens,
      updated_at = now();
```
Parâmetros: `$1` aluno_id (uuid), `$2` dia (date), `$3` resumo (text),
`$4` sentimento (`ok`|`atencao`|`risco`), `$5` assunto (text), `$6` qtd_mensagens (int).

## Prompt do EV (saída esperada)
O EV deve produzir um JSON:
- `resumo`: parágrafo curto do que rolou no dia.
- `sentimento`: `ok` | `atencao` | `risco`.
- `assunto`: tema principal (ex.: "dúvida sobre spots").
- `qtd_mensagens`: nº de mensagens do dia (opcional).
```

- [ ] **Step 2: Commit**

```bash
git add docs/ev-resumo-diario-n8n.md
git commit -m "docs: guia n8n p/ upsert do resumo diario do EV"
```

---

## Notas finais

- **`aluno.flag_risco`** ficou fora de escopo (o campo parece derivado na `vw_aluno_estado`). O sinal de risco aparece via badge na seção. Se depois quiser que o EV marque risco no cadastro, é uma fase separada (verificar se é coluna gravável primeiro).
- **`types.ts`** não foi tocado de propósito: `AlunoResumoDiario` já é um tipo serializável e é importado direto de `@/lib/aluno-db` no tab, sem precisar de um view type separado.
- Ordem de execução: Task 1 → 2 → 3+4 (juntas) → 5.
