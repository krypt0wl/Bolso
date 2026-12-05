import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { config } from "../src/config.js";
import { cifrar, decifrar } from "../src/lib/cifra.js";
import { montarEventoFixo, montarLembrete } from "../src/servicos/agenda.js";

test("cifra: volta o mesmo texto, muda a cada vez e recusa texto adulterado ou chave errada", () => {
  config.chaveIntegracoes = crypto.randomBytes(32).toString("base64");
  const guardado = cifrar("1//token-do-google");
  assert.equal(decifrar(guardado), "1//token-do-google");
  assert.notEqual(cifrar("1//token-do-google"), guardado);
  assert.ok(!guardado.includes("token"));
  const [iv, tag, dados] = guardado.split(".");
  const adulterado = Buffer.from(dados, "base64");
  adulterado[0] ^= 1;
  assert.throws(() => decifrar([iv, tag, adulterado.toString("base64")].join(".")));
  config.chaveIntegracoes = crypto.randomBytes(32).toString("base64");
  assert.throws(() => decifrar(guardado));
  config.chaveIntegracoes = "curta";
  assert.throws(() => cifrar("x"), /32 bytes/);
});

test("lembrete: com hora dura 30 min no fuso de São Paulo; sem hora é dia inteiro com aviso na véspera", () => {
  const comHora = montarLembrete({ titulo: "Pagar luz", data: "2026-12-31", hora: "23:45", minutosAntes: null, observacao: "R$ 120" });
  assert.deepEqual(comHora.start, { dateTime: "2026-12-31T23:45:00", timeZone: "America/Sao_Paulo" });
  assert.deepEqual(comHora.end, { dateTime: "2027-01-01T00:15:00", timeZone: "America/Sao_Paulo" });
  assert.equal(comHora.reminders.overrides[0].minutes, 60);
  assert.equal(comHora.description, "R$ 120\n\nCriado pelo Bolso");

  const diaInteiro = montarLembrete({ titulo: "Fatura", data: "2026-02-28", hora: null, minutosAntes: 30, observacao: null });
  assert.deepEqual(diaInteiro.start, { date: "2026-02-28" });
  assert.deepEqual(diaInteiro.end, { date: "2026-03-01" });
  assert.equal(diaInteiro.reminders.overrides[0].minutes, 30);
  assert.equal(montarLembrete({ titulo: "x", data: "2026-01-01", hora: null, minutosAntes: null }).reminders.overrides[0].minutes, 900);
});

test("gasto fixo vira evento mensal marcado; dia 29 a 31 cai no último dia do mês", () => {
  const fixo = { id: 7, descricao: "Netflix", valor: "44.90", dia: 15, proximaData: new Date("2026-12-15T00:00:00Z") };
  const evento = montarEventoFixo(fixo);
  assert.match(evento.summary, /Netflix · R\$\s44,90/);
  assert.deepEqual(evento.recurrence, ["RRULE:FREQ=MONTHLY;BYMONTHDAY=15"]);
  assert.deepEqual(evento.start, { date: "2026-12-15" });
  assert.deepEqual(evento.extendedProperties.private, { bolso: "fixo", bolsoFixo: "7" });
  assert.deepEqual(montarEventoFixo({ ...fixo, dia: 31, proximaData: new Date("2026-12-31T00:00:00Z") }).recurrence, ["RRULE:FREQ=MONTHLY;BYMONTHDAY=-1"]);
});
