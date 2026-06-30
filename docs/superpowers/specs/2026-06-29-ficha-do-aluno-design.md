# Ficha do Aluno — Design (v1, somente leitura)

**Data:** 2026-06-29
**Status:** Aprovado (design), pendente implementação

## Contexto

O usuário rodou um SQL no Supabase "oficial" (o mesmo banco de ranking já usado pelo
app via `SUPABASE_RANKING_DATABASE_URL` / `src/lib/ranking-db.ts`) criando um modelo de
aluno **novo e paralelo** ao `Student` do Prisma. Esse modelo é a "fonte da verdade"
para a Evê (IA) + n8n, focado na régua de 90 dias e em sinais de performance de poker.

Objetos criados no schema `public` do banco de ranking:

- `aluno` — estado atual do aluno (identidade, chaves de costura, ciclo de vida,
  sinais de performance, estado operacional/antiloop, metadados).
- `aluno_snapshot_quinzenal` — uma linha por aluno por quinzena (memória p/ evolução).
- `vw_aluno_estado` — view que deriva, a partir das colunas cruas de `aluno` + último
  snapshot: `dias_desde_compra`, `fase` (ativacao/rotina/acompanhamento/consolidacao/
  pos_onboarding/sem_data), `pct_plano`, e 3 flags booleanas
  (`flag_forms_pendente`, `flag_risco`, `flag_alto_potencial`).

Hoje `aluno` está com 0 linhas (será populada pela Evê/n8n + jobs SharkScope/Trainer).

`curseduca_id` é a chave que (futuramente) cruza este aluno com o `Student` do Prisma.

## Objetivo

Criar uma **ficha do aluno** dentro da plataforma CS: uma visão dedicada que lê
`vw_aluno_estado` (+ snapshots) e mostra ao time de CS humano o estado, a fase, as
flags, os sinais de performance e a evolução quinzenal de cada aluno.

## Decisões

- **Formato:** página dedicada + nova seção no menu (não modal, não aba em /students).
- **Escopo v1:** somente leitura. Nenhuma escrita no banco.
- **Dados de teste:** seed de 2-3 alunos de exemplo (fases/flags variadas) + snapshots,
  removível.
- **Menu:** label "Fichas", rota `/fichas` (ajustável).
- **Sem paginação** na lista v1 (volume baixo no início).

## Arquitetura

Segue o padrão de `gestao-profit`: **server component** (`dynamic = "force-dynamic"`,
`runtime = "nodejs"`) que chama funções de uma lib de dados e passa o resultado pra
client components. Erros tratados via `Promise.allSettled` + mensagem de erro renderizada
(igual `gestao-profit/page.tsx`).

### Camada de dados — `src/lib/aluno-db.ts`

Nova lib (mesmo estilo de `ranking-db.ts`, reusa `withRankingClient`):

- `type AlunoEstado` — espelha as colunas de `vw_aluno_estado`.
- `type AlunoSnapshot` — espelha `aluno_snapshot_quinzenal`.
- `listAlunoEstado(filtros?)` → `AlunoEstado[]` lendo `vw_aluno_estado`, ordenado por
  nome. Filtros opcionais (fase, status_atendimento, flag) aplicados em SQL ou em memória.
- `getAlunoEstado(id)` → `AlunoEstado | null`.
- `getAlunoSnapshots(id)` → `AlunoSnapshot[]` ordenado por `referencia` asc.

Todas tratam DB inacessível devolvendo erro propagável (caller usa allSettled).

### Rotas / UI

**Lista — `src/app/(dashboard)/fichas/page.tsx`** (server) + client de tabela/filtros:
Tabela de `vw_aluno_estado` com colunas: Nome · Fase (badge) · Flags (ícones risco/forms/
potencial) · % do plano · Profit recente · Atendimento (eve/humano/ok) · Próximo check-in.
Busca por nome/whatsapp + filtros por fase, flag e status de atendimento. Linha → ficha.

**Ficha — `src/app/(dashboard)/fichas/[id]/page.tsx`** (server carrega estado + snapshots):
Blocos:
1. **Cabeçalho** — nome, WhatsApp (link `wa.me`), email, badges de fase + status de
   atendimento + responsável humano, "X dias desde a compra".
2. **Régua de 90 dias** — timeline visual das fases destacando a atual; datas de
   compra/ingresso.
3. **Alertas/Flags** — cards coloridos pras 3 flags, com `forms_status` e nº de toques
   de resgate.
4. **Sinais de performance** — volume, treinos, profit recente, spots
   (`concluídos/total` + `pct_plano` em barra), com "atualizado em".
5. **Evolução quinzenal** — gráfico recharts (linguagem da `EvolutionTab`) lendo os
   snapshots. Estado vazio caprichado quando não houver snapshot.
6. **Atendimento** — status, responsável, último/próximo check-in, último resgate (leitura).
7. **Chaves de costura** (rodapé discreto) — `curseduca_id`, `sharkscope_nick`,
   `reglifesim_id`.

### Navegação — `src/components/layout/sidebar.tsx`

Adicionar item `{ href: "/fichas", label: "Fichas", icon: <IdCard/UserCircle> }` em `mainNav`.

### Seed — `scripts/seed-aluno.mjs`

Script Node (lê `SUPABASE_RANKING_DATABASE_URL` do `.env`, usa `pg`) que insere 2-3 alunos
cobrindo fases e flags distintas + alguns snapshots quinzenais. Idempotente o suficiente
pra rodar de novo (ex.: identifica por `whatsapp`/`email` de teste). Removível.

## Componentes (isolamento)

- `aluno-db.ts` — único ponto de acesso ao banco; tipos exportados. Testável isolado.
- Lista (client) — recebe `AlunoEstado[]`, faz busca/filtro em memória, sem fetch próprio.
- Ficha (blocos client) — recebem props já carregadas pelo server; puramente apresentação.
- Gráfico de evolução — componente client dedicado, recebe `AlunoSnapshot[]`.

## Tratamento de erros / edge cases

- DB inacessível → bloco de erro com mensagem (padrão `gestao-profit`).
- Aluno não encontrado (`getAlunoEstado` null) → `notFound()` do Next.
- 0 alunos na lista → estado vazio explicando que a Evê/n8n ainda não populou.
- Sem snapshots → estado vazio no gráfico, resto da ficha funciona.
- Campos nulos (`null` em volume/profit/datas) → fallback "—" / "Nunca".
- `fase = 'sem_data'` (sem `data_compra`) → tratar na régua sem quebrar.

## Fora de escopo (v2+)

- Ações de escrita: assumir atendimento, marcar OK, registrar check-in.
- Ligação com `Student` do Prisma por `curseduca_id` (ficha unificada).
- Paginação / virtualização da lista.
- RLS / policies (n8n usa service role; front lê via `withRankingClient` server-side).
