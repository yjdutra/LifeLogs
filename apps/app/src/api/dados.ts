import { createContext, useContext } from "react";

import type {
  CalendarioDeOfensiva,
  Dados,
  DataCivil,
  DiaDaAgenda,
  Habito,
  Item,
  MarcadorDoDia,
  StatusDoItem,
  VinculoDoHabito,
} from "@/dados/tipos";
import type { NivelDificuldade } from "@/tema/tokens";

import type { EdicaoDeItem, Escopo, PedidoDeHabito, PedidoDeItem } from "./contrato";
import { apiRemota } from "./remota";

/**
 * Funções de dados que as telas e os formulários chamam. A implementação de produção é
 * `apiRemota` (a API REST). Os dados de exemplo (`api/local.ts`) só entram em testes e com
 * a flag explícita de desenvolvimento `EXPO_PUBLIC_DADOS_EXEMPLO=1`; no build de produção
 * (`__DEV__` falso) o Metro corta o `require` e o exemplo nem entra no bundle.
 */
export interface ApiDeDados {
  /** O dia de Hoje: ocorrências, hábitos, resumo e ofensiva geral. Marca `carregadoEm`. */
  carregarHoje(data: DataCivil): Promise<Dados>;
  /** As ocorrências de um dia (Agenda e folha Dia). */
  carregarDia(data: DataCivil): Promise<DiaDaAgenda>;
  /** Marcadores do CalendarioMes. */
  carregarMes(mes: string): Promise<Record<DataCivil, MarcadorDoDia>>;
  /** Calendário de ofensiva de um hábito (`habitoId`) ou o geral (`null`). */
  carregarCalendario(habitoId: string | null, mes: string): Promise<CalendarioDeOfensiva>;
  /** "O que conta para este hábito". */
  carregarVinculos(habitoId: string): Promise<VinculoDoHabito[]>;
  contarArquivados(): Promise<number>;

  /** Registro de uma ocorrência; status sem registro (pendente, faltou...) apaga o registro. */
  registrar(itemId: string, dataOriginal: DataCivil, status: StatusDoItem): Promise<{ item: Item; habitos: Habito[] }>;
  registrarAvulso(habitoId: string, nivel: NivelDificuldade, descricao?: string): Promise<{ id: string; habito: Habito }>;
  descreverAvulso(habitoId: string, id: string, descricao: string | null): Promise<void>;
  desfazerAvulso(habitoId: string, id: string): Promise<{ habito: Habito }>;

  criarItem(pedido: PedidoDeItem): Promise<{ id: string }>;
  /** Editar; numa série, `occurrenceDate` + `scope` dizem quais ocorrências mudam. */
  editarItem(id: string, edicao: EdicaoDeItem): Promise<{ avisos: ExcecaoDescartada[] }>;
  excluirItem(id: string, escopo: Escopo, dataOriginal?: DataCivil): Promise<void>;

  criarHabito(pedido: PedidoDeHabito): Promise<{ id: string }>;
  editarHabito(id: string, pedido: PedidoDeHabito): Promise<void>;
  arquivarHabito(id: string): Promise<void>;
}

/** Ocorrência que tinha mudança própria e voltou à regra numa edição de série (`discardedExceptions`). */
export interface ExcecaoDescartada {
  dataOriginal: DataCivil;
  movidaPara: DataCivil | null;
}

/** Só em desenvolvimento e com a flag: nunca no build de produção. */
const usarExemplo = __DEV__ && process.env.EXPO_PUBLIC_DADOS_EXEMPLO === "1";

export const apiDeDados: ApiDeDados = usarExemplo
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require("./local") as typeof import("./local")).apiLocal
  : apiRemota;

/** Com os dados de exemplo, o dia já pronto (sem skeleton). Na API, `undefined`. */
export const hojeImediato: ((data: DataCivil) => Dados) | undefined = usarExemplo
  ? (require("./local") as typeof import("./local")).apiLocal.hojeSincrono
  : undefined;

/** Testes trocam a implementação (`api/local.ts` ou um falso) por este contexto. */
export const ContextoApiDeDados = createContext<ApiDeDados>(apiDeDados);

export const useApiDeDados = (): ApiDeDados => useContext(ContextoApiDeDados);
