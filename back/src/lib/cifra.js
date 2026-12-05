// Cifra textos sensíveis guardados no banco (os acessos às contas Google) com AES-256-GCM.
// Formato: iv.tag.dados, cada parte em base64. Se alguém mexer no texto cifrado, decifrar falha.
import crypto from "node:crypto";
import { config } from "../config.js";

function chave() {
  const bytes = Buffer.from(config.chaveIntegracoes ?? "", "base64");
  if (bytes.length !== 32) throw new Error("INTEGRACOES_CHAVE precisa ter 32 bytes em base64");
  return bytes;
}

export function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const cifrador = crypto.createCipheriv("aes-256-gcm", chave(), iv);
  const dados = Buffer.concat([cifrador.update(texto, "utf8"), cifrador.final()]);
  return [iv, cifrador.getAuthTag(), dados].map((b) => b.toString("base64")).join(".");
}

export function decifrar(guardado) {
  const [iv, tag, dados] = guardado.split(".").map((parte) => Buffer.from(parte, "base64"));
  const decifrador = crypto.createDecipheriv("aes-256-gcm", chave(), iv);
  decifrador.setAuthTag(tag);
  return Buffer.concat([decifrador.update(dados), decifrador.final()]).toString("utf8");
}
