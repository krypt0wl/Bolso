// Regras dos arquivos enviados: formatos aceitos, tipo padrão e o bloqueio de arquivo repetido.
// Usado pelo envio direto (/documentos) e pelos anexos do chat do assistente.
import { createHash } from "node:crypto";
import { config } from "../config.js";
import { ErroHttp } from "../lib/erros.js";
import { IMAGENS, TEXTOS, detectarFormato } from "../lib/formatos.js";
import { prisma } from "../lib/prisma.js";

export function tipoPadrao(mimeType) {
  if (IMAGENS.has(mimeType)) return "CUPOM";
  if (mimeType === "application/pdf") return "FATURA";
  return "EXTRATO";
}

// Confere tamanho e formato pelo conteúdo e devolve { conteudo, mimeType, hashConteudo }
export function lerArquivo(conteudo, mimeType, nome) {
  if (!conteudo.length) throw new ErroHttp(400, "O arquivo chegou vazio");
  if (conteudo.length > config.uploadMaxBytes) throw new ErroHttp(413, "Arquivo maior que 10 MB");
  const formato = detectarFormato(conteudo, mimeType, nome);
  if (!IMAGENS.has(formato) && !TEXTOS.has(formato) && formato !== "application/pdf") {
    throw new ErroHttp(415, "Formato não suportado. Envie foto (JPG/PNG), PDF, CSV ou OFX.");
  }
  return { conteudo, mimeType: formato, hashConteudo: createHash("sha256").update(conteudo).digest("hex") };
}

// O mesmo arquivo de novo é recusado antes de ir para a IA, sem gastar créditos.
// Envio que deu erro não conta (dá para tentar de novo), e desfazer a importação libera o arquivo.
export async function recusarRepetido(usuarioId, hashConteudo, oQue = "esse arquivo") {
  const anterior = await prisma.documento.findFirst({
    where: { usuarioId, hashConteudo, status: { not: "ERRO" } },
    orderBy: { criadoEm: "desc" },
  });
  if (!anterior) return;
  const quando = anterior.criadoEm.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  throw new ErroHttp(
    409,
    `Você já enviou ${oQue} em ${quando.replace(", ", " às ")}. Ele não foi lido de novo, para não gastar créditos da IA.`,
  );
}
