import { z } from "zod";
import { type Ferramenta, definirFerramenta, registrador, textoDoErro } from "../ferramenta.js";
import { checkIn } from "./check-in.js";
import { completeActivity } from "./complete-activity.js";
import { convertItem } from "./convert-item.js";
import { createActivity } from "./create-activity.js";
import { createEvent } from "./create-event.js";
import { createHabit } from "./create-habit.js";
import { linkHabit } from "./link-habit.js";
import { logHabit } from "./log-habit.js";
import { undoHabitLog } from "./undo-habit-log.js";
import { undoRecord } from "./undo-record.js";
import { unlinkHabit } from "./unlink-habit.js";
import { updateHabit } from "./update-habit.js";
import { updateItem } from "./update-item.js";

export const MAX_OPERACOES_DO_LOTE = 30;

/** Criações e alterações. Exclusão fica de fora: delete_item é uma por vez, lendo antes. */
const OPERACOES = [
  createEvent,
  createActivity,
  updateItem,
  convertItem,
  completeActivity,
  checkIn,
  undoRecord,
  createHabit,
  updateHabit,
  linkHabit,
  unlinkHabit,
  logHabit,
  undoHabitLog,
] as unknown as readonly Ferramenta[];

const POR_NOME = new Map(OPERACOES.map((f) => [f.nome, f]));
const NOMES = OPERACOES.map((f) => f.nome) as [string, ...string[]];

/** `"$2"` → o id criado/tocado pela operação 2 do lote (a partir de 0). */
function resolverReferencias(valor: unknown, ids: readonly (string | undefined)[], posicao: number): unknown {
  if (typeof valor === "string") {
    const ref = /^\$(\d+)$/.exec(valor);
    if (!ref) return valor;
    const n = Number(ref[1]);
    const id = n < posicao ? ids[n] : undefined;
    if (!id) throw new z.ZodError([{ code: "custom", path: [], message: `"${valor}" não aponta para um id de operação anterior` }]);
    return id;
  }
  if (Array.isArray(valor)) return valor.map((v) => resolverReferencias(v, ids, posicao));
  if (valor !== null && typeof valor === "object") {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, resolverReferencias(v, ids, posicao)]));
  }
  return valor;
}

const primeiraLinha = (texto: string) => texto.split("\n")[0] ?? "";

export const batch = definirFerramenta({
  nome: "batch",
  titulo: "Várias operações em ordem",
  descricao:
    `Executa até ${MAX_OPERACOES_DO_LOTE} criações/alterações em ordem (ex.: montar a semana), com os ` +
    `mesmos argumentos das ferramentas: ${NOMES.join(", ")}. Para no primeiro erro e diz o que foi ` +
    "feito; as feitas continuam valendo (cada uma é gravada sozinha). Para usar o id de uma operação " +
    "anterior do lote, escreva \"$N\" (N = posição, a partir de 0), ex.: create_habit na 0 e " +
    "habits:[{habitId:\"$0\",difficulty:\"medium\"}] na 1. Exclusão não entra: use delete_item.",
  entrada: {
    operations: z
      .array(
        z.object({
          tool: z.enum(NOMES),
          args: z.record(z.unknown()).describe("Os argumentos da ferramenta."),
        }),
      )
      .min(1)
      .max(MAX_OPERACOES_DO_LOTE),
  },
  tipo: "escrita",
  async executar(ctx, { operations }, opcoes) {
    const ids: (string | undefined)[] = [];
    const feitas: string[] = [];
    for (const [i, op] of operations.entries()) {
      const f = POR_NOME.get(op.tool)!;
      try {
        const args = z.object(f.entrada).strict().parse(resolverReferencias(op.args, ids, i));
        const r = await f.executar(ctx, args, opcoes);
        ids.push(r.id);
        feitas.push(`${i}. ${op.tool} → ${primeiraLinha(r.texto)}`);
      } catch (erro) {
        const restantes = operations.length - i - 1;
        return {
          erro: true,
          texto: [
            `Lote parou na operação ${i} (${op.tool}), que não alterou nada: ${textoDoErro(erro, "leitura", opcoes)}`,
            `Feitas antes dela (continuam valendo): ${feitas.length} de ${operations.length}.`,
            ...feitas,
            restantes > 0 ? `Não rodaram: ${restantes} (da ${i + 1} em diante).` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        };
      }
    }
    return { texto: [`Lote completo: ${feitas.length} operações, em ordem.`, ...feitas].join("\n") };
  },
});

export const registrarBatch = registrador(batch);
