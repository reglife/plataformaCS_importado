# Aluno Unificado (Alunos + Fichas) — Design

**Data:** 2026-06-30
**Status:** Aprovado (design), pendente plano
**Base de branch:** nasce de `feat/ficha-aluno` (reaproveita os componentes da ficha).

## Contexto

Hoje existem duas telas com o mesmo propósito mas backends diferentes:

| | Alunos (`/students`) | Fichas (`/fichas`) |
|---|---|---|
| Banco | Postgres local (Prisma) | Supabase de ranking |
| Modelo | `Student` | `aluno` / `vw_aluno_estado` |
| Origem | Sync Curseduca | Evê + n8n |
| População | 3.000+ reais | ~vazio (3 de teste) |
| Fase | `segment` (taxonomia antiga) | régua de 90 dias (`fase`, derivada de `data_compra`) |

Elas se cruzam por `curseduca_id` ↔ `Student.cursEducaId`. Objetivo: **unificar numa só experiência**,
com controles de fase e cadastro de aluno num único local, otimizando espaço em tela e UX do time CS.

## Decisões (tomadas no brainstorm)

1. **Arquitetura:** manter os 2 bancos, UI unificada que junta por `curseduca_id`. Sem migração.
2. **Escopo de edição:** cadastro completo + controles de fase (escrita).
3. **Fase:** automática (régua 90d) **+ override manual** (CS pode forçar).
4. **Layout:** página com **abas**.
5. **IA das abas:** Visão geral / Performance & Fase / Cadastro & CS / Histórico; controle de fase na aba
   Performance; botão "Novo aluno" na lista.
6. **`segment` sai da UI** (régua vira a fase oficial); coluna permanece no banco (não removida).
7. Detalhe vira **`/students/[id]`**; `/fichas` e `/fichas/[id]` **redirecionam**; item "Fichas" sai da sidebar.

## Arquitetura

Server component (`dynamic = "force-dynamic"`, `runtime = "nodejs"`) carrega os dados dos dois bancos e
passa pra um detalhe com abas (client onde precisa de interação).

### Join dos dados
- Carrega `Student` (Prisma) por `id`. Dele sai `cursEducaId`.
- Busca `aluno`/`vw_aluno_estado` (Supabase) por `curseduca_id = cursEducaId` (via `aluno-db.ts`).
- Se não há linha `aluno` (caso comum hoje): abas de ficha mostram estado vazio; a **primeira escrita de
  ficha cria a linha** (upsert por `curseduca_id`). A ficha nasce sob demanda.

### Mudanças de schema
- **Supabase (`aluno`):** adicionar `fase_override text null` com `check (fase_override in
  ('ativacao','rotina','acompanhamento','consolidacao','pos_onboarding'))`. Alterar `vw_aluno_estado`:
  expor `fase_auto` (a derivada atual) e redefinir `fase = coalesce(fase_override, fase_auto)`.
- **Prisma:** sem mudança de modelo (campos de identidade/CSM/tags já existem).

### Rotas / componentes
- **`/students` (lista):** mantém como está (busca/filtros/export/sync). Ganha botão **"Novo aluno"**.
  Sem coluna de fase v1 (evita join cross-DB em 3.000 linhas).
- **`/students/[id]` (detalhe, novo):** cabeçalho global + 4 abas:
  - **Visão geral** (leitura): KPIs (health · fase+dias · profit · %plano), flags ativas, próximo check-in, atendimento.
  - **Performance & Fase**: régua 90d + "Forçar fase" (grava `fase_override`); sinais (volume/treinos/profit/spots+%plano); gráfico de evolução. Reusa `EvolutionChart` e os blocos da ficha.
  - **Cadastro & CS** (escrita): identidade (nome, email, telefone, documento), chaves (`curseduca_id`, `sharkscope_nick`, `reglifesim_id`), CSM, tags, datas (`data_compra`/`data_ingresso`), `status_atendimento`/responsável.
  - **Histórico**: notas da CS (+nova) e timeline de mudanças/touchpoints.
- **Reaproveitamento:** `FichaView`/blocos, `EvolutionChart`, `shared.ts` da feature de ficha viram peças
  das abas. `/fichas/*` reduz a redirects.
- **Sidebar:** remove o item "Fichas".

### Escrita (banco certo por campo)
- Identidade/CS (nome, contatos, CSM, tags, notas) → **Prisma**, `PATCH /api/students/[id]` (novo).
- Ficha (datas, chaves, atendimento, `fase_override`) → **Supabase**, nova função `upsertAluno(curseduca_id, patch)`
  em `aluno-db.ts` + nova API route. Upsert por `curseduca_id`.
- **"Novo aluno"**: cria `Student` (Prisma) + linha `aluno` (Supabase) ligados por `curseduca_id`
  (gerado se não vier da Curseduca).

## Componentes (isolamento)
- `aluno-db.ts`: ganha `getAlunoByCurseduca(curseduca_id)` e `upsertAluno(...)`. Único ponto de escrita no Supabase.
- Camada Prisma de student: leitura existente + `PATCH /api/students/[id]` e `POST /api/students` (novo aluno).
- Detalhe: server carrega dados; cada aba é um componente focado. Abas de edição são client (forms controlados).
- Régua/controle de fase: componente client dedicado (server passa `fase_auto` + `fase_override`).

## Erros / edge cases
- Student inexistente → `notFound()`.
- Sem `cursEducaId` no Student → abas de ficha em modo "vincular" (define curseduca_id no Cadastro pra criar a ficha).
- Supabase indisponível → abas de ficha mostram erro; abas Prisma seguem funcionando (e vice-versa).
- Upsert concorrente com n8n → upsert por `curseduca_id` (não sobrescreve campos não enviados; PATCH parcial).
- `fase_override` inválida → barrada pelo check; UI só oferece fases válidas.
- Edição salva → revalida a página (server) pra refletir o estado novo.

## Faseamento do plano (uma feature, 2 blocos)
- **Bloco 1 — leitura unificada:** `/students/[id]` com abas + join + reuso dos blocos da ficha; redirect de
  `/fichas`; remove item da sidebar. Entrega o valor visual.
- **Bloco 2 — escrita:** `fase_override` + view; `PATCH /api/students/[id]`; `upsertAluno` + API; edição
  Cadastro & CS; "Forçar fase"; "Novo aluno".

## Fora de escopo
- Migração pra banco único; remoção do `segment`/models antigos.
- Coluna de fase na lista `/students`.
- Histórico de mensagens WhatsApp na aba Histórico (só notas/touchpoints por ora).
- Decisão de merge/limpeza das branches `feat/ficha-aluno` e `chore/remove-unused-pages` (tratada à parte).
