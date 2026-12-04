import "dotenv/config";

function obrigatoria(nome) {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ${nome} não definida (veja .env.example)`);
  return valor;
}

export const config = {
  porta: Number(process.env.PORT ?? 3000),
  jwtSecret: obrigatoria("JWT_SECRET"),
  // ID do cliente OAuth "Web" do Google Cloud: o app pede o token com ele e a API confere. Sem ele, o login com Google fica desligado.
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  ia: {
    mock: process.env.IA_MOCK === "true",
    // Gemini: leitura de cupons, faturas, extratos e comprovantes
    modeloDocumentos: process.env.IA_MODELO_DOCUMENTOS ?? "gemini-3.8-flash",
    // Gemini: gastos por texto, categorização, itens da NFC-e, filtros das perguntas e dicas
    modeloRapido: process.env.IA_MODELO_RAPIDO ?? "gemini-3.5-flash-lite",
    // Assistente do chat, que consulta e age nos dados com ferramentas (roda com esforço baixo)
    modeloAssistente: process.env.IA_MODELO_ASSISTENTE ?? "claude-sonnet-5-5",
  },
  processador: {
    intervaloMs: Number(process.env.PROCESSADOR_INTERVALO_MS ?? 5000),
    maxTentativas: 3,
  },
  uploadMaxBytes: 10 * 1024 * 1024,
};
