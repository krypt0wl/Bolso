# Publica a API no Google Cloud Run:  powershell -ExecutionPolicy Bypass -File back\deploy-cloudrun.ps1
# Antes da primeira vez, crie os segredos (veja "Deploy no Google Cloud Run" no README).
$ErrorActionPreference = "Stop"
# Roda a partir da pasta back/ (onde está o Dockerfile), de onde quer que o script seja chamado
Set-Location $PSScriptRoot
$projeto = "bolso-app-7k4m"
$regiao = "southamerica-east1"
$imagem = "$regiao-docker.pkg.dev/$projeto/bolso/api:$(Get-Date -Format yyyyMMdd-HHmmss)"
# ID do cliente OAuth "Web" (termina em .apps.googleusercontent.com). É público, não é segredo. Vazio = login com Google desligado.
$googleClientId = "935847052610-50srk31i6d9pi61fv0vrb4ackc1g0v14.apps.googleusercontent.com"

# 1. Monta a imagem no Cloud Build e guarda no Artifact Registry
gcloud builds submit --project $projeto --region $regiao --tag $imagem .
if ($LASTEXITCODE) { exit $LASTEXITCODE }

# 2. Sobe a nova versão
#    --no-cpu-throttling: a fila de documentos roda em segundo plano, depois que o upload já respondeu;
#      sem isso o Cloud Run pausa a CPU entre requisições e a leitura trava.
#    --min-instances 0: desliga quando ninguém usa (não cobra parado). --max-instances 2 limita o gasto.
#    --allow-unauthenticated: o app chama a API direto; quem protege os dados é o login (JWT) da própria API.
gcloud run deploy bolso-api --project $projeto --region $regiao --image $imagem `
  --service-account "bolso-api@$projeto.iam.gserviceaccount.com" `
  --allow-unauthenticated `
  --no-cpu-throttling --min-instances 0 --max-instances 2 --memory 512Mi `
  --set-env-vars "IA_MOCK=false,GOOGLE_CLIENT_ID=$googleClientId" `
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,DATABASE_URL=DATABASE_URL:latest,DIRECT_URL=DIRECT_URL:latest,JWT_SECRET=JWT_SECRET:latest,GOOGLE_CLIENT_SECRET=GOOGLE_CLIENT_SECRET:latest,INTEGRACOES_CHAVE=INTEGRACOES_CHAVE:latest"
if ($LASTEXITCODE) { exit $LASTEXITCODE }

gcloud run services describe bolso-api --project $projeto --region $regiao --format "value(status.url)"
