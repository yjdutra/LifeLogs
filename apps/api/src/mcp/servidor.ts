import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { OpcoesDasFerramentas } from "./ferramenta.js";
import { FERRAMENTAS } from "./ferramentas/index.js";

/**
 * O que o agente lê ao conectar: as regras do LifeLogs que mudam como ele usa as
 * ferramentas. Espelha o domínio (decisões regras-v1, ofensiva-e-avisos, modelo-v1);
 * quem aplica as regras é o domínio, não este texto.
 */
export const INSTRUCOES = `LifeLogs: agenda e hábitos com pontos de um único usuário. Você age em nome dele; tudo que você cria ou registra leva a marca "criado por IA".

Formato: datas AAAA-MM-DD e horas HH:MM, sempre no fuso do usuário (as leituras dizem qual). Dias da semana por sigla: seg ter qua qui sex sab dom (ou mon tue wed thu fri sat sun).

Agenda
- Dois tipos. Evento: compromisso com hora (ou de dia inteiro); registra-se com check_in, fui (went) ou não fui (missed). Atividade: algo a fazer no dia, hora opcional; registra-se com complete_activity. convert_item troca o tipo.
- Ocorrência = itemId + date, a data ORIGINAL que a regra dá (não muda se ela for movida). É o que check_in, complete_activity, undo_record, update_item e delete_item pedem; as leituras mostram como itemId=… date=….
- Status por dia: feito · faltou (atividade passada sem conclusão, ou evento "não fui") · sem registro (evento passado sem check-in) · pendente (hoje ou futuro).
- Séries: diária (ou a cada N dias), dias da semana, semanal, a cada N semanas, mensal no dia N, mensal na Nª ou última semana; fim nunca, numa data ou após N vezes.
- Em série, update_item e delete_item pedem occurrenceDate e scope: this (só esta), following (esta e as seguintes), all (todas). "all" não mexe no passado: hora, dias e regra mudam de hoje em diante (a série se divide hoje); título e descrição mudam em todas. Quando update_item devolver ajustes que não acompanharam, avise o usuário.
- Dia futuro não se registra. Ocorrência registrada não vai para o futuro: desfaça antes de mover.
- Lembrete (reminderMinutesBefore em create_event, create_activity e update_item): push no celular do usuário N minutos antes do início (0 = na hora, até 1440); sem ele, nada é avisado (padrão null). Só item com hora: sem startTime é recusado, e tirar a hora de item com lembrete exige mandar reminderMinutesBefore null junto. Em série, segue o scope como o título (this = só esta ocorrência). O envio pode atrasar até ~1 min. As leituras mostram "lembrete N min antes" ou "lembrete na hora".

Hábitos e pontos
- Um item pode contar para vários hábitos, cada vínculo com a sua dificuldade: fácil (easy) 1 ponto, média (medium) 2, difícil (hard) 3. Concluir ou "fui" pontua em todos os hábitos do item; "não fui" só não pontua; desfazer tira os pontos.
- log_habit registra algo feito fora da agenda (avulso); undo_habit_log desfaz.
- Meta diária por hábito (padrão 4 pontos). Acima da meta conta no histórico, não no progresso do dia. Meta e dias ativos alterados valem de hoje em diante.
- Ofensiva do hábito: dias seguidos com ao menos 1 registro; dias fora dos dias ativos não quebram. Ofensiva geral: 1 item registrado em qualquer hábito mantém o dia.
- Só hoje e ontem mexem na ofensiva ("só ontem recupera"). Dias anteriores ficam congelados: registrar ou desfazer ali corrige o histórico de pontos, mas não muda ofensiva, meta do dia nem recordes.
- Arquivar (update_habit archived=true) tira o hábito do dia a dia sem apagar o histórico; arquivado não recebe vínculos nem registros novos. Não há exclusão de hábito.

Como trabalhar
- Leia antes de agir: get_today para o dia (inclui pendências de ontem), list_agenda(from, to) para um período de até 62 dias, list_habits para os habitIds, get_habit_history para pontos, metas e ofensivas no tempo.
- Use só ids e datas que vieram das respostas; toda resposta traz os do passo seguinte.
- delete_item exige o título exato do item junto com o id: leia o item antes. Se não conferir, nada é apagado.
- Para montar a semana ou várias mudanças, use batch: até 30 operações em ordem, parando no primeiro erro (as feitas continuam valendo); "$N" usa o id criado pela operação N.
- Erros de regra voltam como erro com a mensagem do LifeLogs: explique ao usuário e ajuste o pedido, não repita igual.
- Projetos e kanban ainda não existem no LifeLogs: não há ferramentas para eles.`;

/**
 * Fábrica, e não instância única: um `McpServer` conecta a um só transporte, e
 * o `/mcp` sem estado cria um par servidor + transporte por requisição.
 */
export function criarServidorMcp(opcoes: OpcoesDasFerramentas = { relogio: () => new Date() }): McpServer {
  const servidor = new McpServer({ name: "lifelogs", version: "0.1.0" }, { instructions: INSTRUCOES });
  for (const registrar of FERRAMENTAS) registrar(servidor, opcoes);
  return servidor;
}
