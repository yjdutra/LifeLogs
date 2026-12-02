import { describe, expect, it } from "vitest";
import {
  calendarioDoHabito,
  calendarioGeral,
  estadoDoDia,
  type HabitoParaOfensiva,
  maiorOfensiva,
  melhorSemana,
  ofensivaAtual,
  planejarRegistro,
  progressoDoDia,
  semana,
} from "../../src/dominio/habitos/index.js";
import { type DataCivil, diaDaSemana, somarDias } from "../../src/dominio/datas/index.js";
import { type HabitoDeTeste, habitoDeTeste } from "./apoio.js";
import { aleatorio } from "./gerador.js";

const hoje = "2026-12-02"; // quarta

const habito = (pontos: Record<string, number>, p: HabitoDeTeste = {}): HabitoParaOfensiva => habitoDeTeste(pontos, p);

function habitoSorteado(r: ReturnType<typeof aleatorio>): HabitoParaOfensiva {
  const pontos: Record<string, number> = {};
  const criadoEm = somarDias(hoje, -r.int(0, 90));
  const chance = r.proximo();
  for (let d = somarDias(criadoEm, -r.int(0, 5)); d <= hoje; d = somarDias(d, 1)) {
    if (r.proximo() < chance) pontos[d] = r.int(1, 7);
  }
  const dias = [...new Set(Array.from({ length: r.int(1, 7) }, () => r.int(0, 6)))];
  return habito(pontos, { criadoEm, diasAtivos: dias, metaDiaria: r.int(1, 8) });
}

describe("ofensiva: invariantes com hábitos sorteados", () => {
  it("recorde ≥ ofensiva atual; em risco só sem registro hoje; geral idem", () => {
    const r = aleatorio(404);
    for (let n = 0; n < 300; n++) {
      const habitos = Array.from({ length: r.int(1, 4) }, () => habitoSorteado(r));
      for (const cal of [...habitos.map(calendarioDoHabito), calendarioGeral(habitos)]) {
        const atual = ofensivaAtual(cal, hoje);
        const recorde = maiorOfensiva(cal, hoje);
        expect(recorde?.dias ?? 0).toBeGreaterThanOrEqual(atual.dias);
        if (atual.emRisco) expect(atual.hojeFeito).toBe(false);
        if (atual.hojeFeito) expect(atual.dias).toBeGreaterThanOrEqual(1);
        // A ofensiva atual é exatamente a contagem dos dias mantidos desde a última quebra.
        let esperado = 0;
        for (let d = hoje; d >= cal.inicio; d = somarDias(d, -1)) {
          const dia = cal.dia(d);
          if (dia.manteve) esperado++;
          else if (dia.ativo && d !== hoje) break;
        }
        expect(atual.dias).toBe(esperado);
      }
    }
  });

  it("geral: mantido ⇔ algum hábito ATIVO no dia registrou; meta ⇔ todos os ativos bateram a sua", () => {
    const r = aleatorio(808);
    for (let n = 0; n < 200; n++) {
      const habitos = Array.from({ length: r.int(1, 4) }, () => habitoSorteado(r));
      const geral = calendarioGeral(habitos);
      for (let d = somarDias(hoje, -60); d <= hoje; d = somarDias(d, 1)) {
        const ativos = habitos.filter((h) => d >= calendarioDoHabito(h).inicio && h.versoes[0]!.diasAtivos.includes(diaDaSemana(d)));
        const pts = (h: HabitoParaOfensiva) => h.pontosPorDia.get(d) ?? 0;
        expect(geral.dia(d)).toEqual({
          ativo: ativos.length > 0,
          manteve: ativos.some((h) => pts(h) > 0),
          bateuMeta: ativos.length > 0 && ativos.every((h) => pts(h) >= h.versoes[0]!.metaDiaria),
        });
      }
    }
  });
});

describe("regras da decisão", () => {
  it("meta é por hábito: na geral, cada um precisa bater a sua (2 e 6)", () => {
    const leve = habito({ [hoje]: 2 }, { metaDiaria: 2 });
    const pesado = habito({ [hoje]: 5 }, { metaDiaria: 6 });
    expect(calendarioGeral([leve, pesado]).dia(hoje).bateuMeta).toBe(false);
    expect(calendarioGeral([leve, habito({ [hoje]: 6 }, { metaDiaria: 6 })]).dia(hoje).bateuMeta).toBe(true);
  });

  it("pontos acima da meta: histórico guarda tudo, progresso para em 100%", () => {
    expect(progressoDoDia(9, 4)).toEqual({ pontos: 9, meta: 4, pontosNoProgresso: 4, progresso: 1, metaBatida: true });
    expect(progressoDoDia(3, 4).progresso).toBe(0.75);
  });

  it("'não fui' não cria pontos nem apaga os de outro item; desfazer 'não fui' não mexe em pontos", () => {
    const vinculos = [{ habitoId: "h1", dificuldade: "dificil" as const, habitoArquivado: false }];
    const base = { vinculos, pontosAtuais: [], dataDosPontos: hoje, tituloDoItem: "Academia", hoje };
    const nada = { desfazer: [], criar: [] };
    expect(planejarRegistro({ ...base, atual: null, novo: "naoFui" })).toEqual({ registro: "criar", pontos: nada });
    expect(planejarRegistro({ ...base, atual: "naoFui", novo: null })).toEqual({ registro: "apagar", pontos: nada });
  });

  it("dia sem nenhum hábito ativo no meio da sequência não quebra a geral", () => {
    // Seg/qua/sex; ter e qui sem nenhum hábito ativo nem registro.
    const h = habito({ "2026-11-27": 1, "2026-11-30": 1, [hoje]: 1 }, { diasAtivos: [1, 3, 5] });
    expect(ofensivaAtual(calendarioGeral([h]), hoje).dias).toBe(3);
    expect(estadoDoDia(calendarioGeral([h]), "2026-12-01", hoje)).toBe("inativo");
  });

  it("hábito criado ontem não quebra a geral nos dias anteriores à criação dele", () => {
    const antigo = habito({ "2026-11-29": 1, "2026-11-30": 1, "2026-12-01": 1, [hoje]: 1 });
    const novo = habito({}, { criadoEm: "2026-12-01" });
    // 01/12 e hoje: o novo está ativo, mas o antigo registrou: a geral segue mantida.
    expect(ofensivaAtual(calendarioGeral([antigo, novo]), hoje).dias).toBe(4);
    // A meta geral de 01/12 exige o novo também.
    expect(calendarioGeral([antigo, novo]).dia("2026-12-01").bateuMeta).toBe(false);
  });

  it("semana começa na segunda: domingo fecha a semana, segunda abre outra (inclusive na virada do ano)", () => {
    const h = habito({ "2026-12-27": 4, "2026-12-28": 4, "2027-01-03": 4 }, { criadoEm: "2026-12-01" });
    const cal = calendarioDoHabito(h);
    expect(semana(cal, "2026-12-27")).toEqual({ segunda: "2026-12-21", diasAtivos: 7, diasComMeta: 1 });
    expect(semana(cal, "2026-12-28")).toEqual({ segunda: "2026-12-28", diasAtivos: 7, diasComMeta: 2 });
    expect(semana(cal, "2027-01-03").segunda).toBe("2026-12-28");
    expect(melhorSemana(cal, "2027-01-05")?.segunda).toBe("2026-12-28");
  });

  it("ofensiva atravessa a virada do ano e o 29/02", () => {
    const pontos: Record<DataCivil, number> = {};
    for (let d = "2027-12-28"; d <= "2028-03-02"; d = somarDias(d, 1)) pontos[d] = 1;
    const cal = calendarioDoHabito(habito(pontos, { criadoEm: "2027-12-28" }));
    expect(ofensivaAtual(cal, "2028-03-02").dias).toBe(4 + 31 + 29 + 2);
  });
});
