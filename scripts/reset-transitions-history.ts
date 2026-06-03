// Limpa a tabela enrollment_status_changes para descartar o "ruido" do
// primeiro sync (transicoes detectadas mas que aconteceram em algum momento
// do passado, gravadas com changedAt = data do sync).
//
// Apos rodar este script, a tabela fica vazia e o proximo sync so vai gravar
// transicoes que ocorrerem dali em diante.
//
// Como usar (aponta pra DATABASE_URL de producao):
//   DATABASE_URL="postgresql://..." npx tsx scripts/reset-transitions-history.ts
// ou, dentro do container:
//   docker exec -it <container> npx tsx scripts/reset-transitions-history.ts

import { prisma } from "@/lib/prisma";

async function main() {
  const before = await prisma.enrollmentStatusChange.count();
  console.log(`Registros atuais em enrollment_status_changes: ${before}`);

  if (before === 0) {
    console.log("Tabela ja esta vazia. Nada a fazer.");
    return;
  }

  console.log("Apagando todos os registros...");
  const result = await prisma.enrollmentStatusChange.deleteMany({});
  console.log(`Apagados: ${result.count}`);

  const after = await prisma.enrollmentStatusChange.count();
  console.log(`Registros restantes: ${after}`);

  if (after !== 0) {
    throw new Error(`Esperava 0 registros restantes, mas sobrou ${after}`);
  }
  console.log("OK. Proximo sync comeca o historico do zero.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
