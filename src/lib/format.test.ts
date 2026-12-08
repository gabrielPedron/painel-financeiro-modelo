// Rodar: bun run test (Node 24 lê TypeScript direto).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatBRL,
  formatBRLCompact,
  formatDate,
  formatDateInput,
  formatDateTime,
  formatNumber,
  formatPercent,
} from "./format.ts";

// Intl usa espaço não separável depois de "R$".
const brl = (s: string) => s.replace(/\u00a0/g, " ");

test("valor ausente vira traço, zero continua zero (ui-04, regra 6 do CONTEXTO-IA)", () => {
  for (const vazio of [null, undefined, Number.NaN]) {
    assert.equal(formatBRL(vazio), "—");
    assert.equal(formatPercent(vazio), "—");
    assert.equal(formatNumber(vazio), "—");
    assert.equal(formatBRLCompact(vazio), "—");
  }
  assert.equal(brl(formatBRL(0)), "R$ 0,00");
  assert.equal(formatPercent(0), "0,0%");
  assert.equal(formatNumber(0), "0");
  assert.equal(brl(formatBRL(-1234.5)), "-R$ 1.234,50");
  assert.equal(brl(formatBRL(10, { showSign: true })), "+R$ 10,00");
});

test("data sem hora é dia de calendário (ui-02)", () => {
  assert.equal(formatDate("2026-09-17"), "17/09/2026");
  assert.equal(formatDate("2026-10-01"), "01/10/2026");
});

test("data com hora continua no horário de Brasília", () => {
  // 02:30 UTC do dia 18 ainda é dia 17 em São Paulo.
  assert.equal(formatDate("2026-09-18T02:30:00Z"), "17/09/2026");
  assert.equal(formatDateTime("2026-09-18T02:30:00Z"), "17/09/2026, 23:30");
});

test("data vazia vira traço", () => {
  assert.equal(formatDate(null), "—");
  assert.equal(formatDate(""), "—");
});

test("o campo de data do editar mostra o mesmo dia que a lista", () => {
  // Custo lançado às 22:30 de 06/12 em São Paulo: a API manda 01:30 UTC do dia 7.
  const lancado = "2026-12-07T01:30:00+00:00";
  assert.equal(formatDate(lancado), "06/12/2026");
  assert.equal(formatDateInput(lancado), "2026-12-06");
  // meia-noite e meio-dia de São Paulo (o que os custos por período e o editar gravam) ficam no próprio dia
  assert.equal(formatDateInput("2026-06-01T03:00:00+00:00"), "2026-06-01");
  assert.equal(formatDateInput("2026-06-01T15:00:00+00:00"), "2026-06-01");
  // "hoje" às 22:30 de 31/12 em São Paulo ainda é 31/12 (o "pago em" não pode cair no mês seguinte)
  assert.equal(formatDateInput(new Date("2027-01-01T01:30:00Z")), "2026-12-31");
  // data sem hora (data da nota) fica como está; sem data, o campo fica vazio
  assert.equal(formatDateInput("2026-09-17"), "2026-09-17");
  assert.equal(formatDateInput(null), "");
});
