# Bolso

Controle de gastos pessoais em que **a IA faz o trabalho chato**. Tire foto do cupom, envie o PDF da fatura ou o extrato do banco, ou só digite *"gastei 35 no uber ontem"*: o Bolso lê, separa as transações, categoriza e monta o painel do mês.

<p align="center">
  <img src="docs/painel.png" width="250" alt="Painel com alerta de cobrança em dobro, assinatura que aumentou e dicas do assistente" />
  <img src="docs/chat.png" width="250" alt="Pergunte ao Bolso respondendo onde a pessoa mais gastou, quanto recebeu e o mês com mais gasto em mercado" />
  <img src="docs/adicionar.png" width="250" alt="Tela de adicionar gasto por texto, QR Code do cupom, foto ou arquivo" />
</p>
<p align="center">
  <img src="docs/precos.png" width="250" alt="Inflação pessoal e preço de cada produto, com o mercado mais barato" />
  <img src="docs/produto.png" width="250" alt="Histórico de preço do café com gráfico e comparação entre mercados" />
  <img src="docs/assinaturas.png" width="250" alt="Gastos por categoria e cobranças recorrentes com total por ano" />
</p>

## O que ele faz

- **Lê qualquer comprovante de gasto:** cupom fiscal (foto, item por item), fatura de cartão em PDF (inclusive parcelas "3/10"), extrato CSV/OFX, print de Pix e contas de consumo.
- **Cupom fiscal pelo QR Code (NFC-e):** aponte a câmera para o QR Code do cupom e o Bolso busca a nota no site da SEFAZ: loja, data, total com desconto e cada item, com dados oficiais. O próprio código lê a página; a IA (Gemini Flash-Lite) só dá nome padronizado aos itens nunca vistos e escolhe a categoria de uma loja nova, por cerca de US$ 0,0001. Itens e lojas já conhecidos não chamam a IA. A mesma nota lida duas vezes é recusada.
- **Gasto por texto:** frases simples são entendidas no próprio servidor, sem gastar créditos da IA; as mais complexas vão para a IA.
- **Memória de categorias:** quando você corrige a categoria de um lugar, o Bolso lembra e nunca mais pergunta.
- **Conciliação:** o mesmo gasto que chega pelo cupom e pela fatura é contado uma vez só. A fatura vale como valor oficial e o cupom guarda os itens. O mesmo arquivo enviado de novo é recusado antes de chegar na IA, sem gastar créditos; e uma fatura ou extrato baixado de novo, com linhas repetidas, não duplica nada.
- **Painel do mês** com gastos por categoria, entradas e saldo.
- **Assistente do mês:** compara com o mês anterior, prevê o fechamento, aponta gastos fora do padrão e orçamentos estourando. As contas são feitas em código; a IA (Gemini Flash-Lite) só escreve as dicas, no máximo uma vez por dia, por menos de US$ 0,001 cada. Sem IA, o cartão mostra os mesmos fatos em texto pronto.
- **Assistente que conversa e age:** no chat você pergunta (*"quanto gastei com Uber desde agosto?"*) e também pede (*"anota 30 de uber no Nubank"*, *"muda tudo da Shell para Transporte"*, *"apaga o iFood duplicado de sexta"*, *"cria um orçamento de 800 para Mercado"*, *"pausa a Netflix"*). A IA (Gemini 3.8 Flash, raciocínio baixo) escolhe entre 11 ferramentas; quem executa é o servidor, com o seu login e as mesmas regras das telas.
  - Criar algo novo acontece na hora, com botão **Desfazer** por 24 horas.
  - Editar, apagar e mexer em orçamento, conta, gasto fixo ou assinatura viram uma **proposta**: um cartão no chat mostra o que vai mudar, e só o seu toque em Confirmar executa. A IA não tem como confirmar sozinha, a proposta vale por 30 minutos e cada uma executa uma vez só.
  - Até 50 lançamentos por ação; excluir a conta e exportar dados ficam fora do chat. Descrições vindas de cupons e extratos são tratadas como dados, nunca como ordens.
  - Tudo que o assistente faz fica registrado. Cerca de US$ 0,004 a 0,012 por mensagem, com limite de 40 mensagens por dia.
- **Alertas de cobrança (sem IA):** cobrança em dobro, assinatura que aumentou (com quanto custa a mais por ano) e assinatura que cobrou de novo depois de você marcar "Vou cancelar". As cobranças recorrentes mostram o total por ano, e dá para marcar "não é assinatura".
- **Gastos fixos que se repetem sozinhos:** ao ler um texto, comprovante ou boleto, a IA já diz se é um gasto fixo mensal (assinatura, aluguel, mensalidade), sem chamada extra. No dia do vencimento, o Bolso lança o gasto sozinho; quando a fatura chega, a cobrança real substitui o automático, mesmo com reajuste. Dá para desfazer ("Não repetir"), pausar e editar valor e dia. A previsão do fim do mês soma os fixos que ainda vão cair.
- **Orçamentos por categoria** com medidor e alerta a partir de 80%.
- **Cobranças recorrentes detectadas** (assinaturas, aluguel...), avisando quando uma parou de cobrar.
- **Custo da IA sob controle:** cada chamada ao Gemini é registrada no servidor (tabela UsoIa, e a rota `GET /uso-ia?mes=AAAA-MM` soma por tarefa). O app não mostra isso ao usuário.
- **Inflação pessoal e preços:** cada item dos cupons vira um produto com histórico de preço. O Bolso mostra quanto cada um subiu desde a primeira compra, em qual mercado ele sai mais barato e um índice da sua inflação pessoal (a média das variações, com mais peso para o que você mais compra). Tudo calculado em código, sem gastar IA. Se a IA der dois nomes ao mesmo produto, dá para renomear ou juntar.
- **Contas e cartões:** cada lançamento pode ser ligado a um cartão ou conta, e o painel mostra quanto saiu de cada um no mês.
- **O assistente administra tudo:** o botão central (✦) abre o chat, onde você escreve gastos, anexa foto, PDF, CSV/OFX ou lê o QR Code do cupom pelo clipe, e pede para corrigir ou apagar. Tocar num lançamento em Finanças, no Início ou no Calendário abre o chat já falando dele.
- **Calendário:** cada dia do mês com o quanto foi gasto, os gastos fixos que vencem e os eventos da Google Agenda (se conectada). Tocar no dia mostra a lista.
- **Abas:** Início · Finanças · ✦ Assistente · Calendário · Mais. A aba Mais junta o perfil e os módulos (contas, gastos fixos, orçamentos, preços, integrações); assuntos novos entram como módulos em `mobile/src/lib/modulos.js`.
- **Histórico de envios:** veja o que foi lido, o que deu erro, e apague um envio junto com os lançamentos dele se a leitura saiu errada.
- **Privacidade:** a foto ou o PDF original é apagado assim que é lido. Você pode exportar todos os lançamentos em planilha (CSV para Excel) e excluir a conta com tudo dentro.

## Arquitetura

```
App Expo (React Native) ──► API Node/Express ──► fila na tabela Documento
                                   │                        │
                                   │             API do Gemini (visão + PDF,
                                   │             saída em JSON validada por schema)
                                   │                        │
                                   └──── Postgres (Neon)    via Prisma ◄──┘
                                         conciliação + memória de categorias
```

- **back/**: Node 20+, Express, Prisma, Zod e o SDK `@google/genai` (Gemini). O upload responde na hora (202) e a leitura acontece em segundo plano, com uma fila simples feita na própria tabela `Documento` (`FOR UPDATE SKIP LOCKED`), sem precisar de Redis.
- **mobile/**: Expo SDK 58, Expo Router com abas, câmera, galeria e seletor de arquivos.

## Rodando localmente

### 1. Back-end

```bash
cd back
cp .env.example .env    # preencha DATABASE_URL, DIRECT_URL e JWT_SECRET
npm install
npx prisma migrate deploy
npm run dev
```

Com `IA_MOCK=true` (padrão do `.env.example`) a API devolve respostas prontas de `src/ia/mocks/`, e você desenvolve as telas **sem gastar créditos**. Para usar a IA de verdade, coloque sua `GEMINI_API_KEY` e mude para `IA_MOCK=false`.

Serve qualquer Postgres. Em produção o Bolso usa a [Neon](https://neon.com) em São Paulo: no projeto, **Connect** com "Connection pooling" ligado dá a `DATABASE_URL` (acrescente `&pgbouncer=true`) e desligado dá a `DIRECT_URL`.

### 2. App

```bash
cd mobile
cp .env.example .env    # EXPO_PUBLIC_API_URL=http://IP-DO-SEU-PC:3000
npm install
npx expo start
```

Abra com o **Expo Go** no celular (escaneie o QR code). No celular, `localhost` é o próprio celular, então use o IP do computador na rede Wi-Fi.

### 3. Testes

```bash
cd back
npm test                                                  # testes unitários
TEST_DATABASE_URL=postgresql://... npm test               # + integração (use um banco só para testes: ele é apagado)
```

## Deploy no Google Cloud Run

O banco fica na [Neon](https://neon.com), projeto "Bolso", região São Paulo (plano gratuito: 1 GB; o banco dorme após 5 minutos parado e acorda sozinho na próxima consulta). A API roda no Cloud Run do projeto `bolso-app-7k4m`, também em São Paulo, e desliga quando ninguém usa; ao acordar leva poucos segundos, não o minuto do Render.

**Uma vez só**, crie os segredos (PowerShell). Cole cada valor quando o terminal pedir; ele não aparece na tela. O `GEMINI_API_KEY` já existe.

```powershell
$projeto = "bolso-app-7k4m"
foreach ($nome in "DATABASE_URL", "DIRECT_URL", "JWT_SECRET") {
  $s = Read-Host "Valor de $nome" -AsSecureString
  $v = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
  $t = New-TemporaryFile
  [IO.File]::WriteAllText($t, $v.Trim())   # sem quebra de linha no fim
  gcloud secrets create $nome --replication-policy=automatic --data-file=$t --project=$projeto
  Remove-Item $t
  gcloud secrets add-iam-policy-binding $nome --project=$projeto `
    --member="serviceAccount:bolso-api@$projeto.iam.gserviceaccount.com" --role="roles/secretmanager.secretAccessor"
}
```

Use os mesmos `DATABASE_URL`, `DIRECT_URL` e `JWT_SECRET` do Render: com o mesmo `JWT_SECRET`, quem já está logado continua logado.

**A cada deploy**, na pasta `back`: `.\deploy-cloudrun.ps1`. O script monta a imagem no Cloud Build, publica a nova versão e mostra a URL. As migrações rodam quando a API sobe. Depois troque `EXPO_PUBLIC_API_URL` no app por essa URL.

Se o Cloud Build reclamar de permissão, dê à conta de serviço que ele usa (`NUMERO-compute@developer.gserviceaccount.com`) os papéis `roles/artifactregistry.writer`, `roles/logging.logWriter` e `roles/storage.objectViewer`.

### Alternativa: Render (grátis)

No [Render](https://render.com), use **New > Blueprint** apontando para este repositório (o `render.yaml` já configura tudo) e preencha `DATABASE_URL`, `DIRECT_URL` e `GEMINI_API_KEY`. As migrations rodam no build. No plano grátis o Render "dorme" depois de 15 minutos sem acesso e leva cerca de 1 minuto para acordar. Documentos enviados nesse meio-tempo ficam na fila e são lidos quando a API acorda.

## Login com Google

Opcional: sem configurar, o app mostra só e-mail e senha. Funciona no APK (e em development builds), não no Expo Go.
Uma conta criada pelo Google não tem senha; e um e-mail que já tem conta com senha continua entrando com a senha
(o cadastro com senha não confirma o e-mail, então as duas contas não são juntadas).

No [Google Cloud Console](https://console.cloud.google.com/apis/credentials?project=bolso-app-7k4m), projeto `bolso-app-7k4m`:

1. **Tela de consentimento OAuth** (Google Auth Platform > Branding): nome "Bolso", e-mail de suporte, público "Externo".
   Enquanto estiver em "Teste", só entram os e-mails adicionados em "Usuários de teste".
2. **Cliente OAuth "Aplicativo da Web"** (Credenciais > Criar credenciais > ID do cliente OAuth). Não precisa de URL de redirecionamento.
   O ID dele vai em `GOOGLE_CLIENT_ID` (variável `$googleClientId` no `back/deploy-cloudrun.ps1`) e em
   `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (no `mobile/.env` e em `build.apk.env` do `mobile/eas.json`, que não aceita valor vazio). É público, não é segredo.
3. **Cliente OAuth "Android"**, com o pacote `com.rodrickcs.bolso` e o SHA-1 da chave que assina o APK.
   Para ver o SHA-1: na pasta `mobile`, `npx eas-cli@latest credentials` > Android > apk. O app não usa esse ID
   diretamente, mas sem ele o Google recusa o login (erro "código 10").

Depois, faça o deploy da API e gere um APK novo.

## Integrações Google (Agenda)

Em **Mais > Integrações Google** o usuário conecta uma conta Google (pode ser outra que não a do login), e o
assistente ganha ferramentas para agir nela: `criar_lembrete_agenda` e `agendar_gastos_fixos` (os fixos viram
eventos mensais com aviso na véspera; chamar de novo atualiza valores e tira os pausados). O app pede as permissões
com o Google Sign-In e manda um código de uso único; a API troca esse código por um acesso permanente e guarda
cifrado (AES-256-GCM) na tabela `IntegracaoGoogle`. Desconectar, ou excluir a conta, cancela o acesso no Google.

Para ligar, no projeto `bolso-app-7k4m`:
1. Ative a API: `gcloud services enable calendar-json.googleapis.com --project bolso-app-7k4m`.
2. Em Google Auth Platform > **Acesso a dados**, adicione o escopo `.../auth/calendar.events`.
3. Crie os segredos `GOOGLE_CLIENT_SECRET` (a chave secreta do cliente Web) e `INTEGRACOES_CHAVE`
   (32 bytes aleatórios em base64) e dê acesso à conta `bolso-api`, como os outros segredos.
4. Faça o deploy e gere um APK novo.

Enquanto o app estiver em "Teste" na tela de consentimento, só os usuários de teste conseguem conectar, e o Google
mostra um aviso de "app não verificado" (é só tocar em Continuar).

## Gerando o APK (Android)

O APK é gerado na nuvem pelo [EAS Build](https://docs.expo.dev/build/setup/), sem precisar de Android Studio.

1. Na pasta `mobile`:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest build --platform android --profile apk
   ```
2. No fim, o terminal mostra um link e um QR code. Abra no celular, baixe o `.apk` e instale.

## Custos da IA

| Variável | Padrão | Uso |
|---|---|---|
| `IA_MODELO_DOCUMENTOS` | `gemini-3.8-flash` | Cupons, faturas, extratos e comprovantes |
| `IA_MODELO_RAPIDO` | `gemini-3.5-flash-lite` | Gastos por texto, categorização, itens da NFC-e, filtros das perguntas e dicas do assistente |
| `IA_MODELO_ASSISTENTE` | `gemini-3.8-flash` | Assistente do chat (ferramentas), com raciocínio baixo |

O Gemini é pago com os créditos mensais do Google Developer Program (Google AI Pro), aplicados na conta de faturamento do projeto.

O que já está no código para gastar pouco:
- Cupons pelo QR Code: os itens vêm da SEFAZ e são lidos pelo código, sem a IA olhar foto.
- O mesmo arquivo (ou a mesma NFC-e) enviado de novo é recusado antes de chegar na IA.
- Cache de prompt: instruções e lista de produtos vêm antes do conteúdo novo, e o Gemini guarda esse começo no cache sozinho, então vários cupons, faturas ou perguntas em sequência pagam menos pela parte repetida. No assistente do chat, as instruções e as 11 ferramentas são iguais para todos e vêm primeiro, e cada volta do laço de ferramentas reaproveita a conversa já enviada. O custo registrado já conta a leitura do cache.
- Fotos reduzidas para 1000 px no próprio celular antes do envio.
- Frases simples de lugares conhecidos não chamam a IA.
- Memória de categorias: um lançamento manual de um lugar já visto não chama a IA.
- Modo mock para desenvolvimento.

Os orçamentos "Bolso - consumo bruto" e "Bolso - cobrança real" do Google Cloud avisam quando os créditos estão acabando.

## Estrutura

```
back/
  prisma/schema.prisma       modelos: Usuario, Conta, Categoria, Documento, Transacao, Item, Produto, RegraCategoria, UsoIa,
                             Orcamento, ResumoAssistente
  src/ia/                    cliente do Gemini (gemini.js), assistente do chat (agente.js), erros (cliente.js), schemas, prompts e mocks
  Dockerfile, deploy-cloudrun.ps1   imagem e deploy no Google Cloud Run
  src/servicos/              fila, importação, conciliação, memória de categorias, parser de texto,
                             análises do assistente (assinaturas, previsão, orçamentos), preços dos produtos
  src/servicos/ferramentas.js  ferramentas do assistente do chat; acoes.js: propostas, confirmar e desfazer
  src/rotas/                 auth, documentos, transações, painel, cadastros, assistente, produtos, dados, conversa
  test/                      unitários + integração
mobile/
  src/app/                   rotas (Expo Router): entrar, (abas)/início, finanças (gastos), assistente (perguntar),
                             calendário, mais; perfil, contas, fixos, orçamentos, produtos, produto, qrcode, integrações
  src/componentes/           peças das telas (painel, resultado de leitura, gráfico de preço)
  src/lib/                   cliente da API, sessão, formatação, tema (design tokens), marca (desenho do logo),
                             anexos do assistente, módulos da aba Mais
docs/
  brand-guidelines.md        guia de marca: essência, cores, tipografia, logo, voz e componentes
  marca/                     logo em SVG (ícone, horizontal, monocromático) e o quadro da marca
```

## Próximos passos

- [x] Ler o QR Code da NFC-e direto da SEFAZ (dados oficiais) e usar a IA só para nomear itens novos e categorizar
- [x] Orçamentos por categoria com alertas
- [x] Detectar assinaturas e gastos recorrentes
- [x] Previsão do fim do mês (no assistente)
- [x] Inflação pessoal e comparação de preços entre mercados
- [x] Chat com os seus dados ("quanto gastei com transporte desde agosto?")
- [x] Alertas de cobrança em dobro, reajuste de assinatura e cancelamento não concluído
- [ ] Resumo semanal por notificação
