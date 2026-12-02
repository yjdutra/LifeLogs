import { habitListResponseSchema } from "@lifelogs/shared";
import { z } from "zod";
import { hojeDoUsuario, listarHabitos } from "../../dominio/habitos/index.js";
import { validarSaida } from "../../lib/saida.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { dia, linhaDoHabito } from "../formato.js";

const NOME_DO_STATUS = { active: "ativos", archived: "arquivados", all: "todos" } as const;

export const listHabits = definirFerramenta({
  nome: "list_habits",
  titulo: "Hábitos",
  descricao:
    "Os hábitos com habitId, meta diária, dias ativos, pontos de hoje (x/meta), ofensiva e se está " +
    "arquivado. status: active (padrão), archived ou all.",
  entrada: {
    status: z.enum(["active", "archived", "all"]).optional().describe("Padrão active."),
  },
  tipo: "leitura",
  async executar(ctx, { status }) {
    const qual = status ?? "active";
    const r = validarSaida(habitListResponseSchema, await listarHabitos(ctx, qual));
    const linhas = [
      `Hábitos ${NOME_DO_STATUS[qual]} · hoje ${dia(hojeDoUsuario(ctx.agora, ctx.fuso))} · fuso ${ctx.fuso}`,
      ...(r.habits.length ? r.habits.map(linhaDoHabito) : ["Nenhum."]),
    ];
    if (qual === "active" && r.archivedCount > 0) {
      linhas.push(`Arquivados: ${r.archivedCount} (list_habits status=archived).`);
    }
    return { texto: linhas.join("\n") };
  },
});

export const registrarListHabits = registrador(listHabits);
