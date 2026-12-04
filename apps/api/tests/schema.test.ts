import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma.js";

/**
 * A rede de segurança do banco (CHECKs das migrações, que o Prisma não representa no
 * schema), as unicidades e o que cada cascata leva junto.
 * Tudo sob um usuário descartável, apagado no fim (cascata).
 */

const dia = (d: string) => new Date(`${d}T00:00:00Z`);
let usuarioId = "";
let habitoId = "";

beforeAll(async () => {
  const u = await prisma.usuario.create({
    data: { email: `qa-${randomUUID()}@exemplo.com`, senhaHash: "x" },
  });
  usuarioId = u.id;
  habitoId = (await prisma.habito.create({ data: { usuarioId, nome: "Leitura" } })).id;
});

afterAll(async () => {
  await prisma.usuario.deleteMany({ where: { id: usuarioId } });
  await prisma.$disconnect();
});

const novoItem = (extra: Record<string, unknown> = {}) =>
  prisma.itemDeAgenda.create({
    data: { usuarioId, tipo: "evento", titulo: "Aula", data: dia("2026-12-01"), horaInicio: 480, duracaoMinutos: 60, ...extra },
  });

/** Pontos de ocorrência ligados a `registroId` (média = 2). */
const novosPontos = (registroId: string | null, extra: Record<string, unknown> = {}) =>
  prisma.registroDePontos.create({
    data: {
      usuarioId,
      habitoId,
      origem: "ocorrencia",
      registroDeOcorrenciaId: registroId,
      dificuldade: "media",
      pontos: 2,
      data: dia("2026-12-01"),
      contaParaOfensiva: true,
      ...extra,
    },
  });

describe("CHECKs do domínio no banco", () => {
  it("recusa e-mail fora da forma normalizada", async () => {
    await expect(
      prisma.usuario.create({ data: { email: `QA-${randomUUID()}@Exemplo.com`, senhaHash: "x" } }),
    ).rejects.toThrow(/usuarios_email_normalizado_ck/);
  });

  it("item: hora, duração, atividade sem duração, intervalo, dias, semana do mês, fim único", async () => {
    const casos: [Record<string, unknown>, RegExp][] = [
      [{ horaInicio: 1440 }, /itens_hora_inicio_ck/],
      [{ duracaoMinutos: 0 }, /itens_duracao_minutos_ck/],
      [{ tipo: "atividade", duracaoMinutos: 30 }, /itens_atividade_sem_duracao_ck/],
      [{ frequencia: "diaria", intervalo: 0 }, /itens_intervalo_ck/],
      [{ frequencia: "semanal", diasDaSemana: [1, 7] }, /itens_dias_da_semana_ck/],
      [{ frequencia: "mensalSemana", semanaDoMes: 0, diaDaSemanaDoMes: 2 }, /itens_semana_do_mes_ck/],
      [{ frequencia: "mensalDia", diaDoMes: 32 }, /itens_dia_do_mes_ck/],
      [{ frequencia: "diaria", repetirAte: dia("2027-01-01"), repetirVezes: 3 }, /itens_fim_da_serie_ck/],
      [{ frequencia: "diaria", repetirVezes: 0 }, /itens_repetir_vezes_ck/],
    ];
    for (const [extra, erro] of casos) await expect(novoItem(extra), JSON.stringify(extra)).rejects.toThrow(erro);
  });

  it("item: cada frequência exige os seus campos e só os seus (a leitura da série não quebra)", async () => {
    const casos: [Record<string, unknown>, RegExp][] = [
      // Achados do qa: a linha incoerente fazia `regraDasColunas` lançar na leitura.
      [{ frequencia: "mensalDia" }, /itens_mensal_dia_ck/],
      [{ frequencia: "mensalSemana", diaDaSemanaDoMes: 2 }, /itens_mensal_semana_ck/],
      [{ frequencia: "semanal" }, /itens_semanal_ck/],
      [{ frequencia: "diaria", diaDoMes: 3 }, /itens_mensal_dia_ck/],
      [{ frequencia: "diaria", diasDaSemana: [1] }, /itens_semanal_ck/],
      [{ repetirVezes: 3 }, /itens_unica_ck/],
      [{ repetirAte: dia("2027-01-01") }, /itens_unica_ck/],
      [{ intervalo: 2 }, /itens_unica_ck/],
      // Evento com hora exige duração; de dia inteiro, não tem.
      [{ duracaoMinutos: null }, /itens_evento_duracao_ck/],
      [{ horaInicio: null }, /itens_evento_duracao_ck/],
      [{ duracaoDias: 2 }, /itens_com_hora_um_dia_ck/],
      [{ frequencia: "diaria", duracaoMinutos: 1441 }, /itens_serie_um_dia_ck/],
    ];
    for (const [extra, erro] of casos) await expect(novoItem(extra), JSON.stringify(extra)).rejects.toThrow(erro);
    // As formas válidas passam.
    await novoItem({ frequencia: "mensalDia", diaDoMes: 31 });
    await novoItem({ frequencia: "mensalSemana", semanaDoMes: -1, diaDaSemanaDoMes: 5 });
    await novoItem({ frequencia: "semanal", diasDaSemana: [1, 3] });
    await novoItem({ horaInicio: null, duracaoMinutos: null, duracaoDias: 3 });
  });

  it("listas nunca nulas (dias da semana e dias ativos)", async () => {
    const item = await novoItem();
    await expect(
      prisma.$executeRaw`UPDATE itens_de_agenda SET dias_da_semana = NULL WHERE id = ${item.id}::uuid`,
    ).rejects.toThrow(/23502/); // not_null_violation
    await expect(
      prisma.$executeRaw`UPDATE habitos SET dias_ativos = NULL WHERE id = ${habitoId}::uuid`,
    ).rejects.toThrow(/23502/);
  });

  it("exceção: hora nova só com data nova; cancelada não carrega mais nada", async () => {
    const item = await novoItem({ frequencia: "diaria" });
    const base = { itemId: item.id, dataOriginal: dia("2026-12-02") };
    await expect(prisma.excecaoDeOcorrencia.create({ data: { ...base, novaHoraInicio: 600 } })).rejects.toThrow(
      /excecoes_nova_hora_exige_data_ck/,
    );
    await expect(prisma.excecaoDeOcorrencia.create({ data: { ...base, novaDuracaoMinutos: 30 } })).rejects.toThrow(
      /excecoes_nova_hora_exige_data_ck/,
    );
    await expect(
      prisma.excecaoDeOcorrencia.create({ data: { ...base, cancelada: true, titulo: "X" } }),
    ).rejects.toThrow(/excecoes_cancelada_limpa_ck/);
  });

  it("hábito: meta ≥ 1 e dias ativos de 0 a 6", async () => {
    await expect(prisma.habito.create({ data: { usuarioId, nome: "X", metaDiaria: 0 } })).rejects.toThrow(
      /habitos_meta_diaria_ck/,
    );
    await expect(prisma.habito.create({ data: { usuarioId, nome: "X", diasAtivos: [7] } })).rejects.toThrow(
      /habitos_dias_ativos_ck/,
    );
  });

  it("versão do hábito: meta 1–99, dias ativos não vazios de 0 a 6, uma por dia, some com o hábito", async () => {
    const h = await prisma.habito.create({ data: { usuarioId, nome: "Versionado" } });
    const base = { habitoId: h.id, vigenteDesde: dia("2026-11-01"), metaDiaria: 4, diasAtivos: [1, 3] };
    await prisma.versaoDoHabito.create({ data: base });
    await expect(prisma.versaoDoHabito.create({ data: { ...base, arquivado: true } })).rejects.toThrow(/Unique constraint/);
    const outroDia = { ...base, vigenteDesde: dia("2026-11-02") };
    for (const metaDiaria of [0, 100]) {
      await expect(prisma.versaoDoHabito.create({ data: { ...outroDia, metaDiaria } })).rejects.toThrow(
        /versoes_de_habito_meta_diaria_ck/,
      );
    }
    for (const diasAtivos of [[], [7]]) {
      await expect(prisma.versaoDoHabito.create({ data: { ...outroDia, diasAtivos } })).rejects.toThrow(
        /versoes_de_habito_dias_ativos_ck/,
      );
    }
    await prisma.habito.delete({ where: { id: h.id } });
    expect(await prisma.versaoDoHabito.count({ where: { habitoId: h.id } })).toBe(0);
  });

  it("pontos: valor da dificuldade (1/2/3), e avulso nunca aponta para ocorrência", async () => {
    const base = { usuarioId, habitoId, origem: "avulso" as const, data: dia("2026-12-01"), contaParaOfensiva: true };
    for (const [dificuldade, pontos] of [["facil", 0], ["facil", 2], ["media", 3], ["dificil", 1]] as const) {
      await expect(
        prisma.registroDePontos.create({ data: { ...base, dificuldade, pontos } }),
        `${dificuldade}=${pontos}`,
      ).rejects.toThrow(/registros_de_pontos_dificuldade_ck/);
    }
    const item = await novoItem();
    const reg = await prisma.registroDeOcorrencia.create({
      data: { itemId: item.id, dataOcorrencia: dia("2026-12-01"), resultado: "fui" },
    });
    await expect(
      prisma.registroDePontos.create({
        data: { ...base, dificuldade: "facil", pontos: 1, registroDeOcorrenciaId: reg.id },
      }),
    ).rejects.toThrow(/registros_de_pontos_avulso_ck/);
  });

  it("pontos: conta_para_ofensiva sem padrão (quem grava decide)", async () => {
    await expect(
      prisma.$executeRaw`INSERT INTO registros_de_pontos (id, usuario_id, habito_id, origem, dificuldade, pontos, data)
        VALUES (gen_random_uuid(), ${usuarioId}::uuid, ${habitoId}::uuid, 'avulso', 'facil', 1, '2026-12-01')`,
    ).rejects.toThrow(/23502/); // conta_para_ofensiva sem valor
  });

  it("pontos desfeitos: só se contavam para a ofensiva e já desligados do registro", async () => {
    const item = await novoItem();
    const reg = await prisma.registroDeOcorrencia.create({
      data: { itemId: item.id, dataOcorrencia: dia("2026-12-01"), resultado: "fui" },
    });
    await expect(novosPontos(reg.id, { desfeitoEm: new Date() })).rejects.toThrow(/registros_de_pontos_desfeito_ck/);
    await expect(novosPontos(null, { desfeitoEm: new Date(), contaParaOfensiva: false })).rejects.toThrow(
      /registros_de_pontos_desfeito_ck/,
    );
    await novosPontos(null, { desfeitoEm: new Date() });
  });
});

describe("CHECKs novos: os lados que faltavam (qa, 2ª rodada)", () => {
  it("item: mensal por semana exige os DOIS campos; outra frequência não carrega nenhum", async () => {
    const casos: [Record<string, unknown>, RegExp][] = [
      [{ frequencia: "mensalSemana", semanaDoMes: 2 }, /itens_mensal_semana_ck/],
      [{ frequencia: "diaria", semanaDoMes: 2, diaDaSemanaDoMes: 3 }, /itens_mensal_semana_ck/],
      [{ frequencia: "mensalDia", diaDoMes: 3, semanaDoMes: 2 }, /itens_mensal_semana_ck/],
      [{ frequencia: "semanal", diasDaSemana: [1], diaDoMes: 3 }, /itens_mensal_dia_ck/],
      // Série de dia inteiro ocupa um dia só.
      [{ frequencia: "diaria", horaInicio: null, duracaoMinutos: null, duracaoDias: 2 }, /itens_serie_um_dia_ck/],
    ];
    for (const [extra, erro] of casos) await expect(novoItem(extra), JSON.stringify(extra)).rejects.toThrow(erro);
    // Atividade com hora e sem duração, e série de dia inteiro de 1 dia, passam.
    await novoItem({ tipo: "atividade", duracaoMinutos: null });
    await novoItem({ frequencia: "diaria", horaInicio: null, duracaoMinutos: null });
    await novoItem({ frequencia: "diaria", duracaoMinutos: 1440 });
  });

  it("toda regra que o domínio grava (colunasDaRegra) passa nos CHECKs e volta igual", async () => {
    const { colunasDaRegra, regraDasColunas, regrasIguais } = await import("../src/dominio/agenda/index.js");
    const { aleatorio, regraAleatoria } = await import("./dominio/gerador.js");
    const r = aleatorio(55);
    const ids: string[] = [];
    const regras = Array.from({ length: 60 }, () => regraAleatoria(r).regra);
    for (const regra of [null, ...regras]) {
      const c = colunasDaRegra(regra);
      const criado = await novoItem({ ...c, repetirAte: c.repetirAte ? dia(c.repetirAte) : null });
      ids.push(criado.id);
      const lido = await prisma.itemDeAgenda.findUniqueOrThrow({ where: { id: criado.id } });
      const volta = regraDasColunas({
        frequencia: lido.frequencia,
        intervalo: lido.intervalo,
        diasDaSemana: lido.diasDaSemana,
        diaDoMes: lido.diaDoMes,
        semanaDoMes: lido.semanaDoMes,
        diaDaSemanaDoMes: lido.diaDaSemanaDoMes,
        repetirAte: lido.repetirAte ? lido.repetirAte.toISOString().slice(0, 10) : null,
        repetirVezes: lido.repetirVezes,
      });
      expect(regrasIguais(volta, regra), JSON.stringify(regra)).toBe(true);
    }
    await prisma.itemDeAgenda.deleteMany({ where: { id: { in: ids } } });
  });

  it("exceção cancelada não carrega data nova nem descrição; movida com hora passa", async () => {
    const item = await novoItem({ frequencia: "diaria" });
    const base = { itemId: item.id, dataOriginal: dia("2026-12-04") };
    await expect(
      prisma.excecaoDeOcorrencia.create({ data: { ...base, cancelada: true, novaData: dia("2026-12-05") } }),
    ).rejects.toThrow(/excecoes_cancelada_limpa_ck/);
    await expect(
      prisma.excecaoDeOcorrencia.create({ data: { ...base, cancelada: true, descricao: "x" } }),
    ).rejects.toThrow(/excecoes_cancelada_limpa_ck/);
    await prisma.excecaoDeOcorrencia.create({
      data: { ...base, novaData: dia("2026-12-05"), novaHoraInicio: 600, novaDuracaoMinutos: 30 },
    });
  });

  it("lembrete (2026-12-04): 0–1440, só com hora; o próprio da exceção só com a marca e nunca em cancelada", async () => {
    await expect(novoItem({ lembreteMinutosAntes: 1441 })).rejects.toThrow(/itens_lembrete_faixa_ck/);
    await expect(novoItem({ lembreteMinutosAntes: -1 })).rejects.toThrow(/itens_lembrete_faixa_ck/);
    await expect(novoItem({ horaInicio: null, duracaoMinutos: null, lembreteMinutosAntes: 10 })).rejects.toThrow(
      /itens_lembrete_exige_hora_ck/,
    );
    const item = await novoItem({ frequencia: "diaria", lembreteMinutosAntes: 0 });
    await novoItem({ lembreteMinutosAntes: 1440 });

    const base = { itemId: item.id, dataOriginal: dia("2026-12-06") };
    await expect(
      prisma.excecaoDeOcorrencia.create({ data: { ...base, lembreteProprio: true, lembreteMinutosAntes: 2000 } }),
    ).rejects.toThrow(/excecoes_lembrete_faixa_ck/);
    await expect(
      prisma.excecaoDeOcorrencia.create({ data: { ...base, lembreteMinutosAntes: 10 } }),
    ).rejects.toThrow(/excecoes_lembrete_proprio_ck/);
    await expect(
      prisma.excecaoDeOcorrencia.create({ data: { ...base, cancelada: true, lembreteProprio: true } }),
    ).rejects.toThrow(/excecoes_cancelada_sem_lembrete_ck/);
    // Próprio "sem lembrete" (minutos nulos) é válido.
    await prisma.excecaoDeOcorrencia.create({ data: { ...base, lembreteProprio: true, lembreteMinutosAntes: null } });
  });

  it("desfeito pela UPDATE: marcar sem desligar é recusado; desfeita não volta a 'não conta'", async () => {
    const item = await novoItem();
    const reg = await prisma.registroDeOcorrencia.create({
      data: { itemId: item.id, dataOcorrencia: dia("2026-12-01"), resultado: "fui" },
    });
    const p = await novosPontos(reg.id);
    // Ordem errada (marcar antes de desligar) é pega pelo banco.
    await expect(prisma.registroDePontos.update({ where: { id: p.id }, data: { desfeitoEm: new Date() } })).rejects.toThrow(
      /registros_de_pontos_desfeito_ck/,
    );
    await prisma.registroDePontos.update({ where: { id: p.id }, data: { registroDeOcorrenciaId: null, desfeitoEm: new Date() } });
    await expect(
      prisma.registroDePontos.update({ where: { id: p.id }, data: { contaParaOfensiva: false } }),
    ).rejects.toThrow(/registros_de_pontos_desfeito_ck/);
  });

  it("várias linhas desfeitas ou avulsas do mesmo hábito convivem (NULL não colide no unique)", async () => {
    await novosPontos(null, { desfeitoEm: new Date() });
    await novosPontos(null, { desfeitoEm: new Date() });
    await novosPontos(null, { origem: "avulso" });
    await novosPontos(null, { origem: "avulso" });
  });
});

describe("unicidades", () => {
  it("um registro por ocorrência, uma exceção por data original", async () => {
    const item = await novoItem({ frequencia: "diaria" });
    const ocorrencia = { itemId: item.id, dataOcorrencia: dia("2026-12-02") };
    await prisma.registroDeOcorrencia.create({ data: { ...ocorrencia, resultado: "fui" } });
    await expect(prisma.registroDeOcorrencia.create({ data: { ...ocorrencia, resultado: "naoFui" } })).rejects.toThrow(
      /Unique constraint/,
    );
    await prisma.excecaoDeOcorrencia.create({ data: { itemId: item.id, dataOriginal: dia("2026-12-03"), cancelada: true } });
    await expect(
      prisma.excecaoDeOcorrencia.create({ data: { itemId: item.id, dataOriginal: dia("2026-12-03"), titulo: "X" } }),
    ).rejects.toThrow(/Unique constraint/);
  });

  it("vários hábitos por item, cada um uma vez; uma linha de pontos por hábito e registro (regra A)", async () => {
    const item = await novoItem({ frequencia: "diaria" });
    const outro = await prisma.habito.create({ data: { usuarioId, nome: "Outro" } });
    await prisma.vinculo.create({ data: { habitoId, itemId: item.id, dificuldade: "media" } });
    await prisma.vinculo.create({ data: { habitoId: outro.id, itemId: item.id, dificuldade: "facil" } });
    await expect(
      prisma.vinculo.create({ data: { habitoId, itemId: item.id, dificuldade: "dificil" } }),
    ).rejects.toThrow(/Unique constraint/);

    const reg = await prisma.registroDeOcorrencia.create({
      data: { itemId: item.id, dataOcorrencia: dia("2026-12-01"), resultado: "fui" },
    });
    await novosPontos(reg.id);
    await novosPontos(reg.id, { habitoId: outro.id, dificuldade: "facil", pontos: 1 });
    await expect(novosPontos(reg.id)).rejects.toThrow(/Unique constraint/);
  });
});

describe("notificações enviadas (dedupe dos lembretes)", () => {
  it("uma por item + data original + tipo; some com o item", async () => {
    const item = await novoItem();
    const linha = { usuarioId, itemId: item.id, dataOriginal: dia("2026-12-01"), tipo: "lembrete" as const };
    await prisma.notificacaoEnviada.create({ data: linha });
    await expect(prisma.notificacaoEnviada.create({ data: linha })).rejects.toThrow(/Unique constraint/);
    expect(await prisma.notificacaoEnviada.createMany({ data: [linha], skipDuplicates: true })).toEqual({ count: 0 });
    await prisma.notificacaoEnviada.create({ data: { ...linha, dataOriginal: dia("2026-12-02") } });
    await prisma.itemDeAgenda.delete({ where: { id: item.id } });
    expect(await prisma.notificacaoEnviada.count({ where: { itemId: item.id } })).toBe(0);
  });
});

describe("cascatas", () => {
  async function itemComPontos() {
    const item = await novoItem({ frequencia: "diaria" });
    await prisma.vinculo.create({ data: { habitoId, itemId: item.id, dificuldade: "media" } });
    await prisma.excecaoDeOcorrencia.create({ data: { itemId: item.id, dataOriginal: dia("2026-12-05"), cancelada: true } });
    const reg = await prisma.registroDeOcorrencia.create({
      data: { itemId: item.id, dataOcorrencia: dia("2026-12-01"), resultado: "fui" },
    });
    const pontos = await novosPontos(reg.id);
    return { item, reg, pontos };
  }

  it("desfazer (apagar o registro) leva os pontos junto: nada fica órfão (achado 6)", async () => {
    const { reg, pontos } = await itemComPontos();
    await prisma.registroDeOcorrencia.delete({ where: { id: reg.id } });
    expect(await prisma.registroDePontos.findUnique({ where: { id: pontos.id } })).toBeNull();
  });

  it("desfazer com o dia congelado: o domínio desliga e marca antes, e a linha fica fora do histórico", async () => {
    const { reg, pontos } = await itemComPontos();
    await prisma.registroDePontos.update({
      where: { id: pontos.id },
      data: { registroDeOcorrenciaId: null, desfeitoEm: new Date() },
    });
    await prisma.registroDeOcorrencia.delete({ where: { id: reg.id } });
    expect(await prisma.registroDePontos.findUnique({ where: { id: pontos.id } })).toMatchObject({
      contaParaOfensiva: true,
      desfeitoEm: expect.any(Date),
    });
  });

  it("excluir o item leva exceções, registros e vínculos; os pontos ficam se o domínio os desligou antes", async () => {
    const { item, pontos } = await itemComPontos();
    await prisma.registroDePontos.updateMany({
      where: { registroDeOcorrencia: { itemId: item.id } },
      data: { registroDeOcorrenciaId: null },
    });
    await prisma.itemDeAgenda.delete({ where: { id: item.id } });
    expect(await prisma.excecaoDeOcorrencia.count({ where: { itemId: item.id } })).toBe(0);
    expect(await prisma.registroDeOcorrencia.count({ where: { itemId: item.id } })).toBe(0);
    expect(await prisma.vinculo.count({ where: { itemId: item.id } })).toBe(0);
    expect(await prisma.registroDePontos.findUnique({ where: { id: pontos.id } })).toMatchObject({
      registroDeOcorrenciaId: null,
      desfeitoEm: null,
      pontos: 2,
    });
  });

  it("excluir o item SEM desligar os pontos os apaga (por isso o domínio desliga antes)", async () => {
    const { item, pontos } = await itemComPontos();
    await prisma.itemDeAgenda.delete({ where: { id: item.id } });
    expect(await prisma.registroDePontos.findUnique({ where: { id: pontos.id } })).toBeNull();
  });

  it("excluir hábito com histórico de pontos é recusado (RESTRICT; arquivar é o caminho)", async () => {
    const h = await prisma.habito.create({ data: { usuarioId, nome: "Temporário" } });
    await prisma.registroDePontos.create({
      data: { usuarioId, habitoId: h.id, origem: "avulso", dificuldade: "facil", pontos: 1, data: dia("2026-12-01"), contaParaOfensiva: true },
    });
    await expect(prisma.habito.delete({ where: { id: h.id } })).rejects.toThrow(/Foreign key constraint/);
    expect(await prisma.registroDePontos.count({ where: { habitoId: h.id } })).toBe(1);
  });

  it("excluir o usuário ainda leva tudo, hábitos com pontos inclusive", async () => {
    const u = await prisma.usuario.create({ data: { email: `qa-${randomUUID()}@exemplo.com`, senhaHash: "x" } });
    const h = await prisma.habito.create({ data: { usuarioId: u.id, nome: "Leitura" } });
    await prisma.registroDePontos.create({
      data: { usuarioId: u.id, habitoId: h.id, origem: "avulso", dificuldade: "facil", pontos: 1, data: dia("2026-12-01"), contaParaOfensiva: true },
    });
    await prisma.usuario.delete({ where: { id: u.id } });
    expect(await prisma.habito.count({ where: { usuarioId: u.id } })).toBe(0);
    expect(await prisma.registroDePontos.count({ where: { usuarioId: u.id } })).toBe(0);
  });
});
