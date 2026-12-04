import { z } from "zod";
import { config } from "../config.js";
import { gerarJson } from "./gemini.js";

const INSTRUCOES = `Você organiza compras do Bolso, um app brasileiro de controle de gastos.
Recebe a loja e os itens de um cupom fiscal eletrônico (NFC-e), já lidos do site da SEFAZ.

Regras:
- Para cada item, dê um nome limpo e padronizado, com marca e tamanho quando houver.
  Ex: "CAFE PILAO TRAD 500G" -> "Café Pilão 500g"; "BANANA PRATA KG" -> "Banana prata (kg)".
- Se o item for um dos produtos que o usuário já comprou, use exatamente o mesmo nome.
- Escolha a categoria da compra inteira.`;

const esquema = (nomesCategorias) =>
  z.object({
    categoria: z.string().describe(`Exatamente uma destas: ${nomesCategorias.join(", ")}`),
    itens: z
      .array(z.object({ indice: z.number().int(), nome_canonico: z.string() }))
      .describe("Um por item, com o mesmo índice da lista recebida"),
  });

// Devolve { categoria, nomes: Map(indice -> nome) }, ou null no modo mock (quem chama usa nomes do próprio cupom).
// Só os itens nunca vistos vêm para cá, então uma compra repetida quase não gasta nada.
export async function organizarCompra(usuarioId, { loja, itens }, nomesCategorias, produtosConhecidos = []) {
  if (config.ia.mock) return null;

  const lista = itens.map((descricao, i) => `${i}. ${descricao}`).join("\n");
  const { categoria, itens: nomeados } = await gerarJson(usuarioId, "nfce", {
    modelo: config.ia.modeloRapido,
    // Instruções e produtos já vistos vêm antes e caem no cache: ajuda quando vários cupons são lidos em seguida
    instrucoes: produtosConhecidos.length
      ? `${INSTRUCOES}\n\nProdutos que o usuário já comprou:\n${produtosConhecidos.join("\n")}`
      : INSTRUCOES,
    partes: [{ text: `Loja: ${loja}\n\nItens:\n${lista || "(nenhum item novo)"}` }],
    esquema: esquema(nomesCategorias),
    pensamento: "MINIMAL",
  });
  return {
    categoria,
    nomes: new Map(nomeados.filter((i) => i.nome_canonico?.trim()).map((i) => [i.indice, i.nome_canonico.trim()])),
  };
}
