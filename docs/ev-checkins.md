# EV check-ins: tabela `ev_checkins`

O EV (agente de WhatsApp, via n8n) grava seus check-ins semanais na tabela
`ev_checkins` do banco do ranking (Supabase, conexão `SUPABASE_RANKING_DATABASE_URL`).
O app **só lê** essa tabela — quem grava é o EV/n8n.

## Schema (o que o app espera)

| coluna | tipo | observação |
|---|---|---|
| `id` | bigint | PK |
| `aluno_id` | bigint | FK → `EV_registro_alunos(id)` |
| `semana` | text | semana ISO, ex. `2026-W27` |
| `status` | text | `pendente` \| `enviado` \| `respondido` |
| `mensagem` | text | mensagem que o EV enviou |
| `relato` | text | resposta do aluno (se houver) |
| `intencao` | text | ex. `INCENTIVO`, `RETOMADA` |
| `pct_jogos` | text | % de jogos (opcional) |
| `pct_treinos` | text | % de treinos (opcional) |
| `created_at` | timestamptz | |
| `responded_at` | timestamptz | preenchido quando o aluno responde |

O aluno é o cadastro real do EV em `EV_registro_alunos` (chaveado por `telefone`,
formato `5554...@s.whatsapp.net`).

## Onde aparece no app

- **`/disparos-ia`**: visão semanal agregada por aluno (status resumido, nº de
  check-ins, intenções, % jogos/treinos), navegável por semana ISO. Lida por
  `getEvCheckinsDaSemana` em [src/lib/ev-checkins.ts](../src/lib/ev-checkins.ts);
  agregação em [src/lib/disparos.ts](../src/lib/disparos.ts).
- **Ficha `/students/[id]`, aba Histórico**: seção "Check-ins do EV" (semana, status,
  intenção, mensagem enviada, relato). Resolvida pelo telefone do aluno
  (`prisma.student.phone` ↔ `EV_registro_alunos.telefone`, comparando só os dígitos)
  via `getEvCheckinsPorTelefone`.
