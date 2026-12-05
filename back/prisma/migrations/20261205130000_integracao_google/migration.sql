-- Integrações Google: acesso permanente (cifrado) aos serviços que o usuário conectar
CREATE TABLE "IntegracaoGoogle" (
    "id" SERIAL NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "escopos" TEXT[],
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegracaoGoogle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IntegracaoGoogle_usuarioId_key" ON "IntegracaoGoogle"("usuarioId");

ALTER TABLE "IntegracaoGoogle" ADD CONSTRAINT "IntegracaoGoogle_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
