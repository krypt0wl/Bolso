import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Avatar, Cartao } from "../../componentes/ui";
import { SECOES_DE_MODULOS } from "../../lib/modulos";
import { useSessao } from "../../lib/sessao";
import { cores, espaco, fonte, peso, raios } from "../../lib/tema";

// Módulo em grade: ícone e nome, duas colunas
function Modulo({ icone, titulo, rota }) {
  return (
    <Pressable
      onPress={() => router.push(rota)}
      style={({ pressed }) => [estilos.modulo, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={titulo}
    >
      <Ionicons name={icone} size={26} color={cores.marca} />
      <Text style={estilos.moduloTitulo} numberOfLines={2}>{titulo}</Text>
    </Pressable>
  );
}

// Tudo o que não está nas abas: perfil e os módulos de cada assunto (lib/modulos.js)
export default function Mais() {
  const { usuario } = useSessao();
  return (
    <ScrollView contentContainerStyle={estilos.conteudo}>
      <Pressable onPress={() => router.push("/perfil")} accessibilityRole="button" accessibilityLabel="Abrir perfil">
        {({ pressed }) => (
          <Cartao style={[estilos.conta, pressed && { opacity: 0.6 }]}>
            <Avatar nome={usuario?.nome} tamanho={52} />
            <View style={{ flex: 1, gap: espaco.xs }}>
              <Text style={estilos.nome} numberOfLines={1}>{usuario?.nome}</Text>
              <Text style={estilos.email} numberOfLines={1}>Perfil, seus dados e sair</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
          </Cartao>
        )}
      </Pressable>

      {SECOES_DE_MODULOS.map((secao) => (
        <View key={secao.titulo} style={{ gap: espaco.p }}>
          <Text style={estilos.secao}>{secao.titulo}</Text>
          <View style={estilos.grade}>
            {secao.modulos.map((m) => (
              <Modulo key={m.rota} {...m} />
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  conteudo: { padding: espaco.m, gap: espaco.m, paddingBottom: espaco.ggg },
  conta: { flexDirection: "row", alignItems: "center", gap: espaco.m },
  nome: { fontSize: fonte.lg, fontWeight: peso.forte, color: cores.texto },
  email: { fontSize: fonte.sm, color: cores.textoSecundario },
  secao: { fontSize: fonte.lg, fontWeight: peso.forte, color: cores.texto },
  grade: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: espaco.pm },
  modulo: {
    // Duas colunas; um módulo sozinho na seção fica do mesmo tamanho dos outros
    width: "48%",
    minHeight: 96,
    gap: espaco.p,
    padding: espaco.m,
    borderRadius: raios.g,
    borderWidth: 1,
    borderColor: cores.borda,
    backgroundColor: cores.superficie,
    justifyContent: "space-between",
  },
  moduloTitulo: { fontSize: fonte.md, fontWeight: peso.medio, color: cores.texto },
});
