import type { AlunoEstado } from "@/lib/aluno-db";
import type { StudentCore } from "../types";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { STUDENT_STATUS_LABEL, STUDENT_STATUS_VARIANT } from "@/lib/aluno-format";

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <dt className="text-neutral-500">{k}</dt>
      <dd className={`text-neutral-300 text-right ${mono ? "font-mono text-[11px]" : ""}`}>{v}</dd>
    </div>
  );
}

export function CadastroCsTab({ student, aluno }: { student: StudentCore; aluno: AlunoEstado | null }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Identidade & CS</p>
        <dl className="text-xs divide-y divide-neutral-800/40">
          <Row k="Nome" v={student.name} />
          <Row k="Email" v={student.email} />
          <Row k="Telefone" v={student.phone ?? "—"} />
          <Row k="Documento" v={student.document ?? "—"} />
          <Row k="CSM" v={student.csMemberName ?? "Não atribuído"} />
          <div className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-neutral-500">Status</dt>
            <dd><Badge variant={STUDENT_STATUS_VARIANT[student.status] ?? "secondary"} dot>{STUDENT_STATUS_LABEL[student.status] ?? student.status}</Badge></dd>
          </div>
        </dl>
        {student.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {student.tags.map((t) => (
              <span key={t.name} className="rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset"
                style={{ color: t.color, borderColor: `${t.color}40`, backgroundColor: `${t.color}14` }}>
                {t.name}
              </span>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-6">
        <p className="text-[13px] font-semibold uppercase tracking-wider text-neutral-400 mb-3">Chaves & Ficha</p>
        <dl className="text-xs divide-y divide-neutral-800/40">
          <Row k="Curseduca ID" v={student.cursEducaId ?? "—"} mono />
          <Row k="Clint Contact" v={student.clintContactId ?? "—"} mono />
          <Row k="SharkScope nick" v={aluno?.sharkscope_nick ?? "—"} mono />
          <Row k="RegLife Sim ID" v={aluno?.reglifesim_id ?? "—"} mono />
        </dl>
        <p className="mt-4 text-[11px] text-neutral-600">A edição destes campos (e &quot;Forçar fase&quot;) chega no Bloco 2.</p>
      </Card>
    </div>
  );
}
