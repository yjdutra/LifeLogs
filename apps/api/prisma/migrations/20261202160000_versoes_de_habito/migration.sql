-- CreateTable
CREATE TABLE "versoes_de_habito" (
    "habito_id" UUID NOT NULL,
    "vigente_desde" DATE NOT NULL,
    "meta_diaria" INTEGER NOT NULL,
    "dias_ativos" INTEGER[],
    "arquivado" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "versoes_de_habito_pkey" PRIMARY KEY ("habito_id","vigente_desde")
);

-- AddForeignKey
ALTER TABLE "versoes_de_habito" ADD CONSTRAINT "versoes_de_habito_habito_id_fkey" FOREIGN KEY ("habito_id") REFERENCES "habitos"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- 2ª revisão do qa (2026-12-02): configuração do hábito com vigência. Parte à mão: o
-- Prisma 6 não representa CHECK nem NOT NULL em lista.
-- ---------------------------------------------------------------------------

ALTER TABLE "versoes_de_habito" ALTER COLUMN "dias_ativos" SET NOT NULL;

ALTER TABLE "versoes_de_habito"
  ADD CONSTRAINT "versoes_de_habito_dias_ativos_ck"
    CHECK (cardinality("dias_ativos") > 0 AND "dias_ativos" <@ ARRAY[0,1,2,3,4,5,6]),
  ADD CONSTRAINT "versoes_de_habito_meta_diaria_ck"
    CHECK ("meta_diaria" BETWEEN 1 AND 99);

-- Hábitos que já existem: uma versão no dia local da criação (no fuso do usuário) com a
-- configuração atual e, se arquivado, outra no dia do arquivamento. O histórico de
-- mudanças anteriores não existia; fica a configuração atual para todo o passado.
INSERT INTO "versoes_de_habito" ("habito_id", "vigente_desde", "meta_diaria", "dias_ativos", "arquivado")
SELECT h."id", (h."criado_em" AT TIME ZONE u."fuso")::date, h."meta_diaria", h."dias_ativos", false
FROM "habitos" h JOIN "usuarios" u ON u."id" = h."usuario_id";

INSERT INTO "versoes_de_habito" ("habito_id", "vigente_desde", "meta_diaria", "dias_ativos", "arquivado")
SELECT h."id", (h."arquivado_em" AT TIME ZONE u."fuso")::date, h."meta_diaria", h."dias_ativos", true
FROM "habitos" h JOIN "usuarios" u ON u."id" = h."usuario_id"
WHERE h."arquivado_em" IS NOT NULL
ON CONFLICT ("habito_id", "vigente_desde") DO UPDATE SET "arquivado" = true;
