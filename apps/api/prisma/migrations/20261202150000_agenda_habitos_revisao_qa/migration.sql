-- DropForeignKey
ALTER TABLE "registros_de_pontos" DROP CONSTRAINT "registros_de_pontos_habito_id_fkey";

-- DropForeignKey
ALTER TABLE "registros_de_pontos" DROP CONSTRAINT "registros_de_pontos_registro_de_ocorrencia_id_fkey";

-- DropIndex
DROP INDEX "excecoes_de_ocorrencia_nova_data_idx";

-- DropIndex
DROP INDEX "registros_de_pontos_registro_de_ocorrencia_id_key";

-- DropIndex
DROP INDEX "vinculos_item_id_key";

-- AlterTable
ALTER TABLE "registros_de_pontos" ADD COLUMN     "desfeito_em" TIMESTAMPTZ(3),
ALTER COLUMN "conta_para_ofensiva" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "excecoes_de_ocorrencia_item_id_nova_data_idx" ON "excecoes_de_ocorrencia"("item_id", "nova_data");

-- CreateIndex
CREATE UNIQUE INDEX "registros_de_pontos_registro_de_ocorrencia_id_habito_id_key" ON "registros_de_pontos"("registro_de_ocorrencia_id", "habito_id");

-- CreateIndex
CREATE UNIQUE INDEX "vinculos_item_id_habito_id_key" ON "vinculos"("item_id", "habito_id");

-- AddForeignKey
ALTER TABLE "registros_de_pontos" ADD CONSTRAINT "registros_de_pontos_habito_id_fkey" FOREIGN KEY ("habito_id") REFERENCES "habitos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registros_de_pontos" ADD CONSTRAINT "registros_de_pontos_registro_de_ocorrencia_id_fkey" FOREIGN KEY ("registro_de_ocorrencia_id") REFERENCES "registros_de_ocorrencia"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Revisão do qa (2026-12-02) e regras novas do usuário. Parte à mão: o Prisma 6 não
-- representa CHECK nem NOT NULL em lista; o `migrate diff` não os acusa como drift.
-- ---------------------------------------------------------------------------

-- Listas nunca nulas (o domínio usa [] para "nenhum").
UPDATE "itens_de_agenda" SET "dias_da_semana" = ARRAY[]::INTEGER[] WHERE "dias_da_semana" IS NULL;
UPDATE "habitos" SET "dias_ativos" = ARRAY[0,1,2,3,4,5,6]::INTEGER[] WHERE "dias_ativos" IS NULL;
ALTER TABLE "itens_de_agenda" ALTER COLUMN "dias_da_semana" SET NOT NULL;
ALTER TABLE "habitos" ALTER COLUMN "dias_ativos" SET NOT NULL;

-- A regra nas colunas tem de ser lida de volta (`regraDasColunas`): cada frequência
-- exige os seus campos e só os seus (é a forma que `colunasDaRegra` grava).
ALTER TABLE "itens_de_agenda"
  ADD CONSTRAINT "itens_mensal_dia_ck"
    CHECK (("frequencia" = 'mensal_dia') = ("dia_do_mes" IS NOT NULL)),
  ADD CONSTRAINT "itens_mensal_semana_ck"
    CHECK (
      ("frequencia" = 'mensal_semana' AND "semana_do_mes" IS NOT NULL AND "dia_da_semana_do_mes" IS NOT NULL)
      OR ("frequencia" <> 'mensal_semana' AND "semana_do_mes" IS NULL AND "dia_da_semana_do_mes" IS NULL)
    ),
  ADD CONSTRAINT "itens_semanal_ck"
    CHECK (("frequencia" = 'semanal') = (cardinality("dias_da_semana") > 0)),
  ADD CONSTRAINT "itens_unica_ck"
    CHECK ("frequencia" <> 'unica' OR ("repetir_ate" IS NULL AND "repetir_vezes" IS NULL AND "intervalo" = 1)),
  -- Evento com hora tem duração em minutos; de dia inteiro, não.
  ADD CONSTRAINT "itens_evento_duracao_ck"
    CHECK ("tipo" <> 'evento' OR ("hora_inicio" IS NULL) = ("duracao_minutos" IS NULL)),
  ADD CONSTRAINT "itens_com_hora_um_dia_ck"
    CHECK ("hora_inicio" IS NULL OR "duracao_dias" = 1),
  -- Ocorrência de série: um dia só, até 24 h.
  ADD CONSTRAINT "itens_serie_um_dia_ck"
    CHECK ("frequencia" = 'unica' OR ("duracao_dias" = 1 AND coalesce("duracao_minutos", 0) <= 1440));

-- Exceção: hora e duração novas só valem com a data nova; cancelada não carrega mais nada.
ALTER TABLE "excecoes_de_ocorrencia"
  ADD CONSTRAINT "excecoes_nova_hora_exige_data_ck"
    CHECK ("nova_data" IS NOT NULL OR ("nova_hora_inicio" IS NULL AND "nova_duracao_minutos" IS NULL)),
  ADD CONSTRAINT "excecoes_cancelada_limpa_ck"
    CHECK (NOT "cancelada" OR ("nova_data" IS NULL AND "titulo" IS NULL AND "descricao" IS NULL));

-- Pontos: fácil 1 · média 2 · difícil 3 (os do momento, gravados juntos).
-- Desfeito (soft-delete com o dia congelado): só se contava para a ofensiva (senão o
-- domínio apaga a linha) e já desligado do registro de ocorrência.
ALTER TABLE "registros_de_pontos"
  ADD CONSTRAINT "registros_de_pontos_dificuldade_ck"
    CHECK (
      ("dificuldade" = 'facil' AND "pontos" = 1)
      OR ("dificuldade" = 'media' AND "pontos" = 2)
      OR ("dificuldade" = 'dificil' AND "pontos" = 3)
    ),
  ADD CONSTRAINT "registros_de_pontos_desfeito_ck"
    CHECK ("desfeito_em" IS NULL OR ("conta_para_ofensiva" AND "registro_de_ocorrencia_id" IS NULL));
