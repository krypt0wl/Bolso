import { OAuth2Client } from "google-auth-library";
import { config } from "../config.js";
import { ErroHttp } from "../lib/erros.js";
import { prisma } from "../lib/prisma.js";
import { criarCategoriasPadrao } from "./categorias.js";

// Confere a assinatura do token com as chaves públicas do Google (exportado para os testes trocarem)
export const clienteGoogle = new OAuth2Client();

// Recebe o idToken que o app pegou do Google e devolve o usuário do Bolso, criando a conta no primeiro acesso
export async function entrarComGoogle(idToken) {
  if (!config.googleClientId) throw new ErroHttp(503, "O login com Google não está configurado no servidor");

  let perfil;
  try {
    // audience: o token precisa ter sido emitido para o Bolso, não para outro app
    perfil = (await clienteGoogle.verifyIdToken({ idToken, audience: config.googleClientId })).getPayload();
  } catch {
    throw new ErroHttp(401, "Não foi possível confirmar o login com o Google. Tente de novo");
  }
  if (!perfil?.sub || !perfil.email || !perfil.email_verified) {
    throw new ErroHttp(401, "Sua conta Google não tem um e-mail confirmado");
  }

  const jaEntrou = await prisma.usuario.findUnique({ where: { googleId: perfil.sub } });
  if (jaEntrou) return jaEntrou;

  // O cadastro com senha não confirma o e-mail. Ligar essa conta ao Google deixaria quem criou a senha
  // (talvez outra pessoa) com acesso aos dados de quem entrou pelo Google. Por isso, não junta as duas.
  const email = perfil.email.toLowerCase();
  if (await prisma.usuario.findUnique({ where: { email } })) {
    throw new ErroHttp(409, "Este e-mail já tem conta com senha. Entre com e-mail e senha");
  }

  return prisma.$transaction(async (tx) => {
    const criado = await tx.usuario.create({
      data: { nome: perfil.name?.trim() || email.split("@")[0], email, googleId: perfil.sub },
    });
    await criarCategoriasPadrao(criado.id, tx);
    return criado;
  });
}
