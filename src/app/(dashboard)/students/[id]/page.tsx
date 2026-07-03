import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getAlunoByCurseduca, getAlunoSnapshots } from "@/lib/aluno-db";
import { getEvCheckinsPorTelefone } from "@/lib/ev-checkins";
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
  const checkins = await getEvCheckinsPorTelefone(student.phone).catch(() => []);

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
          { key: "historico", label: "Histórico", content: <HistoricoTab notes={student.notes} touchpoints={student.touchpoints} checkins={checkins} /> },
        ]}
      />
    </div>
  );
}
