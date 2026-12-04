-- Notificações v1 (decisão 2026-12-04): lembrete por item e dedupe dos envios.
-- Colunas novas são anuláveis ou têm padrão; nenhum dado existente muda.

-- CreateEnum
CREATE TYPE "tipo_de_notificacao" AS ENUM ('lembrete');

-- AlterTable
ALTER TABLE "excecoes_de_ocorrencia" ADD COLUMN     "lembrete_minutos_antes" INTEGER,
ADD COLUMN     "lembrete_proprio" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "itens_de_agenda" ADD COLUMN     "lembrete_minutos_antes" INTEGER;

-- CreateTable
CREATE TABLE "notificacoes_enviadas" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "data_original" DATE NOT NULL,
    "tipo" "tipo_de_notificacao" NOT NULL,
    "enviado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificacoes_enviadas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notificacoes_enviadas_usuario_id_idx" ON "notificacoes_enviadas"("usuario_id");

-- CreateIndex
CREATE INDEX "notificacoes_enviadas_enviado_em_idx" ON "notificacoes_enviadas"("enviado_em");

-- CreateIndex
CREATE UNIQUE INDEX "notificacoes_enviadas_item_id_data_original_tipo_key" ON "notificacoes_enviadas"("item_id", "data_original", "tipo");

-- AddForeignKey
ALTER TABLE "notificacoes_enviadas" ADD CONSTRAINT "notificacoes_enviadas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacoes_enviadas" ADD CONSTRAINT "notificacoes_enviadas_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_de_agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Parte à mão: o Prisma 6 não representa CHECK; o `migrate diff` não os acusa como drift.
-- ---------------------------------------------------------------------------

-- Lembrete: 0 (na hora) a 1440 minutos antes, só em item com hora.
ALTER TABLE "itens_de_agenda"
  ADD CONSTRAINT "itens_lembrete_faixa_ck" CHECK ("lembrete_minutos_antes" BETWEEN 0 AND 1440),
  ADD CONSTRAINT "itens_lembrete_exige_hora_ck"
    CHECK ("lembrete_minutos_antes" IS NULL OR "hora_inicio" IS NOT NULL);

-- Lembrete próprio da ocorrência ("só esta"): minutos só com a marca; cancelada não tem.
ALTER TABLE "excecoes_de_ocorrencia"
  ADD CONSTRAINT "excecoes_lembrete_faixa_ck" CHECK ("lembrete_minutos_antes" BETWEEN 0 AND 1440),
  ADD CONSTRAINT "excecoes_lembrete_proprio_ck"
    CHECK ("lembrete_proprio" OR "lembrete_minutos_antes" IS NULL),
  ADD CONSTRAINT "excecoes_cancelada_sem_lembrete_ck"
    CHECK (NOT "cancelada" OR NOT "lembrete_proprio");
