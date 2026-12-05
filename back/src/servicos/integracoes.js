// Integrações com os serviços Google do usuário (Agenda e os próximos). O app pede a permissão com o login do
// Google e manda um código de uso único; aqui ele vira um acesso permanente (refresh token), guardado cifrado.
// As ferramentas do assistente chamam as APIs do Google com clienteGoogle(usuarioId, recurso).
import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";
import { cifrar, decifrar } from "../lib/cifra.js";
import { ErroHttp } from "../lib/erros.js";
import { prisma } from "../lib/prisma.js";
import { clienteGoogle as verificadorDeLogin } from "./google.js";

// O que o app pede para cada recurso. Os próximos (Gmail, Planilhas...) entram aqui.
export const ESCOPOS = {
  agenda: "https://www.googleapis.com/auth/calendar.events",
};

// Endereços do Google; os testes trocam por um servidor falso
const urlToken = () => process.env.GOOGLE_OAUTH_TOKEN_URL ?? "https://oauth2.googleapis.com/token";
const urlApis = () => process.env.GOOGLE_APIS_URL ?? "https://www.googleapis.com";

function exigirConfiguracao() {
  if (!config.googleClientId || !config.googleClientSecret || !config.chaveIntegracoes) {
    throw new ErroHttp(503, "As integrações com o Google não estão configuradas no servidor");
  }
}

const recursosDe = (escopos = []) => Object.fromEntries(Object.entries(ESCOPOS).map(([recurso, escopo]) => [recurso, escopos.includes(escopo)]));

export async function statusIntegracoes(usuarioId) {
  const integracao = await prisma.integracaoGoogle.findUnique({ where: { usuarioId } });
  return {
    disponivel: Boolean(config.googleClientId && config.googleClientSecret && config.chaveIntegracoes),
    google: integracao ? { email: integracao.email, recursos: recursosDe(integracao.escopos) } : null,
  };
}

// Troca o código do app (serverAuthCode) pelo acesso permanente e guarda
export async function conectarGoogle(usuarioId, codigo) {
  exigirConfiguracao();
  const resposta = await fetch(urlToken(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    // redirect_uri vazio: é assim que o Google espera códigos gerados por apps Android
    body: new URLSearchParams({
      code: codigo,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: "",
      grant_type: "authorization_code",
    }),
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new ErroHttp(400, "O Google recusou a conexão. Tente conectar de novo");

  let email;
  try {
    const perfil = (await verificadorDeLogin.verifyIdToken({ idToken: dados.id_token, audience: config.googleClientId })).getPayload();
    email = perfil.email;
  } catch {
    throw new ErroHttp(400, "Não foi possível confirmar a conta Google. Tente conectar de novo");
  }

  const escopos = String(dados.scope ?? "").split(" ").filter(Boolean);
  const anterior = await prisma.integracaoGoogle.findUnique({ where: { usuarioId } });
  // O Google só manda o refresh token na primeira autorização (ou quando o app pede de novo o consentimento)
  const refreshToken = dados.refresh_token ? cifrar(dados.refresh_token) : anterior?.email === email ? anterior.refreshToken : null;
  if (!refreshToken) {
    throw new ErroHttp(400, "O Google não liberou o acesso permanente. Remova o Bolso em myaccount.google.com/permissions e conecte de novo");
  }

  // Mantém o que já estava autorizado (outro recurso conectado antes na mesma conta)
  const todos = anterior?.email === email ? [...new Set([...anterior.escopos, ...escopos])] : escopos;
  await prisma.integracaoGoogle.upsert({
    where: { usuarioId },
    create: { usuarioId, email, refreshToken, escopos: todos },
    update: { email, refreshToken, escopos: todos },
  });
  return statusIntegracoes(usuarioId);
}

// Avisa o Google para cancelar o acesso e apaga do banco. Falha no Google não impede apagar aqui.
export async function desconectarGoogle(usuarioId) {
  const integracao = await prisma.integracaoGoogle.findUnique({ where: { usuarioId } });
  if (!integracao) return;
  try {
    await new OAuth2Client().revokeToken(decifrar(integracao.refreshToken));
  } catch {}
  await prisma.integracaoGoogle.delete({ where: { usuarioId } });
}

// Cliente autenticado para as APIs do Google, ou erro que a IA repassa ao usuário
export async function clienteGoogle(usuarioId, recurso) {
  exigirConfiguracao();
  const integracao = await prisma.integracaoGoogle.findUnique({ where: { usuarioId } });
  if (!integracao?.escopos.includes(ESCOPOS[recurso])) {
    throw new ErroHttp(409, `O usuário ainda não conectou o Google (${recurso}). Ele conecta em Perfil > Integrações Google`);
  }
  const cliente = new OAuth2Client({
    clientId: config.googleClientId,
    clientSecret: config.googleClientSecret,
    endpoints: { oauth2TokenUrl: urlToken() },
  });
  cliente.setCredentials({ refresh_token: decifrar(integracao.refreshToken) });
  return cliente;
}

// Chama uma API do Google. Acesso revogado pelo usuário (invalid_grant) apaga a integração; todo erro vira
// 4xx, que a IA lê e explica ao usuário (rodarFerramenta).
export async function chamarGoogle(usuarioId, cliente, pedido) {
  try {
    return (await cliente.request({ ...pedido, url: `${urlApis()}${pedido.url}` })).data;
  } catch (erro) {
    if (erro?.response?.data?.error === "invalid_grant" || erro?.message?.includes("invalid_grant")) {
      await prisma.integracaoGoogle.deleteMany({ where: { usuarioId } });
      throw new ErroHttp(409, "O acesso ao Google foi cancelado. O usuário precisa conectar de novo em Perfil > Integrações Google");
    }
    const status = erro?.response?.status;
    throw new ErroHttp(status === 404 ? 404 : 400, `O Google respondeu com erro${status ? ` (${status})` : ""}. Tente de novo`);
  }
}
