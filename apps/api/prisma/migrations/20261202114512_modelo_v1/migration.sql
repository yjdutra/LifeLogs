/*
  Warnings:

  - Added the required column `senha_hash` to the `usuarios` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "plataforma" AS ENUM ('android', 'ios');

-- CreateEnum
CREATE TYPE "tipo_de_item" AS ENUM ('evento', 'atividade');

-- CreateEnum
CREATE TYPE "frequencia" AS ENUM ('unica', 'diaria', 'semanal', 'mensal_dia', 'mensal_semana');

-- CreateEnum
CREATE TYPE "resultado_da_ocorrencia" AS ENUM ('concluida', 'fui', 'nao_fui');

-- CreateEnum
CREATE TYPE "dificuldade" AS ENUM ('facil', 'media', 'dificil');

-- CreateEnum
CREATE TYPE "origem_dos_pontos" AS ENUM ('ocorrencia', 'avulso');

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "atualizado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "nome" TEXT,
ADD COLUMN     "senha_alterada_em" TIMESTAMPTZ(3),
ADD COLUMN     "senha_hash" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "sessoes" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "descricao" TEXT,
    "criada_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_em" TIMESTAMPTZ(3) NOT NULL,
    "ultimo_uso_em" TIMESTAMPTZ(3),
    "revogada_em" TIMESTAMPTZ(3),

    CONSTRAINT "sessoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispositivos_push" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "plataforma" "plataforma" NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dispositivos_push_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projetos" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "arquivado_em" TIMESTAMPTZ(3),
    "criado_por_ia" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "projetos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "etapas" (
    "id" UUID NOT NULL,
    "projeto_id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "arquivada_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "etapas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cards" (
    "id" UUID NOT NULL,
    "etapa_id" UUID NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "ordem" INTEGER NOT NULL,
    "concluido_em" TIMESTAMPTZ(3),
    "arquivado_em" TIMESTAMPTZ(3),
    "criado_por_ia" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "tamanho_bytes" INTEGER NOT NULL,
    "chave" TEXT NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "itens_de_agenda" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "tipo" "tipo_de_item" NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "data" DATE NOT NULL,
    "hora_inicio" INTEGER,
    "duracao_minutos" INTEGER,
    "duracao_dias" INTEGER NOT NULL DEFAULT 1,
    "frequencia" "frequencia" NOT NULL DEFAULT 'unica',
    "intervalo" INTEGER NOT NULL DEFAULT 1,
    "dias_da_semana" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "dia_do_mes" INTEGER,
    "semana_do_mes" INTEGER,
    "dia_da_semana_do_mes" INTEGER,
    "repetir_ate" DATE,
    "repetir_vezes" INTEGER,
    "card_id" UUID,
    "criado_por_ia" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "itens_de_agenda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "excecoes_de_ocorrencia" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "data_original" DATE NOT NULL,
    "cancelada" BOOLEAN NOT NULL DEFAULT false,
    "nova_data" DATE,
    "nova_hora_inicio" INTEGER,
    "nova_duracao_minutos" INTEGER,
    "titulo" TEXT,
    "descricao" TEXT,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "excecoes_de_ocorrencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registros_de_ocorrencia" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "data_ocorrencia" DATE NOT NULL,
    "resultado" "resultado_da_ocorrencia" NOT NULL,
    "registrado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "registrado_por_ia" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "registros_de_ocorrencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "habitos" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "nome" TEXT NOT NULL,
    "icone" TEXT,
    "cor" TEXT,
    "dias_ativos" INTEGER[] DEFAULT ARRAY[0, 1, 2, 3, 4, 5, 6]::INTEGER[],
    "meta_diaria" INTEGER NOT NULL DEFAULT 4,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "arquivado_em" TIMESTAMPTZ(3),
    "criado_por_ia" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "habitos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vinculos" (
    "id" UUID NOT NULL,
    "habito_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "dificuldade" "dificuldade" NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vinculos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registros_de_pontos" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "habito_id" UUID NOT NULL,
    "origem" "origem_dos_pontos" NOT NULL,
    "registro_de_ocorrencia_id" UUID,
    "dificuldade" "dificuldade" NOT NULL,
    "pontos" INTEGER NOT NULL,
    "data" DATE NOT NULL,
    "descricao" TEXT,
    "criado_por_ia" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registros_de_pontos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sessoes_token_hash_key" ON "sessoes"("token_hash");

-- CreateIndex
CREATE INDEX "sessoes_usuario_id_idx" ON "sessoes"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "dispositivos_push_token_key" ON "dispositivos_push"("token");

-- CreateIndex
CREATE INDEX "dispositivos_push_usuario_id_ativo_idx" ON "dispositivos_push"("usuario_id", "ativo");

-- CreateIndex
CREATE INDEX "projetos_usuario_id_arquivado_em_idx" ON "projetos"("usuario_id", "arquivado_em");

-- CreateIndex
CREATE INDEX "etapas_projeto_id_ordem_idx" ON "etapas"("projeto_id", "ordem");

-- CreateIndex
CREATE INDEX "cards_etapa_id_ordem_idx" ON "cards"("etapa_id", "ordem");

-- CreateIndex
CREATE UNIQUE INDEX "documentos_chave_key" ON "documentos"("chave");

-- CreateIndex
CREATE INDEX "documentos_card_id_idx" ON "documentos"("card_id");

-- CreateIndex
CREATE INDEX "itens_de_agenda_usuario_id_data_idx" ON "itens_de_agenda"("usuario_id", "data");

-- CreateIndex
CREATE INDEX "itens_de_agenda_usuario_id_frequencia_repetir_ate_idx" ON "itens_de_agenda"("usuario_id", "frequencia", "repetir_ate");

-- CreateIndex
CREATE INDEX "itens_de_agenda_card_id_idx" ON "itens_de_agenda"("card_id");

-- CreateIndex
CREATE INDEX "excecoes_de_ocorrencia_nova_data_idx" ON "excecoes_de_ocorrencia"("nova_data");

-- CreateIndex
CREATE UNIQUE INDEX "excecoes_de_ocorrencia_item_id_data_original_key" ON "excecoes_de_ocorrencia"("item_id", "data_original");

-- CreateIndex
CREATE UNIQUE INDEX "registros_de_ocorrencia_item_id_data_ocorrencia_key" ON "registros_de_ocorrencia"("item_id", "data_ocorrencia");

-- CreateIndex
CREATE INDEX "habitos_usuario_id_arquivado_em_idx" ON "habitos"("usuario_id", "arquivado_em");

-- CreateIndex
CREATE UNIQUE INDEX "vinculos_item_id_key" ON "vinculos"("item_id");

-- CreateIndex
CREATE INDEX "vinculos_habito_id_idx" ON "vinculos"("habito_id");

-- CreateIndex
CREATE UNIQUE INDEX "registros_de_pontos_registro_de_ocorrencia_id_key" ON "registros_de_pontos"("registro_de_ocorrencia_id");

-- CreateIndex
CREATE INDEX "registros_de_pontos_usuario_id_data_idx" ON "registros_de_pontos"("usuario_id", "data");

-- CreateIndex
CREATE INDEX "registros_de_pontos_habito_id_data_idx" ON "registros_de_pontos"("habito_id", "data");

-- AddForeignKey
ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispositivos_push" ADD CONSTRAINT "dispositivos_push_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projetos" ADD CONSTRAINT "projetos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "etapas" ADD CONSTRAINT "etapas_projeto_id_fkey" FOREIGN KEY ("projeto_id") REFERENCES "projetos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cards" ADD CONSTRAINT "cards_etapa_id_fkey" FOREIGN KEY ("etapa_id") REFERENCES "etapas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_de_agenda" ADD CONSTRAINT "itens_de_agenda_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_de_agenda" ADD CONSTRAINT "itens_de_agenda_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "excecoes_de_ocorrencia" ADD CONSTRAINT "excecoes_de_ocorrencia_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_de_agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registros_de_ocorrencia" ADD CONSTRAINT "registros_de_ocorrencia_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_de_agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "habitos" ADD CONSTRAINT "habitos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vinculos" ADD CONSTRAINT "vinculos_habito_id_fkey" FOREIGN KEY ("habito_id") REFERENCES "habitos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vinculos" ADD CONSTRAINT "vinculos_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_de_agenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registros_de_pontos" ADD CONSTRAINT "registros_de_pontos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registros_de_pontos" ADD CONSTRAINT "registros_de_pontos_habito_id_fkey" FOREIGN KEY ("habito_id") REFERENCES "habitos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registros_de_pontos" ADD CONSTRAINT "registros_de_pontos_registro_de_ocorrencia_id_fkey" FOREIGN KEY ("registro_de_ocorrencia_id") REFERENCES "registros_de_ocorrencia"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Rede de segurança das regras do domínio (src/dominio/). O Prisma 6 não representa
-- CHECK no schema: eles vivem só aqui, e o `migrate diff` não os acusa como drift.
-- ---------------------------------------------------------------------------

-- E-mail já normalizado pelo domínio: o UNIQUE vale sem distinguir maiúsculas.
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_email_normalizado_ck"
  CHECK ("email" = lower(btrim("email")));

-- Documento: até 20 MB (decisão 2026-12-02, regras da v1).
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_tamanho_ck"
  CHECK ("tamanho_bytes" >= 0 AND "tamanho_bytes" <= 20971520);

ALTER TABLE "itens_de_agenda"
  ADD CONSTRAINT "itens_hora_inicio_ck" CHECK ("hora_inicio" BETWEEN 0 AND 1439),
  ADD CONSTRAINT "itens_duracao_minutos_ck" CHECK ("duracao_minutos" >= 1),
  ADD CONSTRAINT "itens_duracao_dias_ck" CHECK ("duracao_dias" >= 1),
  ADD CONSTRAINT "itens_atividade_sem_duracao_ck"
    CHECK ("tipo" = 'evento' OR ("duracao_minutos" IS NULL AND "duracao_dias" = 1)),
  ADD CONSTRAINT "itens_intervalo_ck" CHECK ("intervalo" >= 1),
  ADD CONSTRAINT "itens_dias_da_semana_ck" CHECK ("dias_da_semana" <@ ARRAY[0,1,2,3,4,5,6]),
  ADD CONSTRAINT "itens_dia_do_mes_ck" CHECK ("dia_do_mes" BETWEEN 1 AND 31),
  ADD CONSTRAINT "itens_semana_do_mes_ck" CHECK ("semana_do_mes" IN (-1, 1, 2, 3, 4, 5)),
  ADD CONSTRAINT "itens_dia_da_semana_do_mes_ck" CHECK ("dia_da_semana_do_mes" BETWEEN 0 AND 6),
  ADD CONSTRAINT "itens_fim_da_serie_ck"
    CHECK ("repetir_ate" IS NULL OR "repetir_vezes" IS NULL),
  ADD CONSTRAINT "itens_repetir_vezes_ck" CHECK ("repetir_vezes" >= 1);

ALTER TABLE "excecoes_de_ocorrencia"
  ADD CONSTRAINT "excecoes_nova_hora_inicio_ck" CHECK ("nova_hora_inicio" BETWEEN 0 AND 1439),
  ADD CONSTRAINT "excecoes_nova_duracao_ck" CHECK ("nova_duracao_minutos" >= 1);

ALTER TABLE "habitos"
  ADD CONSTRAINT "habitos_meta_diaria_ck" CHECK ("meta_diaria" >= 1),
  ADD CONSTRAINT "habitos_dias_ativos_ck" CHECK ("dias_ativos" <@ ARRAY[0,1,2,3,4,5,6]);

-- Avulso nunca aponta para ocorrência (a de ocorrência pode ficar nula: item excluído).
ALTER TABLE "registros_de_pontos"
  ADD CONSTRAINT "registros_de_pontos_pontos_ck" CHECK ("pontos" >= 1),
  ADD CONSTRAINT "registros_de_pontos_avulso_ck"
    CHECK ("origem" = 'ocorrencia' OR "registro_de_ocorrencia_id" IS NULL);
