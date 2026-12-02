import { regraViolada } from "../../lib/erros.js";
import { type DataCivil, dataLocal, ehDataCivil, somarDias } from "../datas/index.js";
import { resultadoPontua } from "../agenda/status.js";
import type { ResultadoDaOcorrencia } from "../agenda/tipos.js";
import { problemasDaConfiguracao } from "./ofensiva.js";

export type Dificuldade = "facil" | "media" | "dificil";

export const PONTOS_POR_DIFICULDADE: Record<Dificuldade, number> = {
  facil: 1,
  media: 2,
  dificil: 3,
};

export const META_DIARIA_PADRAO = 4;

export function pontosDaDificuldade(dificuldade: Dificuldade): number {
  return PONTOS_POR_DIFICULDADE[dificuldade];
}

/** "Hoje" do usuário: o dia local de `agora` no fuso dele. */
export function hojeDoUsuario(agora: Date, fuso: string): DataCivil {
  return dataLocal(agora, fuso);
}

/**
 * Marcar o passado (decisão do usuário, 2026-12-02): registro de hoje ou de ONTEM conta
 * por completo, pontos e ofensiva. Registro de antes de ontem é gravado (status e
 * histórico de pontos corrigidos), mas não altera ofensiva nem recordes.
 *
 * `hoje` é o do momento em que o registro é gravado (`hojeDoUsuario(agora, fuso)`).
 * Por depender do momento, o resultado é gravado com os pontos
 * (`registros_de_pontos.conta_para_ofensiva`) e nunca recalculado na leitura.
 *
 * O congelamento vale nos dois sentidos (tech lead, 2026-12-02): desfazer, trocar
 * fui/não fui ou mover depois que o dia congelou também não muda a ofensiva dele. A
 * linha que contava fica, marcada como desfeita (`planejarDesfazerPontos`).
 */
export function contaParaOfensiva(data: DataCivil, hoje: DataCivil): boolean {
  return data <= hoje && data >= somarDias(hoje, -1);
}

/** Os pontos que um registro vai gravar (dificuldade e pontos do momento). */
export interface PontosNovos {
  habitoId: string;
  origem: "ocorrencia" | "avulso";
  dificuldade: Dificuldade;
  pontos: number;
  data: DataCivil;
  descricao: string | null;
  /** Ver `contaParaOfensiva`. */
  contaParaOfensiva: boolean;
}

/** Uma linha de `registros_de_pontos` como a camada de banco a lê (só as não desfeitas). */
export interface PontosGravados extends PontosNovos {
  id: string;
}

/** Um vínculo do item, com o que importa do hábito. Um item pode ter vários. */
export interface VinculoParaPontos {
  habitoId: string;
  dificuldade: Dificuldade;
  habitoArquivado: boolean;
}

/**
 * O dia congelou: é mais antigo que ontem. A ofensiva, a meta e os recordes dele não
 * mudam mais (decisão do tech lead, 2026-12-02); só o histórico de pontos se corrige.
 */
export function diaCongelado(data: DataCivil, hoje: DataCivil): boolean {
  return data < somarDias(hoje, -1);
}

/**
 * Como desfazer uma linha de pontos:
 * - `apagar`: some de tudo (dia ainda aberto, ou a linha nunca contou para a ofensiva);
 * - `marcarDesfeito`: o dia congelou e a linha contava para a ofensiva. Ela fica com
 *   `desfeito_em = agora` e `registro_de_ocorrencia_id = null` (desligar ANTES de apagar
 *   o registro de ocorrência, senão o CASCADE a leva): sai do histórico de pontos e
 *   continua na ofensiva, na meta e nos recordes daquele dia.
 */
export interface DesfazerPontos {
  id: string;
  como: "apagar" | "marcarDesfeito";
}

export function planejarDesfazerPontos(
  pontos: readonly Pick<PontosGravados, "id" | "data" | "contaParaOfensiva">[],
  hoje: DataCivil,
): DesfazerPontos[] {
  return pontos.map((p) => ({
    id: p.id,
    como: p.contaParaOfensiva && diaCongelado(p.data, hoje) ? "marcarDesfeito" : "apagar",
  }));
}

/** Mudanças em pontos: primeiro desfazer, depois criar. */
export interface PlanoDePontos {
  desfazer: DesfazerPontos[];
  criar: PontosNovos[];
}

/**
 * A ocorrência registrada mudou de dia (movida, ou a série mudou). Os pontos vão para
 * `novaData` com os mesmos hábito, dificuldade e valor; `contaParaOfensiva` é decidido
 * de novo pela data nova (hoje ou ontem: conta). O dia antigo, se congelado, fica como
 * estava (`planejarDesfazerPontos`). Mover para o futuro é recusado.
 */
export function planejarRedataDePontos(
  pontos: readonly PontosGravados[],
  novaData: DataCivil,
  hoje: DataCivil,
): PlanoDePontos {
  if (!ehDataCivil(novaData)) throw regraViolada("A data é inválida.");
  // Nunca ponto em dia futuro: garantido aqui, não só em quem chama (`planejarEdicao`).
  if (novaData > hoje && pontos.length > 0) {
    throw regraViolada(
      "Esta ocorrência já foi registrada e iria para um dia futuro. Desfaça o registro antes de mover.",
    );
  }
  const mudam = pontos.filter((p) => p.data !== novaData);
  return {
    desfazer: planejarDesfazerPontos(mudam, hoje),
    criar: mudam.map(({ id: _id, ...p }) => ({
      ...p,
      data: novaData,
      contaParaOfensiva: contaParaOfensiva(novaData, hoje),
    })),
  };
}

/**
 * Plano de um registro de ocorrência (concluir, check-in, trocar ou desfazer).
 * `registro`: o que fazer com a linha de `registros_de_ocorrencia`.
 * `pontos`: uma linha por hábito vinculado (não arquivado) ao pontuar; desfazer ou
 * deixar de pontuar desfaz todas as da ocorrência.
 */
export interface PlanoDeRegistro {
  registro: "criar" | "atualizar" | "apagar" | "nada";
  pontos: PlanoDePontos;
}

export interface PedidoDeRegistro {
  /** O resultado gravado (null = sem registro). */
  atual: ResultadoDaOcorrencia | null;
  /** O pedido (null = desfazer). */
  novo: ResultadoDaOcorrencia | null;
  vinculos: readonly VinculoParaPontos[];
  /** Os pontos (não desfeitos) ligados ao registro atual. */
  pontosAtuais: readonly PontosGravados[];
  /** O dia em que a ocorrência cai (a movida conta no dia novo). */
  dataDosPontos: DataCivil;
  tituloDoItem: string;
  /** O dia local do usuário no momento do registro. */
  hoje: DataCivil;
}

export function planejarRegistro(p: PedidoDeRegistro): PlanoDeRegistro {
  const nada: PlanoDePontos = { desfazer: [], criar: [] };
  if (p.atual === p.novo) return { registro: "nada", pontos: nada };
  if (!ehDataCivil(p.dataDosPontos)) throw regraViolada("A data é inválida.");
  // Nunca registro (nem ponto) em dia futuro: garantido aqui, não só em `validarRegistro`.
  // Desfazer (novo = null) continua valendo, para limpar o que houver.
  if (p.novo !== null && p.dataDosPontos > p.hoje) {
    throw regraViolada("Ainda não dá para registrar uma ocorrência de dia futuro.");
  }

  const registro = p.novo === null ? "apagar" : p.atual === null ? "criar" : "atualizar";
  const pontuavaAntes = p.atual !== null && resultadoPontua(p.atual);
  const pontuaDepois = p.novo !== null && resultadoPontua(p.novo);

  if (pontuavaAntes && !pontuaDepois) {
    return { registro, pontos: { desfazer: planejarDesfazerPontos(p.pontosAtuais, p.hoje), criar: [] } };
  }
  if (!pontuavaAntes && pontuaDepois) {
    const jaTem = new Set(p.pontosAtuais.map((x) => x.habitoId));
    const vistos = new Set<string>();
    const criar: PontosNovos[] = [];
    for (const v of p.vinculos) {
      if (v.habitoArquivado || jaTem.has(v.habitoId) || vistos.has(v.habitoId)) continue;
      vistos.add(v.habitoId);
      criar.push({
        habitoId: v.habitoId,
        origem: "ocorrencia",
        dificuldade: v.dificuldade,
        pontos: pontosDaDificuldade(v.dificuldade),
        data: p.dataDosPontos,
        descricao: p.tituloDoItem,
        contaParaOfensiva: contaParaOfensiva(p.dataDosPontos, p.hoje),
      });
    }
    return { registro, pontos: { desfazer: [], criar } };
  }
  return { registro, pontos: nada };
}

/**
 * Registro avulso: algo feito fora da agenda, direto no hábito ("corri 30 min").
 * Vale para hoje ou um dia passado; nunca para o futuro nem para hábito arquivado.
 */
export function planejarAvulso(
  habito: { id: string; arquivado: boolean },
  pedido: { dificuldade: Dificuldade; data?: DataCivil; descricao?: string | null },
  hoje: DataCivil,
): PontosNovos {
  if (habito.arquivado) throw regraViolada("Hábito arquivado não recebe pontos.");
  const data = pedido.data ?? hoje;
  if (!ehDataCivil(data)) throw regraViolada("A data é inválida.");
  if (data > hoje) throw regraViolada("Registro avulso não pode ser de dia futuro.");
  const descricao = pedido.descricao?.trim() || null;
  return {
    habitoId: habito.id,
    origem: "avulso",
    dificuldade: pedido.dificuldade,
    pontos: pontosDaDificuldade(pedido.dificuldade),
    data,
    descricao,
    contaParaOfensiva: contaParaOfensiva(data, hoje),
  };
}

export interface ProgressoDoDia {
  /** Tudo que entrou no dia (vai para o histórico, sem teto). */
  pontos: number;
  meta: number;
  /** O que conta para o progresso: até a meta. */
  pontosNoProgresso: number;
  /** 0 a 1. */
  progresso: number;
  metaBatida: boolean;
}

/** Progresso do dia = pontos / meta, com teto na meta. */
export function progressoDoDia(pontos: number, metaDiaria: number): ProgressoDoDia {
  const meta = Math.max(1, metaDiaria);
  const pontosNoProgresso = Math.min(pontos, meta);
  return {
    pontos,
    meta,
    pontosNoProgresso,
    progresso: pontosNoProgresso / meta,
    metaBatida: pontos >= meta,
  };
}

/**
 * Soma os pontos por hábito e por dia. Leia TODAS as linhas, inclusive as desfeitas:
 * - `"historico"` (histórico de pontos, progresso de hoje): as não desfeitas;
 * - `"ofensiva"` (ofensiva, meta do dia, recordes; `calendarioDoHabito`): as que
 *   contam para a ofensiva, desfeitas ou não (dia congelado não muda).
 */
export function somarPontosPorDia(
  registros: Iterable<{
    habitoId: string;
    data: DataCivil;
    pontos: number;
    contaParaOfensiva: boolean;
    /** `desfeito_em` preenchido. */
    desfeito: boolean;
  }>,
  para: "historico" | "ofensiva",
): Map<string, Map<DataCivil, number>> {
  const porHabito = new Map<string, Map<DataCivil, number>>();
  for (const { habitoId, data, pontos, contaParaOfensiva: conta, desfeito } of registros) {
    if (para === "ofensiva" ? !conta : desfeito) continue;
    let dias = porHabito.get(habitoId);
    if (!dias) porHabito.set(habitoId, (dias = new Map()));
    dias.set(data, (dias.get(data) ?? 0) + pontos);
  }
  return porHabito;
}

/** Problemas de um hábito antes de gravar. */
export function problemasDoHabito(h: { nome: string; diasAtivos: number[]; metaDiaria: number }) {
  const problemas: string[] = [];
  if (h.nome.trim().length === 0) problemas.push("O nome é obrigatório.");
  if (h.nome.length > 80) problemas.push("O nome tem até 80 caracteres.");
  problemas.push(...problemasDaConfiguracao(h));
  return problemas;
}
