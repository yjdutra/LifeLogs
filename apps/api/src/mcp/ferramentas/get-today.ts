import { dayResponseSchema, todayResponseSchema } from "@lifelogs/shared";
import { agendaDeHoje, agendaDoDia } from "../../dominio/agenda/index.js";
import { validarSaida } from "../../lib/saida.js";
import { definirFerramenta, registrador } from "../ferramenta.js";
import { dia, dias, horaLocal, linhaDaOcorrencia, linhaDoHabito } from "../formato.js";

/** Espelho de `GET /today` (+ `GET /agenda/day` de ontem para as pendências). */
export const getToday = definirFerramenta({
  nome: "get_today",
  titulo: "Hoje",
  descricao:
    "O dia do usuário: itens de hoje com status (pendente, feito, faltou, sem registro) e ids, " +
    "progresso de cada hábito (pontos/meta), ofensiva geral e as pendências de ontem (ontem ainda " +
    "conta para a ofensiva). Sem entrada. Comece por aqui.",
  entrada: {},
  tipo: "leitura",
  async executar(ctx) {
    const hoje = validarSaida(todayResponseSchema, await agendaDeHoje(ctx));
    const s = hoje.summary;
    const ontem = validarSaida(dayResponseSchema, await agendaDoDia(ctx, s.yesterday.date));
    const pendentes = ontem.items.filter((o) => o.status === "noRecord" || (o.status === "missed" && !o.recorded));

    const ofensiva =
      `Ofensiva geral: ${dias(s.streak.days)}` +
      (s.streak.keptToday ? ", mantida hoje" : s.streak.atRisk ? ", em risco: registre 1 item hoje" : "") +
      (s.metGoalToday ? " · meta geral batida hoje" : "");
    const linhas = [
      `Hoje ${dia(hoje.date)} · agora ${horaLocal(hoje.now, hoje.timezone)} · fuso ${hoje.timezone}`,
      `Progresso do dia ${Math.round(s.progress * 100)}% · meta batida em ${s.habitsMetGoal} de ` +
        `${s.activeHabits} hábitos ativos hoje · ofensiva mantida em ${s.habitsKept}` +
        (s.restDay ? " · hoje é folga de todos os hábitos" : ""),
      ofensiva,
      "",
      "## Itens de hoje",
      ...(hoje.items.length ? hoje.items.map(linhaDaOcorrencia) : ["Nada na agenda hoje."]),
      "",
      "## Hábitos",
      ...(hoje.habits.length ? hoje.habits.map(linhaDoHabito) : ["Nenhum hábito ativo (crie com create_habit)."]),
      "",
      `## Pendências de ontem, ${dia(s.yesterday.date)}`,
    ];
    if (pendentes.length) {
      linhas.push(
        ...pendentes.map(linhaDaOcorrencia),
        "Ontem ainda conta: check_in(itemId, date, result) ou complete_activity(itemId, date).",
      );
    } else {
      linhas.push("Nada pendente.");
    }
    return { texto: linhas.join("\n") };
  },
});

export const registrarGetToday = registrador(getToday);
