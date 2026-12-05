// Calendário do app: o que vence em cada dia do mês e, para quem conectou, os eventos da Google Agenda.
// Os gastos de cada dia o app já tem pela lista de lançamentos do mês.
import { prisma } from "../lib/prisma.js";
import { eventosDoMes } from "./agenda.js";
import { statusIntegracoes } from "./integracoes.js";

// Dia do vencimento dentro do mês: dia 31 em fevereiro cai no último dia
export function diaNoMes(mes, dia) {
  const [ano, numero] = mes.split("-").map(Number);
  const ultimo = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  return `${mes}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

export async function calendarioDoMes(usuarioId, mes) {
  const [fixos, integracoes] = await Promise.all([
    prisma.recorrencia.findMany({ where: { usuarioId, ativa: true }, orderBy: { dia: "asc" } }),
    statusIntegracoes(usuarioId),
  ]);
  // Gasto fixo aparece a partir do mês em que foi criado
  const vencimentos = fixos
    .filter((f) => f.criadoEm.toISOString().slice(0, 7) <= mes)
    .map((f) => ({ data: diaNoMes(mes, f.dia), descricao: f.descricao, valor: Number(f.valor) }));

  const agendaConectada = Boolean(integracoes.google?.recursos.agenda);
  let eventos = [];
  let avisoAgenda = null;
  if (agendaConectada) {
    try {
      eventos = await eventosDoMes(usuarioId, mes);
    } catch (erro) {
      // Sem a agenda o resto do calendário continua valendo
      avisoAgenda = erro.message;
    }
  }
  return { mes, vencimentos, eventos, agendaConectada, avisoAgenda };
}
