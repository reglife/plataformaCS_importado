import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getEvCheckinsDaSemana, soDigitos } from "@/lib/ev-checkins";
import { agregarSemana, totaisSemana } from "@/lib/disparos";
import {
  semanaIsoAtual,
  isoWeekAnterior,
  isoWeekSeguinte,
  rotuloIsoWeek,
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
  const atual = semanaIsoAtual();
  const key = semana ?? atual;

  const rows = await getEvCheckinsDaSemana(key).catch(() => []);
  const linhas = agregarSemana(rows);
  const totais = totaisSemana(linhas);

  // Ponte "Ver ficha": telefone (dígitos) do EV ↔ prisma.student.phone.
  const students = await prisma.student
    .findMany({
      where: { phone: { not: null } },
      select: { id: true, phone: true },
    })
    .catch(() => [] as { id: string; phone: string | null }[]);
  const studentByPhone = new Map<string, string>();
  for (const s of students) {
    const d = soDigitos(s.phone);
    if (d && !studentByPhone.has(d)) studentByPhone.set(d, s.id);
  }

  const ehSemanaAtual = key >= atual;
  const hrefAnterior = `/disparos-ia?semana=${isoWeekAnterior(key)}`;
  const hrefSeguinte = `/disparos-ia?semana=${isoWeekSeguinte(key)}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-neutral-50">
            <Bot className="h-5 w-5 text-primary-500" /> Disparos da IA
          </h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            Check-ins do EV com os alunos, por semana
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
            {rotuloIsoWeek(key)}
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

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
            Enviados
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-50">
            {totais.enviados}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Respondidos
          </p>
          <p className="mt-1 text-2xl font-bold text-success-500">
            {totais.respondidos}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-wider text-neutral-500">
            Pendentes
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-400">
            {totais.pendentes}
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
                  Status
                </th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Check-ins
                </th>
                <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Intenções
                </th>
                <th className="px-4 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  % jogos / treinos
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
                        Nenhum check-in do EV nesta semana.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                linhas.map((linha) => (
                  <DisparosRow
                    key={linha.ev_aluno_id}
                    linha={linha}
                    studentId={
                      studentByPhone.get(soDigitos(linha.telefone)) ?? null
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
