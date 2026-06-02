# Página de Transições de Matrículas (Expired ↔ Active)

**Data:** 2026-06-02
**Autor:** Fernando + Claude
**Status:** Spec aprovado, pronto pra plano de implementação

## Problema

Hoje a tabela `enrollments` guarda apenas o **estado atual** do campo `situation` (ACTIVE / EXPIRED / CANCELLED). Não existe histórico de mudanças.

A equipe de CS precisa entender, diariamente:

1. **Quantas matrículas expiraram** (ACTIVE → EXPIRED)
2. **Quantas voltaram a ativo** após expirarem (EXPIRED → ACTIVE = renovação)
3. **Saldo líquido** — quantas de fato encerram vs quantas são recuperadas

Sem essa visão, não dá pra medir efetividade de recuperação nem prever churn real.

## Premissa importante

Confirmado com o usuário: quando um aluno renova depois de expirar, a **mesma** matrícula (mesmo `cursEducaEnrollId`) flipa de `EXPIRED` → `ACTIVE` com nova `expiresAt`. Ou seja, dá pra detectar comparando o estado anterior vs novo na mesma linha durante o sync.

## Abordagem escolhida

**Captura inline no sync.** Quando `src/app/api/sync/route.ts` for atualizar uma `Enrollment` existente, comparamos `existing.situation` vs `data.situation`. Se mudou, gravamos um registro em `EnrollmentStatusChange`.

Alternativas descartadas:
- *Trigger no Postgres*: complexidade fora do Prisma, sem ganho proporcional
- *Job diário de diff de snapshots*: gasta storage, perde precisão se sync rodar mais de 1x no dia, e quebra com oscilações

## Modelo de dados

Tabela nova no `prisma/schema.prisma`:

```prisma
model EnrollmentStatusChange {
  id              String     @id @default(cuid())
  enrollmentId    String     @map("enrollment_id")
  enrollment      Enrollment @relation(fields: [enrollmentId], references: [id], onDelete: Cascade)
  studentId       String     @map("student_id")
  memberGroup     String?    @map("member_group")
  fromStatus      String?    @map("from_status")
  toStatus        String     @map("to_status")
  expiresAtBefore DateTime?  @map("expires_at_before")
  expiresAtAfter  DateTime?  @map("expires_at_after")
  changedAt       DateTime   @default(now()) @map("changed_at")

  @@index([changedAt])
  @@index([memberGroup, changedAt])
  @@index([fromStatus, toStatus, changedAt])
  @@map("enrollment_status_changes")
}
```

E adicionar relação reversa no model `Enrollment`:

```prisma
statusChanges EnrollmentStatusChange[]
```

**Snapshots de `studentId` e `memberGroup`**: duplicação intencional pra agilizar queries de agregação sem precisar de join (e pra preservar a turma do momento, caso o aluno mude de turma depois).

## Captura no sync

Local: [src/app/api/sync/route.ts](../../../src/app/api/sync/route.ts), função `syncEnrollmentForStudent` (~linha 484).

Mudança:

```ts
if (existing) {
  const statusChanged = existing.situation !== data.situation;
  await prisma.enrollment.update({ where: { id: existing.id }, data });

  if (statusChanged) {
    await prisma.enrollmentStatusChange.create({
      data: {
        enrollmentId: existing.id,
        studentId,
        memberGroup: data.memberGroup,
        fromStatus: existing.situation,
        toStatus: data.situation,
        expiresAtBefore: existing.expiresAt,
        expiresAtAfter: data.expiresAt,
      },
    });
    results.enrollments.transitions = (results.enrollments.transitions ?? 0) + 1;
  }
  results.enrollments.updated++;
}
```

Regras:
- **Sem evento na criação inicial** (`!existing`): novas matrículas não geram registro de transição. Evita poluir a base com pseudo-eventos "null → ACTIVE" no primeiro sync de cada aluno.
- **Idempotência**: se rodar 2 syncs no mesmo dia e `situation` não mudou no Curseduca, nenhum evento extra é gerado (já protegido pela comparação de igualdade).
- **Contador no log**: adicionar `results.enrollments.transitions` ao response do sync.

### Backfill

Não há histórico. Página só mostra dados a partir do primeiro sync pós-deploy. Mostrar aviso discreto no header quando o range solicitado incluir datas anteriores ao primeiro evento registrado (`meta.firstEventAt`).

## API

### `GET /api/enrollments/transitions/summary`

Query params:
- `from`, `to` — ISO date. Default: últimos 30 dias
- `memberGroup` — opcional, filtra por turma (pode ser repetido pra múltiplas)
- `includeAllTransitions` — bool, default `false`. Quando `true`, inclui colunas envolvendo CANCELLED

Resposta:
```ts
{
  kpis: {
    today:   { expired: number, renewed: number, net: number },
    last7d:  { expired: number, renewed: number, net: number },
    last30d: { expired: number, renewed: number, net: number },
  },
  daily: Array<{
    date: string,              // YYYY-MM-DD
    expired: number,           // ACTIVE → EXPIRED
    renewed: number,           // EXPIRED → ACTIVE
    net: number,               // renewed - expired
    cancelled?: number,        // ACTIVE → CANCELLED, só se includeAllTransitions
    reactivatedFromCancelled?: number  // CANCELLED → ACTIVE, idem
  }>,
  meta: {
    firstEventAt: string | null,    // pra aviso de range fora de dados
    memberGroups: string[]          // alimenta o select de filtro
  }
}
```

Implementação: query única agrupando por `DATE(changed_at)` + `from_status` + `to_status`, com filtro de `member_group` quando passado. KPIs são derivados em memória dos `daily` filtrados pelo respectivo range.

### `GET /api/enrollments/transitions/details`

Query params: `date` (YYYY-MM-DD), `fromStatus`, `toStatus`, `memberGroup` (opcional).

Resposta:
```ts
{
  events: Array<{
    changedAt: string,
    student:    { id: string, name: string, email: string, phone: string | null },
    enrollment: { id: string, contentName: string, memberGroup: string | null },
    fromStatus: string,
    toStatus:   string,
    expiresAtBefore: string | null,
    expiresAtAfter:  string | null,
    daysExpiredBefore: number | null   // só quando EXPIRED → ACTIVE
  }>
}
```

`daysExpiredBefore` calculado on-the-fly: `floor((changedAt - expiresAtBefore) / 1 dia)`. Null quando não aplicável.

## UI

**Rota**: `src/app/(dashboard)/enrollments/transitions/page.tsx`
**Menu lateral**: nova entrada "Renovações"

**Layout (top → bottom):**

1. **Header com filtros**
   - Select de período: Hoje · 7d · 30d (default) · 90d · Custom
   - Multi-select de turma (memberGroup), com "Todas" como default
   - Toggle "Incluir cancelamentos"
   - Botão de refresh

2. **Linha de 3 KPI cards**: Hoje · Últimos 7 dias · Últimos 30 dias
   - Cada card: Expiraram (N) · Renovaram (M) · Saldo (±X)
   - Saldo positivo verde, negativo vermelho

3. **Gráfico de linha (recharts — já instalado)**
   - Eixo X: dias do range selecionado
   - Linha vermelha: Expiraram (ACTIVE → EXPIRED)
   - Linha verde: Renovaram (EXPIRED → ACTIVE)
   - Quando toggle de cancelamentos ligado: +2 linhas tracejadas

4. **Tabela diária**
   - Colunas: Data · Expiraram · Renovaram · Saldo (· Cancelaram · Reativaram quando toggle ligado)
   - Ordenação default: data desc
   - Linha clicável → expande inline com a lista de alunos do dia (chama `/details`)
   - Drill-down: nome, email, telefone, curso, turma, transição, `expiresAtAfter`, `daysExpiredBefore`, link pro perfil do aluno

5. **Aviso** quando range cobre datas anteriores a `meta.firstEventAt`:
   > "Histórico de transições disponível a partir de DD/MM/YYYY."

## Estrutura de arquivos

```
src/
├── app/
│   ├── (dashboard)/
│   │   └── enrollments/
│   │       └── transitions/
│   │           └── page.tsx                # Server component, busca summary
│   └── api/
│       └── enrollments/
│           └── transitions/
│               ├── summary/route.ts
│               └── details/route.ts
├── components/
│   └── transitions/
│       ├── TransitionsFilters.tsx          # Client: período + turma + toggle
│       ├── TransitionsKpiCards.tsx
│       ├── TransitionsChart.tsx            # recharts LineChart
│       └── TransitionsTable.tsx            # tabela + drill-down inline
└── lib/
    └── transitions.ts                      # helpers de agregação reutilizáveis
prisma/
├── schema.prisma                           # + model EnrollmentStatusChange
└── migrations/
    └── YYYYMMDDHHMMSS_add_enrollment_status_changes/migration.sql
```

## Testes

- **Unit** (`lib/transitions.ts`): agregação de eventos brutos em `daily` + KPIs, com casos:
  - múltiplas transições da mesma matrícula no mesmo dia
  - range vazio (sem eventos) retorna zeros
  - `includeAllTransitions` muda as colunas
- **API** (`/summary` e `/details`): filtros de período, turma, toggle
- **Sync**: simulação de update em `Enrollment` existente verifica criação de `EnrollmentStatusChange`; novo enrollment não gera evento

## Out of scope (por enquanto)

- Filtro por CSM (decidido fora deste spec — só turma)
- Backfill de histórico (não temos dados)
- Webhook em tempo real (sync manual + diário cobre o caso)
- Export CSV/Excel da tabela (pode virar follow-up se demanda surgir)
- Alertas/notificações de picos de expiração

## Riscos / observações

- **Volume de eventos**: com 3000+ alunos e múltiplas matrículas por aluno, em situações de virada de ciclo (renovação anual em massa) podem ser milhares de eventos em um dia. Os índices em `(changed_at)` e `(from_status, to_status, changed_at)` cobrem as queries principais.
- **Time zone**: agregação por dia deve usar o timezone da operação (provavelmente America/Sao_Paulo) e não UTC. Confirmar com o resto do projeto na fase de plano.
- **Concorrência no sync**: o sync processa matrículas em sequência (visto em `route.ts`); não há risco de race condition na criação dos eventos.
