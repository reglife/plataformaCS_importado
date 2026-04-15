import { NextResponse } from "next/server";
import { validateCredentials, iterateAllEnrollments } from "@/services/curseduca";

const situationLabel: Record<number, string> = {
  1: "Em andamento",
  2: "Cancelado",
  3: "Expirado",
  4: "Concluido",
};

function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString("pt-BR");
  } catch {
    return value;
  }
}

const CSV_HEADERS = [
  "ID Matricula",
  "Aluno - Nome",
  "Aluno - Email",
  "Aluno - ID Curseduca",
  "Turma",
  "Curso",
  "ID Curso",
  "Progresso (%)",
  "Situacao",
  "ID Situacao",
  "Matriculado Em",
  "Iniciado Em",
  "Concluido Em",
  "Expira Em",
].join(",");

export async function GET() {
  const creds = validateCredentials();
  if (!creds.valid) {
    return NextResponse.json({ error: creds.error }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const date = new Date().toISOString().slice(0, 10);

  const stream = new ReadableStream({
    async start(controller) {
      try {
        // BOM + header
        controller.enqueue(encoder.encode("\uFEFF" + CSV_HEADERS + "\r\n"));

        let count = 0;
        for await (const batch of iterateAllEnrollments(500)) {
          const lines = batch.map((e) => {
            const row = [
              escapeCell(e.id),
              escapeCell(e.member?.name),
              escapeCell(e.member?.email),
              escapeCell(e.member?.id),
              escapeCell(e.memberGroup?.name),
              escapeCell(e.content?.title),
              escapeCell(e.content?.id),
              escapeCell(Math.round(e.progress ?? 0)),
              escapeCell(situationLabel[e.situationId] ?? String(e.situationId)),
              escapeCell(e.situationId),
              escapeCell(formatDate(e.boughtAt)),
              escapeCell(formatDate(e.startedAt)),
              escapeCell(formatDate(e.finishedAt)),
              escapeCell(formatDate(e.expiresAt)),
            ];
            return row.join(",");
          });

          controller.enqueue(encoder.encode(lines.join("\r\n") + "\r\n"));
          count += batch.length;
          console.log(`[EnrollmentExport] ${count} enrollments written...`);
        }

        console.log(`[EnrollmentExport] Done. Total: ${count}`);
        controller.close();
      } catch (err) {
        console.error("[EnrollmentExport] Error:", err);
        controller.error(err);
      }
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="matriculas_curseduca_${date}.csv"`,
      "Transfer-Encoding": "chunked",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
