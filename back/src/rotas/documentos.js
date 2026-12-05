import { createHash } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { config } from "../config.js";
import { ErroHttp, assincrono, validar } from "../lib/erros.js";
import { decodificarPagina, enderecoDaSefaz, lerQrCode } from "../lib/nfce.js";
import { prisma } from "../lib/prisma.js";
import { lerArquivo, recusarRepetido, tipoPadrao } from "../servicos/documentos.js";
import { acordarProcessador } from "../servicos/processador.js";
import { garantirDono } from "./cadastros.js";

export const rotasDocumentos = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.uploadMaxBytes } });

const envio = z.object({
  tipo: z.enum(["CUPOM", "FATURA", "EXTRATO", "COMPROVANTE", "CONTA_CONSUMO"]).optional(),
  contaId: z.coerce.number().int().positive().optional(),
  texto: z.string().trim().min(1).max(500).optional(),
  // Formato usado pelo app: o arquivo vai em base64 dentro do JSON
  arquivo: z
    .object({ base64: z.string().min(1), nome: z.string().optional(), mimeType: z.string().optional() })
    .optional(),
});

const camposDocumento = {
  id: true, tipo: true, status: true, mimeType: true, texto: true, observacao: true,
  erro: true, contaId: true, criadoEm: true, processadoEm: true,
};

// Envia um arquivo (multipart no campo "arquivo", ou JSON { arquivo: { base64, nome, mimeType } })
// ou um texto ({ "texto": "gastei 35 no uber" })
rotasDocumentos.post(
  "/",
  upload.single("arquivo"),
  assincrono(async (req, res) => {
    const dados = validar(envio, req.body ?? {});
    await garantirDono("conta", dados.contaId, req.usuarioId);

    let documento;
    const arquivo = req.file
      ? lerArquivo(req.file.buffer, req.file.mimetype, req.file.originalname)
      : dados.arquivo && lerArquivo(Buffer.from(dados.arquivo.base64, "base64"), dados.arquivo.mimeType, dados.arquivo.nome);

    if (arquivo) {
      await recusarRepetido(req.usuarioId, arquivo.hashConteudo);
      documento = { ...arquivo, tipo: dados.tipo ?? tipoPadrao(arquivo.mimeType) };
    } else if (dados.texto) {
      documento = { tipo: "TEXTO", texto: dados.texto };
    } else {
      throw new ErroHttp(400, 'Envie um arquivo no campo "arquivo" ou um "texto"');
    }

    const criado = await prisma.documento.create({
      data: { ...documento, usuarioId: req.usuarioId, contaId: dados.contaId },
      select: camposDocumento,
    });
    acordarProcessador();
    res.status(202).json(criado);
  }),
);

const envioNfce = z.object({
  qrcode: z.string().trim().min(1, "leia o QR Code do cupom"),
  contaId: z.coerce.number().int().positive().optional(),
  // O app abre a página da SEFAZ pelo celular (que está no Brasil; alguns sites recusam servidores de fora)
  // e manda os bytes para cá. Sem a página, o servidor tenta abrir sozinho.
  pagina: z.object({ base64: z.string().min(1), tipo: z.string().optional() }).optional(),
});

const LIMITE_PAGINA = 5 * 1024 * 1024;

async function baixarPagina(url) {
  if (!enderecoDaSefaz(url)) throw new ErroHttp(400, "Esse QR Code não aponta para um site da SEFAZ");
  try {
    // Redirecionamentos seguidos à mão, para conferir que cada endereço continua sendo do governo
    let endereco = url;
    let resposta;
    for (let saltos = 0; ; saltos++) {
      resposta = await fetch(endereco, {
        redirect: "manual",
        signal: AbortSignal.timeout(20_000),
        headers: { "user-agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Mobile Safari/537.36" },
      });
      const destino = resposta.headers.get("location");
      if (resposta.status < 300 || resposta.status >= 400 || !destino) break;
      endereco = new URL(destino, endereco).toString();
      if (saltos >= 3 || !enderecoDaSefaz(endereco)) throw new Error(`redirecionamento para ${endereco}`);
    }
    if (!resposta.ok) throw new Error(`status ${resposta.status}`);
    const bytes = Buffer.from(await resposta.arrayBuffer());
    if (bytes.length > LIMITE_PAGINA) throw new Error("página grande demais");
    return decodificarPagina(bytes, resposta.headers.get("content-type") ?? "");
  } catch (erro) {
    console.error(`SEFAZ ${new URL(url).hostname}: ${erro.message}`);
    throw new ErroHttp(502, "Não consegui abrir a nota no site da SEFAZ agora. Tente de novo em alguns minutos ou tire uma foto do cupom.");
  }
}

// Cupom fiscal pelo QR Code (NFC-e): os itens vêm da SEFAZ, sem a IA ler foto
rotasDocumentos.post(
  "/nfce",
  assincrono(async (req, res) => {
    const dados = validar(envioNfce, req.body ?? {});
    await garantirDono("conta", dados.contaId, req.usuarioId);
    const qr = lerQrCode(dados.qrcode);
    if (!qr) throw new ErroHttp(400, "Esse QR Code não é de um cupom fiscal eletrônico (NFC-e)");

    // A mesma nota lida duas vezes é recusada, mesmo que a página venha um pouco diferente
    const hashConteudo = createHash("sha256").update(`nfce:${qr.chave}`).digest("hex");
    await recusarRepetido(req.usuarioId, hashConteudo, "esse cupom");

    let html;
    if (dados.pagina) {
      const bytes = Buffer.from(dados.pagina.base64, "base64");
      if (bytes.length > LIMITE_PAGINA) throw new ErroHttp(413, "Página da nota grande demais");
      html = decodificarPagina(bytes, dados.pagina.tipo ?? "");
    } else {
      html = await baixarPagina(qr.url);
    }

    const criado = await prisma.documento.create({
      data: {
        usuarioId: req.usuarioId,
        contaId: dados.contaId,
        tipo: "CUPOM",
        mimeType: "text/html",
        conteudo: Buffer.from(html, "utf8"),
        hashConteudo,
      },
      select: camposDocumento,
    });
    acordarProcessador();
    res.status(202).json(criado);
  }),
);

// Histórico de envios, com quantos lançamentos cada um gerou
rotasDocumentos.get(
  "/",
  assincrono(async (req, res) => {
    res.json(
      await prisma.documento.findMany({
        where: { usuarioId: req.usuarioId },
        select: { ...camposDocumento, _count: { select: { transacoes: true } } },
        orderBy: { criadoEm: "desc" },
        take: 30,
      }),
    );
  }),
);

// Apaga um envio. Com ?transacoes=true apaga também os lançamentos que ele gerou
// (útil quando a IA leu um documento errado). Cópias conciliadas com eles voltam a contar.
rotasDocumentos.delete(
  "/:id",
  assincrono(async (req, res) => {
    const documento = await prisma.documento.findFirst({
      where: { id: Number(req.params.id) || 0, usuarioId: req.usuarioId },
    });
    if (!documento) throw new ErroHttp(404, "Documento não encontrado");
    if (documento.status === "PROCESSANDO") throw new ErroHttp(409, "Esse documento está sendo lido agora. Tente daqui a pouco.");

    await prisma.$transaction(async (tx) => {
      if (req.query.transacoes === "true") await tx.transacao.deleteMany({ where: { documentoId: documento.id } });
      await tx.documento.delete({ where: { id: documento.id } });
    });
    res.status(204).end();
  }),
);

// O app consulta esta rota até o status virar PRONTO ou ERRO
rotasDocumentos.get(
  "/:id",
  assincrono(async (req, res) => {
    const documento = await prisma.documento.findFirst({
      where: { id: Number(req.params.id) || 0, usuarioId: req.usuarioId },
      select: {
        ...camposDocumento,
        transacoes: {
          include: { categoria: true, itens: true, recorrencia: { select: { id: true, ativa: true, dia: true } } },
          orderBy: { data: "desc" },
        },
      },
    });
    if (!documento) throw new ErroHttp(404, "Documento não encontrado");
    res.json(documento);
  }),
);
