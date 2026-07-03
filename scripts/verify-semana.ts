import assert from "node:assert/strict";
import {
  isoWeekKey,
  intervaloIsoWeek,
  isoWeekAnterior,
  isoWeekSeguinte,
  rotuloIsoWeek,
} from "../src/lib/semana";

// Chave ISO da semana que contém o dia.
assert.equal(isoWeekKey("2026-07-03"), "2026-W27");
assert.equal(isoWeekKey("2026-06-29"), "2026-W27"); // segunda
assert.equal(isoWeekKey("2026-07-05"), "2026-W27"); // domingo
assert.equal(isoWeekKey("2026-01-01"), "2026-W01");
assert.equal(isoWeekKey("2025-12-29"), "2026-W01"); // segunda pertence à semana ISO 1 de 2026

// Intervalo segunda→domingo.
assert.deepEqual(intervaloIsoWeek("2026-W27"), {
  inicio: "2026-06-29",
  fim: "2026-07-05",
});

// Navegação.
assert.equal(isoWeekAnterior("2026-W27"), "2026-W26");
assert.equal(isoWeekSeguinte("2026-W27"), "2026-W28");
assert.equal(isoWeekAnterior("2026-W01"), "2025-W52");
assert.equal(isoWeekSeguinte("2026-W01"), "2026-W02");

// Rótulo.
assert.equal(rotuloIsoWeek("2026-W27"), "29 jun – 5 jul");

console.log("verify-semana OK");
