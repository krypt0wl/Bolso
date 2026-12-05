import { Router } from "express";
import { z } from "zod";
import { assincrono, validar } from "../lib/erros.js";
import { parametroMes } from "../lib/meses.js";
import { calendarioDoMes } from "../servicos/calendario.js";

export const rotasCalendario = Router();

const filtro = z.object({ mes: parametroMes });

rotasCalendario.get(
  "/",
  assincrono(async (req, res) => {
    const { mes } = validar(filtro, req.query);
    res.json(await calendarioDoMes(req.usuarioId, mes));
  }),
);
