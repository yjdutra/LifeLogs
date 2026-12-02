import { agendaRangeResponseSchema, MAX_DIAS_DO_PERIODO_DA_AGENDA } from "@lifelogs/shared";
import { agendaDoPeriodo } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { dataSchema } from "../entradas.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { dia, linhaDaOcorrencia } from "../formato.js";

export const listAgenda = definirFerramenta({
  nome: "list_agenda",
  titulo: "Agenda do período",
  descricao:
    `Agenda dia a dia de from a to (inclusive, até ${MAX_DIAS_DO_PERIODO_DA_AGENDA} dias). Cada ocorrência ` +
    "vem com itemId, date (data original, a que as outras ferramentas pedem), tipo, hora, título, " +
    "status (feito · faltou · sem registro · pendente) e hábitos. Dias sem itens não aparecem.",
  entrada: {
    from: dataSchema.describe("Primeiro dia, AAAA-MM-DD."),
    to: dataSchema.describe("Último dia, AAAA-MM-DD (inclusive)."),
  },
  tipo: "leitura",
  async executar(ctx, { from, to }) {
    const a = validarSaida(agendaRangeResponseSchema, await agendaDoPeriodo(ctx, from, to));
    const linhas = [`Agenda de ${dia(a.from)} a ${dia(a.to)} · hoje ${dia(a.today)} · fuso ${a.timezone}`];
    const comItens = a.days.filter((d) => d.items.length > 0);
    for (const d of comItens) {
      linhas.push("", `## ${dia(d.date)}${d.date === a.today ? " (hoje)" : ""}`, ...d.items.map(linhaDaOcorrencia));
    }
    linhas.push("", comItens.length ? "Dias sem itens não aparecem." : "Nada na agenda no período.");
    return { texto: linhas.join("\n") };
  },
});

export const registrarListAgenda = registrador(listAgenda);
