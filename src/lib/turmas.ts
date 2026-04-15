/**
 * Turmas que compõem a COMUNIDADE RegLife.
 * Usadas para filtro agregado no dashboard e na página de alunos.
 */
export const TURMAS_COMUNIDADE = [
  "Black Friday 2025",
  "COM - 2 Anos",
  "COM - 5 anos",
  "COM - Anual",
  "COM - Mensal",
  "COM - Vitalício",
  "COM 3.0 - 2 Anos",
  "COM 3.0 - 3 anos",
  "COM 3.0 - Anual",
  "COM 3.0 - Bolsa e Prêmios",
  "COM 3.0 - Semestral",
  "COM Perpétuo - Anual",
  "COM16",
  "COM16 Vitalício",
];

/**
 * Prisma OR condition: student has at least one active enrollment
 * in any turma from COMUNIDADE.
 */
export function comunidadeEnrollmentFilter(onlyActive = true) {
  return {
    enrollments: {
      some: {
        ...(onlyActive ? { situation: "ACTIVE" } : {}),
        memberGroup: {
          in: TURMAS_COMUNIDADE,
        },
      },
    },
  };
}

/**
 * Prisma where clause for filtering enrollments directly by COMUNIDADE turmas.
 */
export function comunidadeEnrollmentWhere(onlyActive = true) {
  return {
    ...(onlyActive ? { situation: "ACTIVE" } : {}),
    memberGroup: {
      in: TURMAS_COMUNIDADE,
    },
  };
}
