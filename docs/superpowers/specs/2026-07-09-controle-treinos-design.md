# Controle de Treinos — Design

**Status:** approved
**Data:** 2026-07-09
**Autor:** Fernando + Claude

## Contexto

O time de CS precisa acompanhar se os alunos estão treinando o suficiente (volume de repetições) e com qualidade (acurácia) nos spots de GTO. Hoje esse dado vive na plataforma de simulação (RegLifeSim) e é exposto por um endpoint de relatório.

**Fonte externa:** `POST https://api.reglifesim.com/report/student-evaluation`
- Header de auth: `x-api-key: <token>`
- Body: `{ "emails": ["a@x.com", "b@y.com"] }`
- Resposta: array de objetos por aluno.

Shape real da resposta (descoberto na fase de spike, aluno com treinos):

```json
[{
  "studentEmail": "deivid1504@unochapeco.edu.br",
  "trainingGoalRepetitions": 500,
  "trainingMinimumAccuracyPercent": 80,
  "trainingEvaluationPeriod": { "startDate": "2026-05-01", "endDate": "2026-07-09" },
  "spotTrainingResults": [
    { "spotName": "vs RFI", "repetitions": 23010, "accuracyPercent": 91 },
    { "spotName": "RFI", "repetitions": 9242, "accuracyPercent": 94 },
    { "spotName": "Squeeze", "repetitions": 274, "accuracyPercent": 88 },
    { "spotName": "Flop Cbet", "repetitions": 364, "accuracyPercent": 79 }
  ],
  "tournamentVolumeTarget": 0,
  "sharkscope": {
    "evaluationPeriod": { "startDate": "2026-06-09", "endDate": "2026-07-09" },
    "tournamentsPlayed": 0
  }
}]
```

Observações do spike:
- Aluno inexistente/sem treino → `spotTrainingResults: []` (a API sempre responde 200 com defaults).
- As metas (`trainingGoalRepetitions`, `trainingMinimumAccuracyPercent`, `tournamentVolumeTarget`) vêm por aluno na própria resposta — não são fixas no nosso lado.
- `spotName` é texto livre da plataforma (ex.: "vs RFI", "RFI All In", "Squeeze", "Flop Cbet").

Esta feature espelha o padrão já usado no `/gestao-profit` + `career_stats`: **busca ao vivo → snapshot no banco de Ranking → tabela + botão de atualizar**, mas keyeada por **email** (não nickname).

## Decisões de produto

| Decisão | Escolha |
|---|---|
| Quais alunos | Todos com `status = ACTIVE` no Prisma, com **filtro** na tela (turma / CS / segmento) pra reduzir o lote do refresh |
| Definição de spot "OK" | `repetitions ≥ trainingGoalRepetitions` **E** `accuracyPercent ≥ trainingMinimumAccuracyPercent` (por spot) |
| Histórico | Snapshots datados (1 linha por aluno por dia) → permite ver evolução ao longo do tempo. Refetch no mesmo dia atualiza a linha do dia |
| Atualização | Botão "Atualizar" dispara refresh do grupo filtrado em lotes; barra de progresso no client |
| Token da API | Em `.env` como `REGLIFESIM_API_TOKEN` (não hardcoded) |
| Ações | Apenas visualização + refresh (V1). Sem write-back pro aluno |

## Arquitetura

### Rota
- `src/app/(dashboard)/controle-treinos/page.tsx` (server component)
- `src/app/(dashboard)/controle-treinos/TrainingMonitor.tsx` (client component)
- Rota: `/controle-treinos`

### Sidebar
- Item novo no `mainNav` (perto de "Gestão de Profit").
- Label: **"Controle de Treinos"**
- Ícone: `Dumbbell` do `lucide-react`.

### Service externo — `src/services/reglifesim.ts` (novo)

```ts
export interface SpotTrainingResult {
  spotName: string;
  repetitions: number;
  accuracyPercent: number;
}

export interface StudentEvaluation {
  studentEmail: string;
  trainingGoalRepetitions: number;
  trainingMinimumAccuracyPercent: number;
  trainingEvaluationPeriod: { startDate: string; endDate: string };
  spotTrainingResults: SpotTrainingResult[];
  tournamentVolumeTarget: number;
  sharkscope: {
    evaluationPeriod: { startDate: string; endDate: string };
    tournamentsPlayed: number;
  };
}

// Faz o POST com um lote de emails. Lança em status !=2xx.
export async function fetchStudentEvaluations(
  emails: string[]
): Promise<StudentEvaluation[]>;
```

- Lê `process.env.REGLIFESIM_API_TOKEN` via getter lazy (padrão dos outros services).
- Timeout defensivo (ex.: `AbortController`, ~30s) por request.
- Base URL `https://api.reglifesim.com` (env opcional `REGLIFESIM_API_URL` com esse default).

### Snapshot table — `training_stats` (banco de Ranking / Supabase)

Criada via DDL script novo `scripts/ddl-training-stats.ts` (mesmo padrão de `scripts/ddl-career-stats.ts`; roda uma vez com `npx tsx`).

```sql
CREATE TABLE IF NOT EXISTS training_stats (
  student_email             text        NOT NULL,
  snapshot_date             date        NOT NULL,
  goal_repetitions          integer,
  min_accuracy_percent      integer,
  period_start              date,
  period_end                date,
  total_repetitions         bigint,
  avg_accuracy              numeric,     -- média ponderada por repetições
  spots_total               integer,
  spots_ok                  integer,     -- reps>=meta E accuracy>=min
  tournament_volume_target  integer,
  tournaments_played        integer,
  spot_results              jsonb,       -- array cru {spotName,repetitions,accuracyPercent}
  raw                       jsonb,       -- resposta bruta do aluno (auditoria)
  fetched_at                timestamptz,
  fetch_status              text,        -- 'ok' | 'error'
  fetch_error               text,
  PRIMARY KEY (student_email, snapshot_date)
);
CREATE INDEX IF NOT EXISTS ix_training_stats_fetched_at ON training_stats(fetched_at);
CREATE INDEX IF NOT EXISTS ix_training_stats_email ON training_stats(student_email);
```

Colunas agregadas (`total_repetitions`, `avg_accuracy`, `spots_total`, `spots_ok`) são derivadas de `spot_results` no momento do upsert, pra query rápida na tabela. O `spot_results`/`raw` guardam o detalhe pra expandir a linha e pra métricas futuras.

Regra dos agregados (aplicada no server ao gravar):
- `total_repetitions = Σ spot.repetitions`
- `avg_accuracy = Σ(spot.accuracyPercent × spot.repetitions) / Σ spot.repetitions` (0 se sem reps)
- `spots_total = spot_results.length`
- `spots_ok = count(spot: reps ≥ goal_repetitions E accuracyPercent ≥ min_accuracy_percent)`

### Camada de dados — em `src/lib/ranking-db.ts`

```ts
export interface TrainingStatRow {
  student_email: string;
  snapshot_date: string;       // ISO date
  goal_repetitions: number | null;
  min_accuracy_percent: number | null;
  total_repetitions: number | null;
  avg_accuracy: number | null;
  spots_total: number | null;
  spots_ok: number | null;
  tournament_volume_target: number | null;
  tournaments_played: number | null;
  spot_results: SpotTrainingResult[] | null;
  fetched_at: string | null;
  fetch_status: string | null;
  fetch_error: string | null;
}

// Última snapshot por aluno (MAX(snapshot_date) por email) — alimenta a tabela principal.
export async function getLatestTrainingStats(): Promise<{ rows: TrainingStatRow[] }>;

// Upsert de uma snapshot (chamado pela API route). ON CONFLICT (student_email, snapshot_date).
export async function upsertTrainingStat(input: {
  student_email: string;
  snapshot_date: string;
  goal_repetitions: number | null;
  min_accuracy_percent: number | null;
  period_start: string | null;
  period_end: string | null;
  total_repetitions: number | null;
  avg_accuracy: number | null;
  spots_total: number | null;
  spots_ok: number | null;
  tournament_volume_target: number | null;
  tournaments_played: number | null;
  spot_results: unknown;
  raw: unknown;
  fetch_status: string;
  fetch_error: string | null;
}): Promise<void>;
```

`getLatestTrainingStats` usa `DISTINCT ON (student_email) ... ORDER BY student_email, snapshot_date DESC` pra pegar a foto mais recente de cada aluno.

O upsert:
```sql
INSERT INTO training_stats (...) VALUES (...)
ON CONFLICT (student_email, snapshot_date) DO UPDATE SET
  goal_repetitions = EXCLUDED.goal_repetitions,
  ... (todas as colunas) ...,
  fetched_at = now();
```

### API route — `src/app/api/training-stats/refresh/route.ts` (novo)

- POST. Body: `{ "emails": string[] }`.
- Runtime `nodejs`, `dynamic = "force-dynamic"`, `maxDuration` alto (varredura pode demorar).
- Fatia os emails em **batches** (ex.: `BATCH = 100`) e pra cada batch:
  1. `fetchStudentEvaluations(batchEmails)`.
  2. Pra cada aluno na resposta: calcula agregados e `upsertTrainingStat(... status:'ok')`.
  3. Emails que não voltaram na resposta → grava `status:'error'` ("sem retorno da API") pra não sumir da tela.
  4. Se o batch inteiro falhar (rede/HTTP) → grava `status:'error'` pra todos os emails do batch.
  5. Delay leve entre batches (~150ms) pra não martelar a API.
- `snapshot_date` = data de hoje (do server).
- Retorna `{ total, ok, errors }`.

Client chama essa rota em lotes (ex.: manda no máx. ~300 emails por request; a rota re-fatia em 100). Se o grupo filtrado for grande, o client faz múltiplos requests sequenciais e soma o progresso — mesmo mecanismo de overlay/progress do `CareerTab`.

### Página server component (`page.tsx`)

1. `export const dynamic = "force-dynamic"`, runtime `nodejs`.
2. Lê `searchParams` de filtro (turma, cs, segmento, status default ACTIVE).
3. Query Prisma: alunos ativos (+ filtros) → `{ id, name, email, csMember, enrollments/turma, segment }`. Só quem tem email.
4. Query Ranking: `getLatestTrainingStats()` → mapa por email.
5. Faz o merge (aluno do Prisma × snapshot do Ranking por email) e passa pro `TrainingMonitor` a lista de alunos com/sem snapshot + as opções de filtro (turmas/CS disponíveis).

### Client component (`TrainingMonitor.tsx`)

Estado: `search`, ordenação, `onlyNeverUpdated`, progress do refresh, overlay local.

Render:
- **Header** com título e resumo do último sync (data da snapshot mais recente).
- **Toolbar:** filtros (turma / CS / segmento — via querystring, recarrega server) + busca local (nome/email) + botão **"Atualizar"** (com `confirm()` avisando que dispara chamadas externas) + filtro "só nunca atualizados".
- **Cards de resumo** (do grupo filtrado): alunos avaliados, total de repetições, % de alunos batendo a meta de volume, nº de alunos "em risco" (poucas reps ou acurácia baixa / sem treino no período).
- **Tabela por aluno** (ordenável): nome · email · total reps · acurácia média · spots OK / total · torneios jogados vs alvo · última atualização (relativo, ex.: "há 2 min" / "nunca atualizado" / badge de erro).
- **Linha expansível:** detalhe dos spots (`spotName`, reps, acurácia). Spot abaixo da meta destacado em vermelho (reps < meta **ou** accuracy < mínimo). Igual o deivid com 10 spots.
- **Refresh por linha:** ícone que atualiza um único aluno (POST com 1 email).

Cálculo client-side dos cards recalcula em cima da lista filtrada (O(N)).

## Tratamento de erros

- Ranking DB inacessível → server captura e renderiza Card vermelho ("Erro ao carregar treinos").
- API externa fora do ar durante refresh → cada email do batch vira `status:'error'` com a mensagem; a tela mostra badge "erro" mas mantém o dado antigo (última snapshot boa continua na `getLatestTrainingStats`? Não — DISTINCT ON pega o mais recente, que seria o erro do dia. Ver nota abaixo).
- Aluno sem email no Prisma → não entra na lista (não dá pra consultar).
- Aluno ativo sem nenhuma snapshot → aparece na tabela como "nunca atualizado".

**Nota sobre erro vs último bom:** o upsert de erro grava na linha `(email, hoje)`, mas mantemos as colunas de dado como `NULL` só quando não há retorno; se a API devolveu o aluno com sucesso gravamos os números. Como `getLatestTrainingStats` pega a snapshot de data mais recente, um erro de hoje pode ofuscar um dado bom de ontem. Para V1 aceitamos isso (o refresh é manual e o CSM reexecuta). Melhoria futura: preferir a última snapshot com `status='ok'`.

## O que NÃO está no escopo (V1)

- Gráfico/sparkline de evolução por aluno (os dados datados ficam salvos pra isso depois).
- Write-back / marcar aluno como "cobrado".
- Notificação automática de quem está treinando pouco.
- Integração com `/disparos-ia` ou WhatsApp.
- Metas editáveis pelo nosso lado (as metas vêm da API).
- Normalização/agrupamento de `spotName` (usamos o texto cru).
- Export CSV.

## Arquivos afetados

**Novos:**
- `src/services/reglifesim.ts` — client da API externa.
- `src/app/(dashboard)/controle-treinos/page.tsx` — server component.
- `src/app/(dashboard)/controle-treinos/TrainingMonitor.tsx` — client component.
- `src/app/api/training-stats/refresh/route.ts` — refresh route.
- `scripts/ddl-training-stats.ts` — cria a tabela `training_stats`.

**Modificados:**
- `src/lib/ranking-db.ts` — `getLatestTrainingStats` + `upsertTrainingStat` + tipos.
- `src/components/layout/sidebar.tsx` — item "Controle de Treinos".
- `.env` — `REGLIFESIM_API_TOKEN` (e opcional `REGLIFESIM_API_URL`).

**Sem mudança:**
- Prisma `Student` (só leitura).
- Demais tabelas do Ranking.
