import {
  dayResponseSchema,
  type Occurrence,
  updateItemRequestSchema,
  updateItemResponseSchema,
} from "@lifelogs/shared";
import { z } from "zod";
import { agendaDoDia, editarItem } from "../../dominio/agenda/index.js";
import type { ContextoDoUsuario } from "../../dominio/conta/index.js";
import { validarSaida } from "../../lib/saida.js";
import {
  dataDaOcorrenciaSchema,
  dataSchema,
  escopoSchema,
  horaSchema,
  itemIdSchema,
  lembreteDaEdicaoSchema,
  regraDaRepeticao,
  repeticaoSchema,
} from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { dia, lembrete, linhaDaOcorrencia, linhaDoItem } from "../formato.js";

/** A ocorrência `originalDate` do item, lida no dia em que ela está agora. */
async function ocorrenciaDoItem(
  ctx: ContextoDoUsuario,
  itemId: string,
  originalDate: string,
  novaData: string | undefined,
): Promise<Occurrence | undefined> {
  const d = validarSaida(dayResponseSchema, await agendaDoDia(ctx, novaData ?? originalDate));
  return d.items.find((o) => o.itemId === itemId && o.originalDate === originalDate);
}

export const updateItem = definirFerramenta({
  nome: "update_item",
  titulo: "Alterar item da agenda",
  descricao:
    "Altera um evento ou atividade; só os campos enviados mudam. Em série, informe occurrenceDate (o " +
    "date= da ocorrência) e scope: this (só esta), following (esta e as seguintes) ou all (todas). " +
    "\"all\" não mexe no passado: hora, dias e regra mudam de hoje em diante; título e descrição, em " +
    "todas. date = nova data DA OCORRÊNCIA escolhida (em following/all desloca a regra). " +
    "startTime null = dia inteiro/sem hora; repeat null = deixa de repetir. reminderMinutesBefore " +
    "(push no celular N min antes; null tira) segue o scope como o título; só com hora: para tirar " +
    "a hora de item com lembrete, mande reminderMinutesBefore null junto. Pode dividir a série " +
    "(devolve os itemIds novos) e devolve as exceções que não acompanharam (avise o usuário). " +
    "Ocorrência registrada não vai para o futuro: desfaça antes. Hábitos: link_habit/unlink_habit.",
  entrada: {
    itemId: itemIdSchema,
    occurrenceDate: dataDaOcorrenciaSchema.optional(),
    scope: escopoSchema.optional(),
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10_000).optional(),
    date: dataSchema.optional().describe("Nova data da ocorrência escolhida."),
    startTime: horaSchema.nullable().optional(),
    durationMinutes: z.number().int().min(1).nullable().optional(),
    durationDays: z.number().int().min(1).max(366).optional(),
    repeat: repeticaoSchema.nullable().optional(),
    reminderMinutesBefore: lembreteDaEdicaoSchema.optional(),
  },
  tipo: "escrita",
  async executar(ctx, a) {
    const { itemId, repeat, ...campos } = a;
    const entrada = updateItemRequestSchema.parse({
      ...campos,
      ...(repeat === undefined ? {} : { recurrence: repeat === null ? null : regraDaRepeticao(repeat) }),
    });
    const r = validarSaida(updateItemResponseSchema, await editarItem(ctx, itemId, entrada));
    if (!r.changed) return { id: itemId, texto: `Nada mudou em itemId=${itemId}.` };

    const linhas = [
      `Alterado (escopo ${entrada.scope}): ` +
        (r.item ? linhaDoItem(r.item) : `itemId=${itemId} ficou sem ocorrências e foi apagado na divisão.`),
    ];
    // Em "this" numa série, a linha do item mostra a série: a ocorrência tocada vem à parte,
    // lida do domínio, com o lembrete e o horário que valem para ela.
    if (entrada.scope === "this" && a.occurrenceDate && r.item?.recurrence) {
      const ocorrencia = await ocorrenciaDoItem(ctx, itemId, a.occurrenceDate, a.date);
      if (ocorrencia) linhas.push(`Esta ocorrência: ${linhaDaOcorrencia(ocorrencia).slice(2)}`);
    }
    if (r.createdItems.length) {
      linhas.push(
        "Séries novas da divisão (use estes itemIds para as ocorrências delas):",
        ...r.createdItems.map((i) => `- ${linhaDoItem(i)}`),
      );
    }
    if (r.deletedItemIds.length) linhas.push(`Itens apagados: ${r.deletedItemIds.join(", ")}.`);
    if (r.discardedExceptions.length) {
      linhas.push(
        `Atenção, avise o usuário: ${r.discardedExceptions.length} ajuste(s) de ocorrência não acompanharam a mudança:`,
        ...r.discardedExceptions.map(
          (e) =>
            `- ${dia(e.originalDate)}` +
            (e.movedTo ? ` (estava movida para ${dia(e.movedTo.date)}${e.movedTo.startTime ? ` ${e.movedTo.startTime}` : ""})` : "") +
            (e.title ? ` título próprio "${e.title}"` : "") +
            (e.reminderMinutesBefore !== undefined
              ? ` ${lembrete(e.reminderMinutesBefore) ?? "sem lembrete"} próprio`
              : ""),
        ),
      );
    }
    return { id: r.item?.id ?? r.createdItems.at(-1)?.id, texto: linhas.join("\n") };
  },
});

export const registrarUpdateItem = registrador(updateItem);
