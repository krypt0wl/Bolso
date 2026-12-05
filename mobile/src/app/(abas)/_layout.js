import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { cores, raios, peso } from "../../lib/tema";

// Ícone cheio na aba ativa, contornado nas outras
function icone(nome) {
  return function IconeAba({ color, size, focused }) {
    return <Ionicons name={focused ? nome : `${nome}-outline`} size={size} color={color} />;
  };
}

// O assistente é a ação principal do app (anotar, anexar, mudar, perguntar): um botão verde redondo,
// saltado acima da barra
function BotaoAssistente({ onPress, onLongPress, accessibilityState }) {
  return (
    <View style={estilos.adicionarArea}>
      <Pressable
        onPress={(e) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onPress?.(e);
        }}
        onLongPress={onLongPress}
        style={({ pressed }) => [estilos.adicionar, pressed && { transform: [{ scale: 0.95 }] }]}
        accessibilityRole="button"
        accessibilityLabel="Assistente do Bolso"
        accessibilityState={accessibilityState}
      >
        <Ionicons name="sparkles" size={28} color={cores.sobreMarca} />
      </Pressable>
    </View>
  );
}

export default function LayoutAbas() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: cores.marca,
        tabBarInactiveTintColor: cores.textoSuave,
        tabBarStyle: { borderTopColor: cores.borda, backgroundColor: cores.superficie },
        headerStyle: { backgroundColor: cores.fundo },
        headerShadowVisible: false,
        headerTitleStyle: { fontWeight: peso.forte },
        sceneStyle: { backgroundColor: cores.fundo },
        // Com o teclado aberto, a barra de abas sai do caminho em vez de subir junto
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Início", headerShown: false, tabBarIcon: icone("home") }} />
      <Tabs.Screen name="gastos" options={{ title: "Finanças", tabBarIcon: icone("wallet") }} />
      <Tabs.Screen
        name="perguntar"
        options={{ title: "Assistente do Bolso", tabBarLabel: () => null, tabBarButton: (props) => <BotaoAssistente {...props} /> }}
      />
      <Tabs.Screen name="calendario" options={{ title: "Calendário", tabBarIcon: icone("calendar") }} />
      <Tabs.Screen name="mais" options={{ title: "Mais", tabBarIcon: icone("grid") }} />
    </Tabs>
  );
}

const estilos = StyleSheet.create({
  adicionarArea: { flex: 1, alignItems: "center" },
  adicionar: {
    width: 58,
    height: 58,
    borderRadius: raios.pilula,
    marginTop: -20,
    backgroundColor: cores.marca,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: cores.fundo,
    shadowColor: cores.marca,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
