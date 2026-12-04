import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

// ID do cliente OAuth "Web" do Google Cloud (o mesmo GOOGLE_CLIENT_ID da API). Configure em mobile/.env e no eas.json.
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

// O login com Google usa um módulo nativo, que não existe no Expo Go nem na web: lá o botão não aparece
export const googleDisponivel =
  Boolean(WEB_CLIENT_ID) && Platform.OS !== "web" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

// Carregado só quando usado, para o app continuar abrindo no Expo Go
const modulo = () => require("@react-native-google-signin/google-signin");

// Abre a escolha de conta do Google e devolve o idToken, ou null se a pessoa desistiu
export async function tokenDoGoogle() {
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = modulo();
  GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const resposta = await GoogleSignin.signIn();
    if (!isSuccessResponse(resposta)) return null;
    if (!resposta.data.idToken) throw new Error("O Google não devolveu o login. Tente de novo.");
    return resposta.data.idToken;
  } catch (erro) {
    if (!isErrorWithCode(erro)) throw erro;
    if (erro.code === statusCodes.SIGN_IN_CANCELLED || erro.code === statusCodes.IN_PROGRESS) return null;
    if (erro.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error("Este celular precisa do Google Play Services atualizado para entrar com o Google.");
    }
    // O código ajuda a achar erro de configuração (ex: 10 = SHA-1 ou ID do cliente errado)
    throw new Error(`Não foi possível entrar com o Google (código ${erro.code}). Tente de novo.`);
  }
}

// Ao sair do Bolso, sai também do Google no app, para a próxima entrada poder escolher outra conta
export async function sairDoGoogle() {
  if (!googleDisponivel) return;
  try {
    await modulo().GoogleSignin.signOut();
  } catch {}
}
