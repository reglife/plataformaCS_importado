import { notFound } from "next/navigation";
import { getAlunoEstado, getAlunoSnapshots } from "@/lib/aluno-db";
import { FichaView } from "./FichaView";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const aluno = await getAlunoEstado(id).catch(() => null);
  if (!aluno) notFound();

  const snapshots = await getAlunoSnapshots(id).catch(() => []);

  return <FichaView aluno={aluno} snapshots={snapshots} />;
}
