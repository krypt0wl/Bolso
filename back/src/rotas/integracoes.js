import { Router } from "express";
import { z } from "zod";
import { assincrono, validar } from "../lib/erros.js";
import { conectarGoogle, desconectarGoogle, statusIntegracoes } from "../servicos/integracoes.js";

export const rotasIntegracoes = Router();

const conexao = z.object({ codigo: z.string().min(1, "código do Google ausente").max(2000) });

rotasIntegracoes.get(
  "/",
  assincrono(async (req, res) => res.json(await statusIntegracoes(req.usuarioId))),
);

// O app manda o código de uso único que o Google deu ao pedir as permissões
rotasIntegracoes.post(
  "/google",
  assincrono(async (req, res) => {
    const { codigo } = validar(conexao, req.body);
    res.json(await conectarGoogle(req.usuarioId, codigo));
  }),
);

rotasIntegracoes.delete(
  "/google",
  assincrono(async (req, res) => {
    await desconectarGoogle(req.usuarioId);
    res.status(204).end();
  }),
);
