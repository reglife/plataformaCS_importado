import { listAlunoEstado, type AlunoEstado } from "@/lib/aluno-db";
import { FichasList } from "./FichasList";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function FichasPage() {
  let alunos: AlunoEstado[] = [];
  let loadError: string | null = null;

  try {
    alunos = await listAlunoEstado();
  } catch (e) {
    loadError = e instanceof Error ? e.message : String(e);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-neutral-100">Fichas dos Alunos</h1>
        <p className="text-sm text-neutral-500 mt-1">
          Estado atual de cada aluno — fase, flags e sinais de performance (fonte: Evê + n8n).
        </p>
      </div>
      <FichasList alunos={alunos} loadError={loadError} />
    </div>
  );
}
