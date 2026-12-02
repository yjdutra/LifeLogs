import type {
  AgendaMonthResponse,
  DayResponse,
  EntryResponse,
  Habit,
  HabitDetailResponse,
  HabitListResponse,
  HabitResponse,
  Item as ItemApi,
  RecordResponse,
  StreakCalendarResponse,
  TodayResponse,
  UpdateItemResponse,
} from "@lifelogs/shared";

import { mesDe } from "@/lib/datas";
import { instanteNoFuso } from "@/lib/relogio";

import { cliente, type OpcoesDeRequisicao } from "./cliente";
import {
  calendarioDaApi,
  dadosDaApi,
  dificuldadeDaApi,
  dificuldadeParaApi,
  habitoDaApi,
  itemDaApi,
  marcadoresDaApi,
  registroParaApi,
  ROTAS,
} from "./contrato";
import type { ApiDeDados } from "./dados";

/**
 * A implementação de `ApiDeDados` que fala com a API REST (conhecimento/api.md). Só
 * traduz: as respostas viram o formato das telas em `contrato.ts`.
 */

// O shared tem os schemas, mas não exporta estes dois tipos (itemResponseSchema, deleteEntryResponseSchema).
type ItemResponse = { item: ItemApi };
type DeleteEntryResponse = { habit: Habit };

const req = <T>(caminho: string, op?: OpcoesDeRequisicao) => cliente.requisitar<T>(caminho, op);

/** Os hábitos do item como estão no servidor depois da edição → PUT/DELETE do que mudou. */
async function sincronizarVinculos(
  id: string,
  atuais: ItemApi["links"],
  desejados: { habitId: string; difficulty: ItemApi["links"][number]["difficulty"] }[],
): Promise<void> {
  const querido = new Map(desejados.map((l) => [l.habitId, l.difficulty]));
  for (const l of atuais) {
    if (!querido.has(l.habitId)) await req(ROTAS.vinculo(id, l.habitId), { metodo: "DELETE" });
  }
  for (const [habitId, difficulty] of querido) {
    const atual = atuais.find((l) => l.habitId === habitId);
    if (atual?.difficulty !== difficulty) {
      await req(ROTAS.vinculo(id, habitId), { metodo: "PUT", corpo: { difficulty } });
    }
  }
}

export const apiRemota: ApiDeDados = {
  async carregarHoje(data) {
    const carregadoEm = Date.now();
    const [hoje, geral] = await Promise.all([
      req<TodayResponse>(ROTAS.hoje),
      req<StreakCalendarResponse>(ROTAS.ofensivaGeral(mesDe(data))),
    ]);
    const agora = instanteNoFuso(new Date(hoje.now), hoje.timezone);
    return { ...dadosDaApi(hoje, geral, agora.minutos), carregadoEm };
  },

  async carregarDia(data) {
    const r = await req<DayResponse>(ROTAS.agendaDia(data));
    return { data: r.date, hoje: r.today, itens: r.items.map(itemDaApi), total: r.total, resolvidos: r.resolved };
  },

  async carregarMes(mes) {
    const r = await req<AgendaMonthResponse>(ROTAS.agendaMes(mes));
    return marcadoresDaApi(r.days);
  },

  async carregarCalendario(habitoId, mes) {
    const caminho = habitoId ? ROTAS.calendarioHabito(habitoId, mes) : ROTAS.ofensivaGeral(mes);
    return calendarioDaApi(await req<StreakCalendarResponse>(caminho));
  },

  async carregarVinculos(habitoId) {
    const r = await req<HabitDetailResponse>(ROTAS.habito(habitoId));
    return r.links.map((l) => ({
      id: l.itemId,
      titulo: l.title,
      dificuldade: dificuldadeDaApi(l.difficulty),
      serie: l.recurring,
    }));
  },

  async contarArquivados() {
    const r = await req<HabitListResponse>(ROTAS.habitos("active"));
    return r.archivedCount;
  },

  async registrar(itemId, dataOriginal, status) {
    const registro = registroParaApi(status);
    const r = await req<RecordResponse>(
      ROTAS.registro(itemId, dataOriginal),
      registro ? { metodo: "PUT", corpo: { status: registro } } : { metodo: "DELETE" },
    );
    return { item: itemDaApi(r.occurrence), habitos: r.habits.map(habitoDaApi) };
  },

  async registrarAvulso(habitoId, nivel, descricao) {
    const r = await req<EntryResponse>(ROTAS.avulsos(habitoId), {
      metodo: "POST",
      corpo: { difficulty: dificuldadeParaApi(nivel), ...(descricao ? { description: descricao } : null) },
    });
    return { id: r.entry.id, habito: habitoDaApi(r.habit) };
  },

  async descreverAvulso(habitoId, id, descricao) {
    await req<EntryResponse>(ROTAS.avulso(habitoId, id), { metodo: "PATCH", corpo: { description: descricao } });
  },

  async desfazerAvulso(habitoId, id) {
    const r = await req<DeleteEntryResponse>(ROTAS.avulso(habitoId, id), { metodo: "DELETE" });
    return { habito: habitoDaApi(r.habit) };
  },

  async criarItem(pedido) {
    const r = await req<ItemResponse>(ROTAS.itens, { metodo: "POST", corpo: pedido });
    return { id: r.item.id };
  },

  async editarItem(id, edicao) {
    const { pedido, converterPara, links } = edicao;
    // 1. Tipo (vale para a série toda), antes do PATCH: duração e hora dependem do tipo.
    let item: ItemApi | null = null;
    if (converterPara) {
      const duracao = pedido.durationMinutes ?? undefined;
      const r = await req<ItemResponse>(ROTAS.converter(id), {
        metodo: "POST",
        corpo: { to: converterPara, ...(converterPara === "event" && duracao ? { durationMinutes: duracao } : null) },
      });
      item = r.item;
    }
    // 2. Campos da ocorrência/série, com escopo.
    const mudaAlgo = Object.keys(pedido).some((k) => k !== "scope" && k !== "occurrenceDate");
    let avisos: { dataOriginal: string; movidaPara: string | null }[] = [];
    let alvo = id;
    if (mudaAlgo) {
      const r = await req<UpdateItemResponse>(ROTAS.item(id), { metodo: "PATCH", corpo: pedido });
      avisos = r.discardedExceptions.map((e) => ({ dataOriginal: e.originalDate, movidaPara: e.movedTo?.date ?? null }));
      // "Esta e as seguintes" divide a série: a parte editada é a última criada.
      const nova = pedido.scope === "following" ? r.createdItems.at(-1) : undefined;
      item = nova ?? r.item ?? item;
      alvo = item?.id ?? id;
    }
    // 3. Hábitos do item (valem para a série toda e para os próximos registros).
    const atual = item ?? (await req<ItemResponse>(ROTAS.item(alvo))).item;
    await sincronizarVinculos(alvo, atual.links, links);
    return { avisos };
  },

  async excluirItem(id, escopo, dataOriginal) {
    await req(ROTAS.excluirItem(id, escopo, dataOriginal), { metodo: "DELETE" });
  },

  async criarHabito(pedido) {
    const r = await req<HabitResponse>(ROTAS.criarHabito, { metodo: "POST", corpo: pedido });
    return { id: r.habit.id };
  },

  async editarHabito(id, pedido) {
    await req<HabitResponse>(ROTAS.habito(id), { metodo: "PATCH", corpo: pedido });
  },

  async arquivarHabito(id) {
    await req<HabitResponse>(ROTAS.arquivarHabito(id), { metodo: "POST" });
  },
};
