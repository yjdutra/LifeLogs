import type { Excecao, ItemDeAgenda } from "../../src/dominio/agenda/index.js";
import type { DataCivil } from "../../src/dominio/datas/index.js";
import type { HabitoParaOfensiva, VersaoDoHabito } from "../../src/dominio/habitos/index.js";

/** Fábricas dos testes de domínio. */
export function item(p: Partial<ItemDeAgenda> = {}): ItemDeAgenda {
  return {
    id: "item-1",
    tipo: "evento",
    titulo: "Aula",
    descricao: "",
    data: "2026-12-01",
    horaInicio: 8 * 60,
    duracaoMinutos: 60,
    duracaoDias: 1,
    recorrencia: null,
    lembreteMinutosAntes: null,
    ...p,
  };
}

export const excecao = (p: Partial<Excecao> & Pick<Excecao, "dataOriginal">): Excecao => ({
  cancelada: false,
  movida: null,
  titulo: null,
  descricao: null,
  lembrete: null,
  ...p,
});

/** Hábito para a ofensiva no jeito curto dos testes. Sem `versoes`, monta uma versão na
 * criação e, com `arquivadoEm`, outra arquivada nesse dia. */
export interface HabitoDeTeste {
  diasAtivos?: number[];
  metaDiaria?: number;
  criadoEm?: DataCivil;
  arquivadoEm?: DataCivil | null;
  versoes?: VersaoDoHabito[];
  /** No lugar de `pontos`, quando o teste já somou (`somarPontosPorDia`). */
  pontosPorDia?: ReadonlyMap<DataCivil, number>;
}

export function habitoDeTeste(pontos: Record<string, number>, p: HabitoDeTeste = {}): HabitoParaOfensiva {
  const criadoEm = p.criadoEm ?? "2026-11-01";
  const config = { metaDiaria: p.metaDiaria ?? 4, diasAtivos: p.diasAtivos ?? [0, 1, 2, 3, 4, 5, 6] };
  const versoes = p.versoes ?? [
    { vigenteDesde: criadoEm, ...config, arquivado: false },
    ...(p.arquivadoEm ? [{ vigenteDesde: p.arquivadoEm, ...config, arquivado: true }] : []),
  ];
  return { criadoEm, versoes, pontosPorDia: p.pontosPorDia ?? new Map(Object.entries(pontos)) };
}
