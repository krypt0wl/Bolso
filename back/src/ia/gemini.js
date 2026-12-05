// Toda a IA do Bolso usa o Gemini. Aqui ficam o cliente, o custo e as chamadas que devolvem JSON validado
// por um schema Zod: leitura de documentos, categorização, nomes de produtos da NFC-e, filtros de perguntas
// e dicas do assistente. O chat com ferramentas fica em agente.js.
import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { ErroIa } from "./cliente.js";

// Lê GEMINI_API_KEY do ambiente. Só é criado se a IA não estiver em modo mock.
let cliente;
function clienteGemini() {
  cliente ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return cliente;
}

// US$ por milhão de tokens: entrada, saída (conta também o raciocínio) e leitura do cache.
// Preços a partir de 01/01/2027 (até 31/12/2026 o 3.8 Flash sai pela metade). Atualize se mudarem.
const PRECOS = {
  "gemini-3.8-flash": { entrada: 1.5, saida: 7.5, leituraCache: 0.15 },
  "gemini-3.5-flash-lite": { entrada: 0.3, saida: 2.5, leituraCache: 0.03 },
};

export function calcularCustoGemini(modelo, uso = {}) {
  const preco = PRECOS[modelo] ?? { entrada: 0, saida: 0, leituraCache: 0 };
  const entrada = uso.promptTokenCount ?? 0;
  // O Gemini guarda sozinho no cache o começo repetido do pedido (instruções, produtos já vistos).
  // Esses tokens já estão dentro de promptTokenCount, só que mais baratos.
  const lidos = uso.cachedContentTokenCount ?? 0;
  const saida = (uso.candidatesTokenCount ?? 0) + (uso.thoughtsTokenCount ?? 0);
  return {
    tokensEntrada: entrada,
    tokensSaida: saida,
    custoUsd: ((entrada - lidos) * preco.entrada + lidos * preco.leituraCache + saida * preco.saida) / 1_000_000,
  };
}

// O Gemini não aceita a chave $schema que o Zod coloca no JSON Schema
export function esquemaJson(esquema) {
  const { $schema, ...resto } = z.toJSONSchema(esquema);
  return resto;
}

// O que se repete entre chamadas (instruções, produtos já vistos) vai em "instrucoes",
// antes do conteúdo novo, para aproveitar o cache automático do Gemini.
export function montarPedido({ modelo, instrucoes, partes, esquema, pensamento = "LOW", maxTokens = 8000 }) {
  return {
    model: modelo,
    contents: [{ role: "user", parts: partes }],
    config: {
      ...(instrucoes ? { systemInstruction: instrucoes } : {}),
      responseMimeType: "application/json",
      responseJsonSchema: esquemaJson(esquema),
      maxOutputTokens: maxTokens,
      thinkingConfig: { thinkingLevel: pensamento },
    },
  };
}

// Motivos de parada em que o Gemini se recusou a responder
export const bloqueada = (resposta) =>
  Boolean(resposta.promptFeedback?.blockReason) ||
  ["SAFETY", "RECITATION", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(resposta.candidates?.[0]?.finishReason);

export function lerResposta(resposta, esquema) {
  const motivo = resposta.candidates?.[0]?.finishReason;
  if (bloqueada(resposta)) {
    throw new ErroIa("A IA não processou este conteúdo");
  }
  if (motivo === "MAX_TOKENS") throw new ErroIa("Documento grande demais para ler de uma vez");
  try {
    return esquema.parse(JSON.parse(resposta.text));
  } catch {
    throw new ErroIa("Não foi possível entender a resposta da IA", { podeTentarDeNovo: true });
  }
}

// Faz uma chamada ao Gemini e registra o custo na tabela UsoIa. Usado aqui e pelo assistente do chat (agente.js).
export async function chamarGemini(usuarioId, tarefa, pedido) {
  let resposta;
  try {
    resposta = await clienteGemini().models.generateContent(pedido);
  } catch (erro) {
    // Sem crédito (402) ou chave recusada (401/403): o usuário vê uma frase, e o detalhe fica no log do servidor
    if (erro instanceof ApiError && [401, 402, 403].includes(erro.status)) {
      console.error(`Gemini recusou (${erro.status}): ${erro.message}`);
      throw new ErroIa("A IA está indisponível agora. Tente de novo mais tarde");
    }
    throw erro;
  }
  await prisma.usoIa.create({
    data: { usuarioId, tarefa, modelo: pedido.model, ...calcularCustoGemini(pedido.model, resposta.usageMetadata) },
  });
  return resposta;
}

// Pede um JSON no formato do schema e devolve os dados já validados
export async function gerarJson(usuarioId, tarefa, opcoes) {
  const resposta = await chamarGemini(usuarioId, tarefa, montarPedido(opcoes));
  return lerResposta(resposta, opcoes.esquema);
}
