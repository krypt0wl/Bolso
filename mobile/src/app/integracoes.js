import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAvisos } from "../componentes/avisos";
import { Aviso, Botao, Cartao } from "../componentes/ui";
import { api } from "../lib/api";
import { codigoParaIntegracao, googleDisponivel } from "../lib/google";
import { cores, entrelinha, espaco, fonte, peso } from "../lib/tema";

// Permissão que o Bolso pede para cada recurso (a mesma lista de ESCOPOS da API)
const AGENDA = "https://www.googleapis.com/auth/calendar.events";

// Serviços Google que o assistente pode usar. Conectar aqui é separado do login: vale para qualquer conta.
export default function Integracoes() {
  const { alerta, toast } = useAvisos();
  const [status, setStatus] = useState(null);
  const [erro, setErro] = useState(null);
  const [trabalhando, setTrabalhando] = useState(false);

  const carregar = useCallback(() => api.integracoes().then(setStatus).catch((e) => setErro(e.message)), []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  async function conectar() {
    setErro(null);
    setTrabalhando(true);
    try {
      const codigo = await codigoParaIntegracao([AGENDA]);
      if (!codigo) return;
      setStatus(await api.conectarGoogle(codigo));
      toast("Google Agenda conectada");
    } catch (e) {
      setErro(e.message);
    } finally {
      setTrabalhando(false);
    }
  }

  function desconectar() {
    alerta("Desconectar o Google?", "O assistente deixa de criar eventos. O que já está na sua agenda continua lá.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Desconectar",
        style: "destructive",
        onPress: async () => {
          setTrabalhando(true);
          try {
            await api.desconectarGoogle();
            await carregar();
            toast("Google desconectado");
          } catch (e) {
            setErro(e.message);
          } finally {
            setTrabalhando(false);
          }
        },
      },
    ]);
  }

  if (!status && !erro) return <ActivityIndicator style={{ marginTop: espaco.gg }} color={cores.marca} />;
  const agenda = status?.google?.recursos?.agenda;

  return (
    <ScrollView contentContainerStyle={estilos.conteudo}>
      <Text style={estilos.texto}>
        Conecte sua conta Google para o assistente agir nela. Você pode usar uma conta diferente da do login.
      </Text>
      <Aviso mensagem={erro} />

      <Cartao style={{ gap: espaco.pm }}>
        <View style={estilos.cabecalho}>
          <Ionicons name="calendar-outline" size={24} color={cores.marca} />
          <Text style={estilos.titulo}>Google Agenda</Text>
        </View>
        <Text style={estilos.texto}>
          Lembretes de vencimento e seus gastos fixos na agenda, com aviso na véspera. Peça no assistente:
          “coloca meus gastos fixos na agenda”.
        </Text>

        {agenda ? (
          <>
            <View style={estilos.cabecalho}>
              <Ionicons name="checkmark-circle" size={18} color={cores.marca} />
              <Text style={estilos.conectado} numberOfLines={1}>Conectada: {status.google.email}</Text>
            </View>
            <Botao titulo="Desconectar Google" icone="unlink-outline" variante="secundario" aoTocar={desconectar} carregando={trabalhando} />
          </>
        ) : !status?.disponivel ? (
          <Aviso mensagem="As integrações ainda não estão ativas no servidor." />
        ) : !googleDisponivel ? (
          <Aviso mensagem="Disponível no app instalado. No Expo Go o Google não abre." />
        ) : (
          <Botao titulo="Conectar Google Agenda" icone="logo-google" aoTocar={conectar} carregando={trabalhando} />
        )}
      </Cartao>
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  conteudo: { padding: espaco.m, gap: espaco.pm, paddingBottom: espaco.ggg },
  cabecalho: { flexDirection: "row", alignItems: "center", gap: espaco.p },
  titulo: { fontSize: fonte.lg, fontWeight: peso.forte, color: cores.texto },
  texto: { fontSize: fonte.sm, color: cores.textoSecundario, lineHeight: entrelinha.sm },
  conectado: { flex: 1, fontSize: fonte.sm, color: cores.texto },
});
