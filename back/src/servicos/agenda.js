// Google Agenda: lembretes avulsos e os gastos fixos como eventos que se repetem todo mês.
// Os eventos do Bolso levam uma marca (extendedProperties) para serem achados de novo sem duplicar.
import { prisma } from "../lib/prisma.js";
import { reais } from "./analise.js";
import { chamarGoogle, clienteGoogle } from "./integracoes.js";

const FUSO = "America/Sao_Paulo";
const EVENTOS = "/calendar/v3/calendars/primary/events";
// Evento de dia inteiro: aviso às 9h do dia anterior (15 horas antes da meia-noite do dia)
const AVISO_DIA_ANTERIOR = 15 * 60;

const diaSeguinte = (data) => new Date(Date.parse(`${data}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

// { titulo, data: AAAA-MM-DD, hora: HH:MM ou null (dia inteiro), minutosAntes ou null, observacao ou null }
export function montarLembrete({ titulo, data, hora, minutosAntes, observacao }) {
  const inicio = hora ? `${data}T${hora}:00` : null;
  const fim = hora ? new Date(Date.parse(`${inicio}Z`) + 30 * 60_000).toISOString().slice(0, 19) : null;
  return {
    summary: titulo,
    description: [observacao, "Criado pelo Bolso"].filter(Boolean).join("\n\n"),
    start: hora ? { dateTime: inicio, timeZone: FUSO } : { date: data },
    end: hora ? { dateTime: fim, timeZone: FUSO } : { date: diaSeguinte(data) },
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: minutosAntes ?? (hora ? 60 : AVISO_DIA_ANTERIOR) }] },
    extendedProperties: { private: { bolso: "lembrete" } },
  };
}

// Gasto fixo como evento mensal no dia do vencimento. Dia 29 a 31 vira "último dia do mês",
// para não pular fevereiro e os meses de 30 dias.
export function montarEventoFixo(fixo) {
  const data = fixo.proximaData.toISOString().slice(0, 10);
  return {
    summary: `💸 ${fixo.descricao} · ${reais(Number(fixo.valor))}`,
    description: "Gasto fixo do Bolso. Para mudar, edite no app (Perfil > Gastos fixos) e peça ao assistente para atualizar a agenda.",
    start: { date: data },
    end: { date: diaSeguinte(data) },
    recurrence: [`RRULE:FREQ=MONTHLY;BYMONTHDAY=${fixo.dia <= 28 ? fixo.dia : -1}`],
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: AVISO_DIA_ANTERIOR }] },
    transparency: "transparent",
    extendedProperties: { private: { bolso: "fixo", bolsoFixo: String(fixo.id) } },
  };
}

export async function criarLembrete(usuarioId, dados) {
  const cliente = await clienteGoogle(usuarioId, "agenda");
  const evento = await chamarGoogle(usuarioId, cliente, { url: EVENTOS, method: "POST", data: montarLembrete(dados) });
  return { id: evento.id, link: evento.htmlLink };
}

// Deixa a agenda igual aos gastos fixos ativos: cria os novos, atualiza os que mudaram e tira os pausados ou apagados
export async function sincronizarFixos(usuarioId) {
  const cliente = await clienteGoogle(usuarioId, "agenda");
  const [fixos, existentes] = await Promise.all([
    prisma.recorrencia.findMany({ where: { usuarioId, ativa: true }, orderBy: { dia: "asc" } }),
    chamarGoogle(usuarioId, cliente, { url: EVENTOS, params: { privateExtendedProperty: "bolso=fixo", maxResults: 250 } }),
  ]);
  const porFixo = new Map((existentes.items ?? []).map((e) => [e.extendedProperties?.private?.bolsoFixo, e]));
  const resultado = { criados: [], atualizados: [], removidos: 0 };

  for (const fixo of fixos) {
    const evento = montarEventoFixo(fixo);
    const atual = porFixo.get(String(fixo.id));
    porFixo.delete(String(fixo.id));
    if (atual) {
      await chamarGoogle(usuarioId, cliente, { url: `${EVENTOS}/${atual.id}`, method: "PATCH", data: evento });
      resultado.atualizados.push(fixo.descricao);
    } else {
      await chamarGoogle(usuarioId, cliente, { url: EVENTOS, method: "POST", data: evento });
      resultado.criados.push(fixo.descricao);
    }
  }
  // Sobraram eventos de fixos pausados ou apagados no Bolso
  for (const evento of porFixo.values()) {
    await chamarGoogle(usuarioId, cliente, { url: `${EVENTOS}/${evento.id}`, method: "DELETE" });
    resultado.removidos += 1;
  }
  return resultado;
}
