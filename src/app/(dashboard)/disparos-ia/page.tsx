import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getResumosDaSemana } from "@/lib/aluno-db";
import { agregarSemana, totaisSemana } from "@/lib/disparos";
import {
  resolverSemana,
  semanaAtualKey,
  semanaAnterior,
  semanaSeguinte,
  rotuloSemana,
} from "@/lib/semana";
import { Card } from "@/components/ui/card";
import { DisparosRow } from "./DisparosRow";
import { ChevronLeft, ChevronRight, Bot } from "lucide-react";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function DisparosIaPage({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string }>;
}) {
  const { semana } = await searchParams;
  const { key, inicio, fim } = resolverSemana(semana);

  const rows = await getResumosDaSemana(inicio, fim).catch(() => []);
  const linhas = agregarSemana(rows);
  const totais = totaisSemana(linhas);

  const cursIds = linhas
    .map((l) => l.curseduca_id)
    .filter((x): x is string => Boolean(x));
  const students = cursIds.length
    ? await prisma.student
        .findMany({
          where: { cursEducaId: { in: cursIds } },
          select: { id: true, cursEducaId: true },
        })
        .catch(() => [] as { id: string; cursEducaId: string | null }[])
    : [];
  const studentByCurseduca = new Map(
    students.map((s) => [s.cursEducaId, s.id])
  );

  const atual = semanaAtualKey();
  const ehSemanaAtual = key >= atual;
  const hrefAnterior = `/disparos-ia?semana=${semanaAnterior(key)}`;
  const hrefSeguinte = `/disparos-ia?semana=${semanaSeguinte(key)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-neutral-50">
            <Bot className="h-5 w-5 text-primary-500" /> Disparos da IA
          </h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            Resumos das conversas do EV com os alunos, por semana
          </p>
        </div>

        <div className="flex items-center gap-1">
          <Link
            href={hrefAnterior}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
            title="Semana anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="min-w-[140px] text-center text-sm font-medium text-neutral-200">
            {rotuloSemana(inicio, fim)}
          </span>
          {ehSemanaAtual ? (
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-700"
              title="Semana atual"
            >
              <ChevronRight className="h-4 w-4" />
            </span>
          ) : (
            <Link
              href={hrefSeguinte}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
              title="Próxima semana"
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Alunos contatados
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-50">
            {totais.alunos}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Mensagens
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-50">
            {totais.mensagens}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Em risco / atenção
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-50">
            <span className="text-destructive-500">{totais.risco}</span>
            <span className="text-neutral-600"> / </span>
            <span className="text-warning-500">{totais.atencao}</span>
          </p>
        </Card>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-neutral-800/60">
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Aluno
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Sentimento
                </th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Dias
                </th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Msgs
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Assuntos
                </th>
                <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Ficha
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Bot className="h-10 w-10 text-neutral-700" />
                      <p className="text-sm text-neutral-400">
                        Nenhuma conversa do EV nesta semana.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                linhas.map((linha) => (
                  <DisparosRow
                    key={linha.aluno_id}
                    linha={linha}
                    studentId={
                      linha.curseduca_id
                        ? studentByCurseduca.get(linha.curseduca_id) ?? null
                        : null
                    }
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
