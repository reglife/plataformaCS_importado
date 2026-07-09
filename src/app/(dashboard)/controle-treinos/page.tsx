import { prisma } from "@/lib/prisma";
import { getLatestTrainingStats, type TrainingStatRow } from "@/lib/ranking-db";
import { TrainingMonitor, type TrainingStudent } from "./TrainingMonitor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Valores validos do enum StudentSegment (prisma/schema.prisma).
const VALID_SEGMENTS = [
  "ONBOARDING",
  "ADOPTING",
  "ENGAGED",
  "POWER_USER",
  "AT_RISK",
];

interface SearchParams {
  turma?: string;
  cs?: string;
  segment?: string;
}

export default async function ControleTreinosPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;

  // Filtros -> where Prisma
  const where: Record<string, unknown> = {
    status: "ACTIVE",
    email: { not: "" },
  };
  if (sp.cs) where.csMemberId = sp.cs;
  // segment é enum no Prisma: valida contra a allow-list pra um ?segment=xyz
  // arbitrario na URL nao derrubar o findMany com 500.
  if (sp.segment && VALID_SEGMENTS.includes(sp.segment)) where.segment = sp.segment;
  if (sp.turma) {
    where.enrollments = { some: { memberGroup: sp.turma } };
  }

  const [students, csMembers, turmasRaw, statsRes] = await Promise.all([
    prisma.student.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        segment: true,
        csMember: { select: { name: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.csMember.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.enrollment.findMany({
      select: { memberGroup: true },
      distinct: ["memberGroup"],
      where: { memberGroup: { not: null } },
      orderBy: { memberGroup: "asc" },
    }),
    getLatestTrainingStats().then(
      (res) => ({ rows: res.rows, error: null as string | null }),
      (e: unknown) => ({
        rows: [] as TrainingStatRow[],
        error: e instanceof Error ? e.message : String(e),
      })
    ),
  ]);

  const statsError = statsRes.error;
  const statsByEmail = new Map(
    statsRes.rows.map((r) => [r.student_email.trim().toLowerCase(), r])
  );

  const rows: TrainingStudent[] = students.map((s) => {
    const stat = statsByEmail.get(s.email.trim().toLowerCase()) ?? null;
    return {
      id: s.id,
      name: s.name,
      email: s.email,
      segment: s.segment,
      csName: s.csMember?.name ?? null,
      stat,
    };
  });

  const turmas = turmasRaw
    .map((t) => t.memberGroup)
    .filter((v): v is string => !!v);

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Controle de Treinos</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Volume de repetições e acurácia dos alunos ativos (RegLifeSim).
        </p>
      </div>
      <TrainingMonitor
        rows={rows}
        turmas={turmas}
        csMembers={csMembers}
        filters={{ turma: sp.turma ?? "", cs: sp.cs ?? "", segment: sp.segment ?? "" }}
        statsError={statsError}
      />
    </div>
  );
}
