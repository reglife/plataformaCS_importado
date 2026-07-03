# EV check-ins no app: `/disparos-ia` + histórico da ficha

**Data:** 2026-07-03
**Branch:** `feat/disparos-ia`

## Contexto

O EV (agente de WhatsApp, via n8n) grava seus check-ins semanais na tabela
`ev_checkins` do banco do ranking (Supabase, mesma conexão `SUPABASE_RANKING_DATABASE_URL`).
O app foi construído contra uma tabela **suposta** `aluno_resumo_diario`, que não é o que
o EV realmente popula. Este desenho substitui o modelo antigo pela fonte real.

### Divergência descoberta

O código atual espera `aluno_resumo_diario` (resumo **diário** com `sentimento`,
`assunto`, `resumo`, `qtd_mensagens`; `id`/`aluno_id` uuid, FK pra `aluno`). A tabela
real é `ev_checkins`, com semântica e chaves diferentes:

| `ev_checkins` (real) | tipo | observação |
|---|---|---|
| `id` | bigint | |
| `aluno_id` | bigint | FK → **`EV_registro_alunos`** (não `aluno`) |
| `semana` | text | semana ISO, ex. `2026-W27` |
| `status` | text | `pendente` \| `enviado` \| `respondido` |
| `mensagem` | text? | mensagem que o EV enviou |
| `relato` | text? | resposta do aluno (se houver) |
| `intencao` | text? | ex. `INCENTIVO`, `RETOMADA` |
| `pct_jogos` | text? | |
| `pct_treinos` | text? | |
| `created_at` | timestamptz | |
| `responded_at` | timestamptz? | |

`EV_registro_alunos` é o **cadastro real de alunos** (bigint id, chaveado por
`telefone` no formato `5554...@s.whatsapp.net`). Não compartilha chave com a `aluno`
(uuid) do app — só telefone.

## Objetivo

1. Reconstruir `/disparos-ia` inteiramente sobre `ev_checkins` + `EV_registro_alunos`.
2. Mostrar os check-ins do EV na aba **Histórico** da ficha `/students/[id]`.
3. Remover o modelo antigo `aluno_resumo_diario` (código, doc do n8n e script de setup).

## Vínculos de dados (as três pontes)

```
# Visão semanal (/disparos-ia)
ev_checkins --(aluno_id = id)--> EV_registro_alunos        # nome/telefone do aluno
ev_checkins.semana = "2026-W27"                            # filtro direto por semana ISO

# "Ver ficha" a partir da visão semanal, e histórico na ficha
EV_registro_alunos.telefone  <--dígitos-->  prisma.student.phone
```

Normalização do telefone: `replace(/\D/g, "")` dos dois lados (mesma regra do `waLink`).
`"5554...@s.whatsapp.net"` → `"5554..."` ; `prisma.student.phone` → só dígitos.

> Nota de realidade: hoje a tabela `aluno` (Supabase) e a `prisma.student` local têm
> só dados de teste, então o match por telefone com os alunos reais do EV pode render
> zero até os cadastros baterem em produção. O código fica correto; a cobertura depende
> dos dados.

## Camada de dados

### Novo módulo `src/lib/ev-checkins.ts`

```ts
export type EvStatus = "pendente" | "enviado" | "respondido";

export interface EvCheckin {
  id: string;            // bigint -> ::text
  semana: string;        // "2026-W27"
  status: EvStatus;
  mensagem: string | null;
  relato: string | null;
  intencao: string | null;
  pct_jogos: string | null;
  pct_treinos: string | null;
  created_at: string;    // ::text
  responded_at: string | null;
}

export interface EvCheckinComAluno extends EvCheckin {
  ev_aluno_id: string;   // EV_registro_alunos.id (bigint -> ::text)
  nome: string | null;
  telefone: string | null;
}
```

Funções (via `withRankingClient`):

- `getEvCheckinsDaSemana(semanaKey: string): Promise<EvCheckinComAluno[]>`
  `where r.semana = $1`, join `EV_registro_alunos`, ordenado por `nome`, `created_at asc`.
  A agregação por aluno é feita em `src/lib/disparos.ts`.
- `getEvCheckinsPorTelefone(phone: string | null): Promise<EvCheckin[]>`
  Normaliza `phone` pra dígitos; join por `regexp_replace(telefone,'\D','','g') = $1`;
  ordenado por `semana desc`, `created_at desc`. Retorna `[]` se `phone` vazio.

### `src/lib/aluno-db.ts` — remover

Apagar `AlunoResumoDiario`, `ResumoDiarioComAluno`, `getAlunoResumosDiarios`,
`getResumosDaSemana`. O resto do módulo (`aluno`, snapshots, estado) continua.

### `src/lib/semana.ts` — helpers de semana ISO

`ev_checkins.semana` é semana ISO (`YYYY-Www`), mas a `semana.ts` atual chaveia por
segunda-feira (`YYYY-MM-DD`). Adicionar helpers ISO e migrar a navegação:

- `isoWeekKey(dia: string): string` → `"2026-W27"` (semana ISO que contém `dia`).
- `semanaIsoAtual(): string` → semana ISO de hoje em São Paulo.
- `isoWeekAnterior(key)`, `isoWeekSeguinte(key)`.
- `intervaloIsoWeek(key): { inicio: string; fim: string }` → segunda/domingo da semana ISO.
- `rotuloIsoWeek(key): string` → reusa `rotuloSemana(inicio, fim)`.

Remover os helpers antigos baseados em segunda (`resolverSemana`, `semanaAtualKey`,
`semanaAnterior`, `semanaSeguinte`) se nada mais os usar (verificar na implementação;
hoje só a `/disparos-ia` usa). `addDias`/`segundaDaSemana`/`hojeEmSaoPaulo`/`rotuloSemana`
permanecem (a matemática ISO os reutiliza).

## `/disparos-ia` (reconstruída)

### Agregação — `src/lib/disparos.ts`

Reescrever sobre `EvCheckinComAluno`. Uma linha por aluno na semana:

```ts
export interface LinhaSemana {
  ev_aluno_id: string;
  nome: string | null;
  telefone: string | null;
  statusResumo: EvStatus;      // rollup: respondido > enviado > pendente
  totalCheckins: number;
  intencoes: string[];         // distintas, na ordem de aparição
  pctJogos: string | null;     // último não-nulo da semana
  pctTreinos: string | null;   // último não-nulo da semana
  checkins: EvCheckinComAluno[];
}

export interface TotaisSemana {
  alunos: number;
  enviados: number;    // status enviado OU respondido (foi disparado)
  respondidos: number; // status respondido
  pendentes: number;   // status pendente
}
```

`SEVERIDADE_STATUS = { pendente: 0, enviado: 1, respondido: 2 }`; `statusResumo` = maior
severidade entre os check-ins do aluno na semana.

### Página `page.tsx`

- Query: `getEvCheckinsDaSemana(key)` onde `key = semana ISO` da URL (`?semana=`) ou atual.
- Navegação anterior/próxima por semana ISO; rótulo por `rotuloIsoWeek`.
- Bridge "Ver ficha": coletar telefones (dígitos) das linhas → `prisma.student.findMany`
  filtrando por telefone normalizado → mapa `telefoneDigitos → student.id`.
  (Como o Prisma não normaliza em SQL trivialmente, buscar `students` com `phone != null`
  e montar o mapa em memória por dígitos — volume pequeno.)

Colunas da tabela:

| Aluno | Status | Check-ins | Intenções | % jogos / treinos | Ficha |

Cards de totais: **Alunos contatados · Enviados · Respondidos · Pendentes**.

### Linha `DisparosRow.tsx`

- Célula Status: badge por `statusResumo` (Respondido=success, Enviado=warning,
  Pendente=neutral).
- Intenções: badges distintos (até 3 + "+N").
- Expandida: por check-in → badge de intenção, badge de status, **mensagem enviada**,
  e **relato do aluno** (se houver), + `% jogos / % treinos` quando presentes, com timestamp.

## Ficha `/students/[id]` — aba Histórico

### `page.tsx`

Trocar `const resumos = ... getAlunoResumosDiarios(aluno.id)` por
`const checkins = await getEvCheckinsPorTelefone(student.phone).catch(() => [])`.
Passar `checkins` pra `HistoricoTab`. Não depende mais da `aluno` (Supabase).

### `HistoricoTab.tsx`

Seção "Conversas com o EV" → **"Check-ins do EV"**. Por check-in: `semana`, badge de
status, intenção, mensagem enviada e relato do aluno. Notas da CS e Touchpoints ficam
como estão.

## Remoções

- `scripts/setup-aluno-resumo-diario-table.ts` — apagar (tabela não usada; `ev_checkins`
  é criada pelo lado do EV).
- `docs/ev-resumo-diario-n8n.md` — substituir por `docs/ev-checkins.md` documentando o
  schema real que o app **lê** (não descreve mais escrita de `aluno_resumo_diario`).

## Verificação

Não há runner de testes no projeto (sem script `test`). Verificação:

1. `npm run lint` e `npm run build` (typecheck) limpos.
2. `agregarSemana` é função pura — validar manualmente com um fixture de `ev_checkins`
   (mesmo aluno, múltiplos check-ins, status/intenções variados) via script tsx pontual.
3. Conferir `/disparos-ia` na semana atual (`2026-W27` tem dados reais) e navegação de
   semanas.
4. Conferir a aba Histórico numa ficha cujo `student.phone` bata com um `telefone` do EV.

## Fora de escopo

- Migrar `/students` (listagem/ficha) pra `EV_registro_alunos` como cadastro primário.
- Unificar `aluno` (Supabase) / `prisma.student` / `EV_registro_alunos`.
- Escrita (o app só lê `ev_checkins`; quem grava é o EV/n8n).
