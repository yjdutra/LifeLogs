-- Etapa 2 (login): refresh tokens já trocados, para detectar reuso e revogar a sessão.
-- Tabela nova; nenhum dado existente muda.

-- CreateTable
CREATE TABLE "tokens_de_sessao_usados" (
    "token_hash" TEXT NOT NULL,
    "sessao_id" UUID NOT NULL,
    "usado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tokens_de_sessao_usados_pkey" PRIMARY KEY ("token_hash")
);

-- CreateIndex
CREATE INDEX "tokens_de_sessao_usados_sessao_id_usado_em_idx" ON "tokens_de_sessao_usados"("sessao_id", "usado_em");

-- AddForeignKey
ALTER TABLE "tokens_de_sessao_usados" ADD CONSTRAINT "tokens_de_sessao_usados_sessao_id_fkey" FOREIGN KEY ("sessao_id") REFERENCES "sessoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

