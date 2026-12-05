import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Aviso, Cartao, SeletorMes } from "../../componentes/ui";
import { api } from "../../lib/api";
import { falarSobre } from "../../lib/assistente";
import { iconeCategoria } from "../../lib/categorias";
import { mesAtual, reais } from "../../lib/formato";
import { cores, espaco, fonte, peso, raios } from "../../lib/tema";

const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];
const hojeISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// R$ 1.234 -> "1,2 mil"; R$ 85,40 -> "85": cabe dentro da célula do dia
function valorCurto(valor) {
  if (valor >= 1000) return `${(valor / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return Math.round(valor).toLocaleString("pt-BR");
}

// Semanas do mês, de domingo a sábado, com null nos dias de fora
function semanasDoMes(mes) {
  const [ano, numero] = mes.split("-").map(Number);
  const inicio = new Date(Date.UTC(ano, numero - 1, 1)).getUTCDay();
  const total = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  const dias = [...Array(inicio).fill(null), ...Array.from({ length: total }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`)];
  while (dias.length % 7) dias.push(null);
  return Array.from({ length: dias.length / 7 }, (_, i) => dias.slice(i * 7, i * 7 + 7));
}

// O que cada dia tem: total gasto, lançamentos, vencimentos e eventos
function porDia(transacoes, calendario) {
  const dias = {};
  const dia = (data) => (dias[data] ??= { gasto: 0, lancamentos: [], vencimentos: [], eventos: [] });
  for (const t of transacoes) {
    const d = dia(t.data.slice(0, 10));
    d.lancamentos.push(t);
    if (t.tipo === "DESPESA" && !t.conciliadaComId) d.gasto += Number(t.valor);
  }
  for (const v of calendario?.vencimentos ?? []) dia(v.data).vencimentos.push(v);
  for (const e of calendario?.eventos ?? []) dia(e.data).eventos.push(e);
  return dias;
}

function Dia({ data, info, selecionado, hoje, aoTocar }) {
  if (!data) return <View style={estilos.celula} />;
  return (
    <Pressable
      onPress={aoTocar}
      style={[estilos.celula, selecionado && estilos.celulaSelecionada]}
      accessibilityRole="button"
      accessibilityLabel={`Dia ${Number(data.slice(8))}`}
      accessibilityState={{ selected: selecionado }}
    >
      <Text style={[estilos.numero, hoje && estilos.numeroHoje, selecionado && estilos.numeroSelecionado]}>{Number(data.slice(8))}</Text>
      {info?.gasto > 0 && <Text style={[estilos.gastoDia, selecionado && estilos.numeroSelecionado]} numberOfLines={1}>{valorCurto(info.gasto)}</Text>}
      <View style={estilos.pontos}>
        {info?.vencimentos.length > 0 && <View style={[estilos.ponto, { backgroundColor: cores.alerta }]} />}
        {info?.eventos.length > 0 && <View style={[estilos.ponto, { backgroundColor: selecionado ? cores.sobreMarca : cores.marca }]} />}
      </View>
    </Pressable>
  );
}

function Linha({ icone, cor = cores.textoSecundario, titulo, detalhe, valor, aoTocar }) {
  const conteudo = (
    <>
      <Ionicons name={icone} size={18} color={cor} />
      <View style={{ flex: 1 }}>
        <Text style={estilos.linhaTitulo} numberOfLines={1}>{titulo}</Text>
        {!!detalhe && <Text style={estilos.linhaDetalhe} numberOfLines={1}>{detalhe}</Text>}
      </View>
      {valor != null && <Text style={estilos.linhaValor}>{valor}</Text>}
    </>
  );
  if (!aoTocar) return <View style={estilos.linha}>{conteudo}</View>;
  return (
    <Pressable onPress={aoTocar} style={({ pressed }) => [estilos.linha, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      {conteudo}
    </Pressable>
  );
}

// Calendário do mês: gastos de cada dia, gastos fixos que vencem e eventos da Google Agenda
export default function Calendario() {
  const [mes, setMes] = useState(mesAtual());
  const [diaEscolhido, setDiaEscolhido] = useState(hojeISO());
  const [transacoes, setTransacoes] = useState([]);
  const [calendario, setCalendario] = useState(null);
  const [erro, setErro] = useState(null);
  const [atualizando, setAtualizando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setErro(null);
      const [lista, dados] = await Promise.all([api.transacoes(mes), api.calendario(mes)]);
      setTransacoes(lista);
      setCalendario(dados);
    } catch (e) {
      setErro(e.message);
    }
  }, [mes]);
  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  const dias = useMemo(() => porDia(transacoes, calendario), [transacoes, calendario]);
  const semanas = useMemo(() => semanasDoMes(mes), [mes]);
  const hoje = hojeISO();
  const escolhido = diaEscolhido.startsWith(mes) ? diaEscolhido : null;
  const info = escolhido ? dias[escolhido] : null;
  const vazio = !info || (!info.lancamentos.length && !info.vencimentos.length && !info.eventos.length);

  function mudarMes(novo) {
    setMes(novo);
    setDiaEscolhido(hoje.startsWith(novo) ? hoje : `${novo}-01`);
  }

  return (
    <ScrollView
      contentContainerStyle={estilos.conteudo}
      refreshControl={
        <RefreshControl
          refreshing={atualizando}
          tintColor={cores.marca}
          onRefresh={async () => {
            setAtualizando(true);
            await carregar();
            setAtualizando(false);
          }}
        />
      }
    >
      <SeletorMes mes={mes} aoMudar={mudarMes} />
      <Aviso mensagem={erro ?? calendario?.avisoAgenda} />

      <Cartao style={{ gap: espaco.xs }}>
        <View style={estilos.semana}>
          {SEMANA.map((d, i) => (
            <Text key={i} style={estilos.diaSemana}>{d}</Text>
          ))}
        </View>
        {semanas.map((semana, i) => (
          <View key={i} style={estilos.semana}>
            {semana.map((data, j) => (
              <Dia
                key={data ?? `vazio-${j}`}
                data={data}
                info={data && dias[data]}
                hoje={data === hoje}
                selecionado={data === escolhido}
                aoTocar={() => setDiaEscolhido(data)}
              />
            ))}
          </View>
        ))}
        <View style={estilos.legenda}>
          <View style={[estilos.ponto, { backgroundColor: cores.alerta }]} />
          <Text style={estilos.legendaTexto}>Vencimento</Text>
          <View style={[estilos.ponto, { backgroundColor: cores.marca, marginLeft: espaco.m }]} />
          <Text style={estilos.legendaTexto}>{calendario?.agendaConectada ? "Agenda" : "Agenda (conecte em Mais)"}</Text>
        </View>
      </Cartao>

      {escolhido && (
        <Cartao style={{ gap: espaco.p }}>
          <Text style={estilos.tituloDia}>
            {escolhido.slice(8)}/{escolhido.slice(5, 7)}
            {info?.gasto > 0 ? ` · ${reais(info.gasto)} em gastos` : ""}
          </Text>
          {vazio && <Text style={estilos.linhaDetalhe}>Nada neste dia.</Text>}
          {info?.eventos.map((e, i) => (
            <Linha key={`e${i}`} icone="calendar" cor={cores.marca} titulo={e.titulo} detalhe={e.hora ?? "Dia inteiro"} />
          ))}
          {info?.vencimentos.map((v, i) => (
            <Linha key={`v${i}`} icone="alarm-outline" cor={cores.alerta} titulo={v.descricao} detalhe="Vence hoje" valor={reais(v.valor)} />
          ))}
          {info?.lancamentos.map((t) => (
            <Linha
              key={t.id}
              icone={iconeCategoria(t.categoria?.nome)}
              titulo={t.descricao}
              detalhe={t.categoria?.nome ?? "Sem categoria"}
              valor={`${t.tipo === "RECEITA" ? "+" : ""}${reais(t.valor)}`}
              aoTocar={() => falarSobre(t)}
            />
          ))}
        </Cartao>
      )}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  conteudo: { padding: espaco.m, gap: espaco.pm, paddingBottom: espaco.ggg },
  semana: { flexDirection: "row" },
  diaSemana: { flex: 1, textAlign: "center", fontSize: fonte.xs, fontWeight: peso.medio, color: cores.textoSuave },
  celula: { flex: 1, minHeight: 56, alignItems: "center", paddingVertical: espaco.xs, borderRadius: raios.p, gap: 2 },
  celulaSelecionada: { backgroundColor: cores.marca },
  numero: { fontSize: fonte.sm, fontWeight: peso.medio, color: cores.texto },
  numeroHoje: { color: cores.marca, fontWeight: peso.forte },
  numeroSelecionado: { color: cores.sobreMarca },
  gastoDia: { fontSize: fonte.xs, color: cores.textoSecundario, fontVariant: ["tabular-nums"] },
  pontos: { flexDirection: "row", gap: 3, minHeight: 6 },
  ponto: { width: 6, height: 6, borderRadius: raios.pilula },
  legenda: { flexDirection: "row", alignItems: "center", gap: espaco.xs, marginTop: espaco.p },
  legendaTexto: { fontSize: fonte.xs, color: cores.textoSecundario },
  tituloDia: { fontSize: fonte.lg, fontWeight: peso.forte, color: cores.texto },
  linha: { flexDirection: "row", alignItems: "center", gap: espaco.pm, minHeight: 44 },
  linhaTitulo: { fontSize: fonte.md, color: cores.texto },
  linhaDetalhe: { fontSize: fonte.sm, color: cores.textoSecundario },
  linhaValor: { fontSize: fonte.md, fontWeight: peso.medio, color: cores.texto, fontVariant: ["tabular-nums"] },
});
