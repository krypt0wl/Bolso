import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { ehErroTemporario } from "../src/ia/cliente.js";
import { esquemaExtracao } from "../src/ia/esquemas.js";
import { parteConteudo } from "../src/ia/extrair.js";
import { calcularCustoGemini, lerResposta, montarPedido } from "../src/ia/gemini.js";

test("custo do Gemini cobra o cache mais barato e conta o raciocínio como saída", () => {
  const custo = calcularCustoGemini("gemini-3.8-flash", {
    promptTokenCount: 1000,
    cachedContentTokenCount: 800,
    candidatesTokenCount: 100,
    thoughtsTokenCount: 50,
  });
  assert.equal(custo.tokensEntrada, 1000);
  assert.equal(custo.tokensSaida, 150);
  assert.equal(custo.custoUsd, (200 * 1.5 + 800 * 0.15 + 150 * 7.5) / 1e6);
  // Sem usageMetadata (resposta bloqueada, por exemplo) o custo fica zerado em vez de quebrar
  assert.equal(calcularCustoGemini("gemini-3.8-flash").custoUsd, 0);
});

test("pedido ao Gemini leva instruções, schema sem $schema e nível de raciocínio", () => {
  const pedido = montarPedido({
    modelo: "gemini-3.8-flash",
    instrucoes: "Leia o cupom",
    partes: [{ text: "oi" }],
    esquema: esquemaExtracao(["Mercado", "Outros"]),
  });
  assert.equal(pedido.model, "gemini-3.8-flash");
  assert.equal(pedido.config.systemInstruction, "Leia o cupom");
  assert.equal(pedido.config.responseMimeType, "application/json");
  assert.equal(pedido.config.thinkingConfig.thinkingLevel, "LOW");
  const schema = pedido.config.responseJsonSchema;
  assert.equal(schema.$schema, undefined);
  assert.deepEqual(schema.required, ["transacoes", "observacao"]);
  const transacao = schema.properties.transacoes.items;
  assert.match(transacao.properties.categoria.description, /Mercado, Outros/);
  assert.ok(transacao.required.includes("parcela_atual"));

  const semInstrucoes = montarPedido({ modelo: "m", partes: [], esquema: z.object({ a: z.string() }), pensamento: "MINIMAL" });
  assert.equal("systemInstruction" in semInstrucoes.config, false);
  assert.equal(semInstrucoes.config.thinkingConfig.thinkingLevel, "MINIMAL");
});

test("resposta do Gemini é validada pelo schema e erros viram mensagens claras", () => {
  const esquema = z.object({ dicas: z.array(z.string()) });
  const ok = { text: '{"dicas":["Economize"]}', candidates: [{ finishReason: "STOP" }] };
  assert.deepEqual(lerResposta(ok, esquema), { dicas: ["Economize"] });

  assert.throws(() => lerResposta({ promptFeedback: { blockReason: "SAFETY" } }, esquema), /não processou/);
  assert.throws(() => lerResposta({ text: "", candidates: [{ finishReason: "SAFETY" }] }, esquema), /não processou/);
  assert.throws(() => lerResposta({ text: '{"dicas":', candidates: [{ finishReason: "MAX_TOKENS" }] }, esquema), /grande demais/);

  // JSON fora do schema pode dar certo numa nova tentativa
  try {
    lerResposta({ text: '{"outra":1}', candidates: [{ finishReason: "STOP" }] }, esquema);
    assert.fail("deveria ter lançado");
  } catch (erro) {
    assert.match(erro.message, /entender a resposta/);
    assert.equal(ehErroTemporario(erro), true);
  }
});

test("documento vira parte do pedido: PDF e imagem como arquivo, CSV e texto como texto", () => {
  const pdf = parteConteudo({ tipo: "FATURA", mimeType: "application/pdf", conteudo: Buffer.from("%PDF") });
  assert.deepEqual(pdf, { inlineData: { mimeType: "application/pdf", data: Buffer.from("%PDF").toString("base64") } });
  const foto = parteConteudo({ tipo: "CUPOM", mimeType: "image/jpeg", conteudo: Buffer.from([1, 2]) });
  assert.equal(foto.inlineData.mimeType, "image/jpeg");
  const csv = parteConteudo({ tipo: "EXTRATO", mimeType: "text/csv", conteudo: Buffer.from("data;valor\n01/12;10") });
  assert.match(csv.text, /^<arquivo>data;valor/);
  assert.deepEqual(parteConteudo({ tipo: "TEXTO", texto: "uber 30" }), { text: "<texto>uber 30</texto>" });
});
