# Imagem da API para o Google Cloud Run (deploy: deploy-cloudrun.ps1)
FROM node:22-slim

# O Prisma precisa do OpenSSL para falar com o Postgres
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
# O schema vem antes do npm ci porque o postinstall roda "prisma generate"
COPY prisma ./prisma
RUN npm ci --omit=dev
COPY src ./src

ENV NODE_ENV=production TZ=America/Sao_Paulo
# Aplica as migrações pendentes (com trava no banco, segura com mais de uma instância) e sobe a API.
# O Cloud Run informa a porta em PORT, que o config.js já lê.
CMD ["sh", "-c", "npx prisma migrate deploy && node src/server.js"]
