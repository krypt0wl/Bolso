// Erros da IA (Gemini) que a fila de documentos e as rotas entendem
import { ApiError } from "@google/genai";

export class ErroIa extends Error {
  constructor(mensagem, { podeTentarDeNovo = false } = {}) {
    super(mensagem);
    this.podeTentarDeNovo = podeTentarDeNovo;
  }
}

// Erros temporários (limite de requisições, instabilidade, rede) valem nova tentativa
export function ehErroTemporario(erro) {
  if (erro instanceof ErroIa) return erro.podeTentarDeNovo;
  if (erro instanceof ApiError) return erro.status === 429 || erro.status >= 500;
  // Falha de rede (o fetch do Node lança TypeError "fetch failed")
  return erro instanceof TypeError && erro.message === "fetch failed";
}
