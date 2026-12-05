import { router } from "expo-router";
import { diaMes, reais } from "./formato";

// Mudanças nos lançamentos passam pelo assistente: tocar num lançamento abre o chat já falando dele
export function falarSobre(transacao) {
  const linha = `${transacao.descricao} · ${diaMes(transacao.data)} · ${reais(transacao.valor)}`;
  router.push({ pathname: "/perguntar", params: { sobreId: String(transacao.id), sobre: linha } });
}
