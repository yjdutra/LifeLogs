import { dadosDeExemplo } from "@/dados/exemplo";

import {
  estadoDoItem,
  estadoInicial,
  mascararHora,
  paraMinutos,
  pedidoDeCriacao,
  pedidoDeEdicao,
  temHora,
  validar,
} from "../item";
import { regraDoAtalho } from "../repeticao";

const HOJE = "2026-12-02";
const novo = (tipo?: "atividade" | "evento" | "avulso") =>
  estadoInicial({ data: HOJE, agoraMinutos: 14 * 60 + 10, tipo });

describe("hora", () => {
  it.each([
    ["8", 480],
    ["08:30", 510],
    ["8:30", 510],
    ["830", 510],
    ["0830", 510],
    ["23:59", 1439],
    ["24:00", null],
    ["12:60", null],
    ["", null],
    ["ab", null],
  ])("%s → %s", (t, m) => expect(paraMinutos(t)).toBe(m));

  it("a máscara põe os dois-pontos enquanto digita", () => {
    expect(mascararHora("8")).toBe("8");
    expect(mascararHora("830")).toBe("8:30");
    expect(mascararHora("0830")).toBe("08:30");
    expect(mascararHora("08:301")).toBe("08:30");
  });
});

describe("validação", () => {
  it("título é obrigatório (o resto tem padrão)", () => {
    expect(validar(novo())).toEqual({ titulo: "Dê um título" });
    expect(validar({ ...novo(), titulo: "   " })).toEqual({ titulo: "Dê um título" });
    expect(validar({ ...novo(), titulo: "Duolingo" })).toEqual({});
  });

  it("atividade: hora é opcional, mas se vier tem de ser válida", () => {
    expect(validar({ ...novo(), titulo: "x", hora: "25:00" })).toEqual({ hora: "Hora inválida (ex.: 08:30)" });
    expect(validar({ ...novo(), titulo: "x", hora: "07:15" })).toEqual({});
  });

  it("evento: início e fim válidos, fim depois do início; dia inteiro dispensa os dois", () => {
    const ev = { ...novo("evento"), titulo: "Mentoria" };
    expect(ev.inicio).toBe("15:00"); // próxima hora cheia depois de 14:10
    expect(ev.fim).toBe("16:00");
    expect(validar(ev)).toEqual({});
    expect(validar({ ...ev, fim: "14:00" })).toEqual({ fim: "O fim precisa ser depois do início" });
    expect(validar({ ...ev, fim: "15:00" })).toEqual({ fim: "O fim precisa ser depois do início" });
    expect(validar({ ...ev, inicio: "9:7" })).toMatchObject({ inicio: "Hora inválida" });
    expect(validar({ ...ev, inicio: "", fim: "", diaInteiro: true })).toEqual({});
  });

  it("regra com fim antes da data do item é recusada", () => {
    const e = { ...novo(), titulo: "x", regra: regraDoAtalho("diario", HOJE, { tipo: "ate", data: "2026-11-30" }) };
    expect(validar(e)).toEqual({ regra: "O fim da repetição é antes do início" });
  });

  it("avulso só pede o hábito (sem título)", () => {
    expect(validar(novo("avulso"))).toEqual({ habitoAvulso: "Escolha o hábito" });
    expect(validar({ ...novo("avulso"), habitoAvulso: "h-saude" })).toEqual({});
  });
});

describe("pedido para a API", () => {
  it("Enter com só o título: atividade de hoje, sem hora, sem repetição e sem lembrete", () => {
    expect(pedidoDeCriacao({ ...novo(), titulo: "  Comprar pão " })).toEqual({
      type: "activity",
      title: "Comprar pão",
      description: "",
      date: HOJE,
      startTime: null,
      durationMinutes: null,
      durationDays: 1,
      recurrence: null,
      links: [],
      cardId: null,
      reminderMinutesBefore: null,
    });
  });

  it("atividade com hora vai como HH:MM", () => {
    expect(pedidoDeCriacao({ ...novo(), titulo: "Duolingo", hora: "8:5" })).toMatchObject({ startTime: null });
    expect(pedidoDeCriacao({ ...novo(), titulo: "Duolingo", hora: "830" })).toMatchObject({ startTime: "08:30" });
  });

  it("evento com hora: início, duração e hábitos com dificuldade", () => {
    const p = pedidoDeCriacao({
      ...novo("evento"),
      titulo: "Academia",
      inicio: "18:00",
      fim: "19:30",
      regra: regraDoAtalho("semanal", HOJE),
      vinculos: [
        { habitoId: "h-saude", dificuldade: "dificil" },
        { habitoId: "h-ingles", dificuldade: "facil" },
      ],
    });
    expect(p).toEqual({
      type: "event",
      title: "Academia",
      description: "",
      date: HOJE,
      startTime: "18:00",
      durationMinutes: 90,
      durationDays: 1,
      recurrence: { frequency: "weekly", interval: 1, weekdays: [3], end: { type: "never" } },
      links: [
        { habitId: "h-saude", difficulty: "hard" },
        { habitId: "h-ingles", difficulty: "easy" },
      ],
      cardId: null,
      reminderMinutesBefore: null,
    });
  });

  it("evento de dia inteiro: sem hora, 1 dia", () => {
    const p = pedidoDeCriacao({ ...novo("evento"), titulo: "Feriado", diaInteiro: true });
    expect(p).toMatchObject({ startTime: null, durationMinutes: null, durationDays: 1 });
  });

  it("o Avisar só aparece com hora", () => {
    expect(temHora(novo())).toBe(false);
    expect(temHora({ ...novo(), hora: "08:00" })).toBe(true);
    expect(temHora(novo("evento"))).toBe(true);
    expect(temHora({ ...novo("evento"), diaInteiro: true })).toBe(false);
  });

  describe("Avisar (reminderMinutesBefore)", () => {
    const comHora = { ...novo(), titulo: "Duolingo", hora: "08:00" };

    it("começa desligado: null na criação", () => {
      expect(novo().lembrete).toBeNull();
      expect(pedidoDeCriacao(comHora).reminderMinutesBefore).toBeNull();
    });

    it("ligado: os minutos escolhidos (0 = na hora), em atividade e evento", () => {
      expect(pedidoDeCriacao({ ...comHora, lembrete: 10 }).reminderMinutesBefore).toBe(10);
      expect(pedidoDeCriacao({ ...comHora, lembrete: 0 }).reminderMinutesBefore).toBe(0);
      expect(pedidoDeCriacao({ ...novo("evento"), titulo: "Aula", lembrete: 30 }).reminderMinutesBefore).toBe(30);
    });

    it("sem hora vai null mesmo com o Avisar ligado (a API recusaria)", () => {
      expect(pedidoDeCriacao({ ...novo(), titulo: "x", lembrete: 10 }).reminderMinutesBefore).toBeNull();
      const diaInteiro = { ...novo("evento"), titulo: "Feriado", diaInteiro: true, lembrete: 10 };
      expect(pedidoDeCriacao(diaInteiro).reminderMinutesBefore).toBeNull();
    });

    describe("na edição", () => {
      const duolingo = dadosDeExemplo.itens.find((i) => i.id === "i-duolingo")!;
      const serie = { data: HOJE, dataOriginal: HOJE, serie: true };
      const semAviso = estadoDoItem({ ...duolingo, lembrete: null }, HOJE, 0);
      const comAviso = estadoDoItem({ ...duolingo, lembrete: 15 }, HOJE, 0);

      it("abre com o lembrete do item", () => {
        expect(semAviso.lembrete).toBeNull();
        expect(comAviso.lembrete).toBe(15);
      });

      it("ligar manda os minutos, com o escopo da série como os outros campos", () => {
        const r = pedidoDeEdicao({ ...semAviso, lembrete: 10 }, semAviso, serie, "this");
        expect(r.pedido).toEqual({ reminderMinutesBefore: 10, occurrenceDate: HOJE, scope: "this" });
        const todas = pedidoDeEdicao({ ...semAviso, lembrete: 0 }, semAviso, serie, "all");
        expect(todas.pedido).toEqual({ reminderMinutesBefore: 0, occurrenceDate: HOJE, scope: "all" });
      });

      it("desligar manda null; não mexer não manda nada", () => {
        const r = pedidoDeEdicao({ ...comAviso, lembrete: null }, comAviso, serie, "following");
        expect(r.pedido).toEqual({ reminderMinutesBefore: null, occurrenceDate: HOJE, scope: "following" });
        const titulo = pedidoDeEdicao({ ...comAviso, titulo: "Duo" }, comAviso, serie, "this");
        expect(titulo.pedido).not.toHaveProperty("reminderMinutesBefore");
      });

      it("tirar a hora de um item com lembrete manda null junto", () => {
        const r = pedidoDeEdicao({ ...comAviso, hora: "" }, comAviso, serie, "this");
        expect(r.pedido).toMatchObject({ startTime: null, reminderMinutesBefore: null });
      });
    });
  });

  describe("edição", () => {
    const duolingo = dadosDeExemplo.itens.find((i) => i.id === "i-duolingo")!;
    const inicial = estadoDoItem(duolingo, HOJE, 0);
    const serie = { data: HOJE, dataOriginal: HOJE, serie: true };

    it("abre com os dados do item", () => {
      expect(inicial).toMatchObject({ tipo: "atividade", titulo: "Duolingo", hora: "08:00", regra: duolingo.regra });
    });

    it("série: leva a ocorrência e o escopo, e SÓ o que mudou (horário intacto não divide a série)", () => {
      const r = pedidoDeEdicao({ ...inicial, titulo: "Duolingo 15 min" }, inicial, serie, "all");
      expect(r.pedido).toEqual({ title: "Duolingo 15 min", occurrenceDate: HOJE, scope: "all" });
      expect(r.links).toEqual([{ habitId: "h-ingles", difficulty: "easy" }]);
      expect(r).not.toHaveProperty("converterPara");
    });

    it("série: regra nova vai em following/all, nunca em Só esta", () => {
      const diasUteis = { ...inicial, regra: regraDoAtalho("diasUteis", HOJE) };
      expect(pedidoDeEdicao(diasUteis, inicial, serie, "following").pedido).toMatchObject({
        scope: "following",
        recurrence: { frequency: "weekly", weekdays: [1, 2, 3, 4, 5] },
      });
      expect(pedidoDeEdicao(diasUteis, inicial, serie, "this").pedido).not.toHaveProperty("recurrence");
    });

    it("mudar data e hora manda os dois; trocar o tipo vira conversão", () => {
      const r = pedidoDeEdicao({ ...inicial, data: "2026-12-04", hora: "09:00" }, inicial, serie, "this");
      expect(r.pedido).toMatchObject({ date: "2026-12-04", startTime: "09:00", scope: "this" });
      const ev = pedidoDeEdicao({ ...inicial, tipo: "evento" }, inicial, serie, "all");
      expect(ev.converterPara).toBe("event");
    });

    it("item único não leva escopo nem ocorrência", () => {
      const mercado = dadosDeExemplo.itens.find((i) => i.id === "i-mercado")!;
      const ini = estadoDoItem(mercado, HOJE, 0);
      const r = pedidoDeEdicao({ ...ini, titulo: "Presente da Ana" }, ini, { data: HOJE, dataOriginal: HOJE, serie: false });
      expect(r.pedido).toEqual({ title: "Presente da Ana" });
    });

    it("ocorrência movida: `occurrenceDate` é a data ORIGINAL; `date` só vai se ela sair de onde está", () => {
      // a de 01/12 foi movida para hoje (02/12): mudar só o título não a move de novo
      const movida = { data: HOJE, dataOriginal: "2026-12-01", serie: true };
      const titulo = pedidoDeEdicao({ ...inicial, titulo: "Duo" }, inicial, movida, "this");
      expect(titulo.pedido).toEqual({ title: "Duo", occurrenceDate: "2026-12-01", scope: "this" });
      const outroDia = pedidoDeEdicao({ ...inicial, data: "2026-12-05" }, inicial, movida, "this");
      expect(outroDia.pedido).toMatchObject({ date: "2026-12-05", occurrenceDate: "2026-12-01" });
    });
  });
});
