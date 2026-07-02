import assert from "node:assert/strict";
import {
  segundaDaSemana,
  resolverSemana,
  semanaAnterior,
  semanaSeguinte,
  rotuloSemana,
} from "../src/lib/semana";

assert.equal(segundaDaSemana("2026-07-01"), "2026-06-29");
assert.equal(segundaDaSemana("2026-07-05"), "2026-06-29");
assert.equal(segundaDaSemana("2026-06-29"), "2026-06-29");
assert.deepEqual(resolverSemana("2026-07-01"), {
  key: "2026-06-29",
  inicio: "2026-06-29",
  fim: "2026-07-05",
});
assert.equal(semanaAnterior("2026-06-29"), "2026-06-22");
assert.equal(semanaSeguinte("2026-06-29"), "2026-07-06");
assert.equal(semanaSeguinte("2025-12-29"), "2026-01-05");
assert.equal(rotuloSemana("2026-06-29", "2026-07-05"), "29 jun – 5 jul");

console.log("verify-semana OK");
