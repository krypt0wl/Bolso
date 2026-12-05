// Anexos do assistente: foto (câmera ou galeria) e arquivo (PDF, CSV, OFX). Quem lê é a API, pela fila de documentos.
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

export const TIPOS_DOCUMENTO = [
  { valor: "CUPOM", rotulo: "Cupom fiscal", detalhe: "Nota de mercado, loja, restaurante", icone: "receipt-outline" },
  { valor: "FATURA", rotulo: "Fatura do cartão", detalhe: "Todas as compras do mês", icone: "card-outline" },
  { valor: "EXTRATO", rotulo: "Extrato do banco", detalhe: "Entradas e saídas da conta", icone: "list-outline" },
  { valor: "COMPROVANTE", rotulo: "Pix ou comprovante", detalhe: "Transferência ou pagamento", icone: "swap-horizontal-outline" },
  { valor: "CONTA_CONSUMO", rotulo: "Conta ou boleto", detalhe: "Luz, água, internet, aluguel", icone: "document-text-outline" },
];

const LADO_MAXIMO = 1000;
const LIMITE_ARQUIVO = 10 * 1024 * 1024;

// Foto menor = menos tokens na API e upload mais rápido. 1000px ainda é legível para a IA.
// O base64 sai direto do editor de imagem: no Expo Go o app não tem permissão para ler o arquivo salvo.
async function fotoEmBase64(asset) {
  const tamanho = asset.width >= asset.height ? { width: LADO_MAXIMO } : { height: LADO_MAXIMO };
  const contexto = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > LADO_MAXIMO) contexto.resize(tamanho);
  const imagem = await contexto.renderAsync();
  const salva = await imagem.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  return salva.base64;
}

// Abre a câmera ou a galeria. Devolve { nome, carregar } ou null se a pessoa desistiu.
// Lança erro se faltar permissão.
export async function escolherFoto(daCamera) {
  const permissao = daCamera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permissao.granted) {
    throw new Error(daCamera ? "Libere a câmera nas configurações do celular." : "Libere o acesso às fotos nas configurações do celular.");
  }
  const opcoes = { mediaTypes: ["images"], quality: 1 };
  const escolha = daCamera ? await ImagePicker.launchCameraAsync(opcoes) : await ImagePicker.launchImageLibraryAsync(opcoes);
  if (escolha.canceled) return null;
  const foto = escolha.assets[0];
  return { nome: daCamera ? "Foto" : "Imagem da galeria", carregar: async () => ({ base64: await fotoEmBase64(foto), nome: "foto.jpg", mimeType: "image/jpeg" }) };
}

// Seletor do próprio expo-file-system: os arquivos que ele devolve o app tem permissão para ler.
// Aceita qualquer tipo: no Android CSV e OFX chegam com tipos variados, e quem confere o formato é a API.
// extrato: true quando é CSV/OFX (sempre extrato, não precisa perguntar o que é)
export async function escolherArquivo() {
  const escolha = await File.pickFileAsync({ mimeTypes: ["*/*"] });
  if (escolha.canceled) return null;
  const arquivo = escolha.result;
  return {
    nome: arquivo.name ?? "Arquivo",
    extrato: /\.(csv|ofx|qfx)$/i.test(arquivo.name ?? ""),
    carregar: async () => {
      if (arquivo.size > LIMITE_ARQUIVO) throw new Error("Arquivo maior que 10 MB. Envie um arquivo menor.");
      return { base64: await arquivo.base64(), nome: arquivo.name, mimeType: arquivo.type };
    },
  };
}
