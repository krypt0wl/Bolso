-- Login com Google: conta pode não ter senha, e guarda o id da conta Google
ALTER TABLE "Usuario" ALTER COLUMN "senhaHash" DROP NOT NULL;
ALTER TABLE "Usuario" ADD COLUMN "googleId" TEXT;
CREATE UNIQUE INDEX "Usuario_googleId_key" ON "Usuario"("googleId");
