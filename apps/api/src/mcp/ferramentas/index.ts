import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { OpcoesDasFerramentas } from "../ferramenta.js";
import { registrarBatch } from "./batch.js";
import { registrarCheckIn } from "./check-in.js";
import { registrarCompleteActivity } from "./complete-activity.js";
import { registrarConvertItem } from "./convert-item.js";
import { registrarCreateActivity } from "./create-activity.js";
import { registrarCreateEvent } from "./create-event.js";
import { registrarCreateHabit } from "./create-habit.js";
import { registrarDeleteItem } from "./delete-item.js";
import { registrarGetHabitHistory } from "./get-habit-history.js";
import { registrarGetStatus } from "./get-status.js";
import { registrarGetToday } from "./get-today.js";
import { registrarLinkHabit } from "./link-habit.js";
import { registrarListAgenda } from "./list-agenda.js";
import { registrarListHabits } from "./list-habits.js";
import { registrarLogHabit } from "./log-habit.js";
import { registrarUndoHabitLog } from "./undo-habit-log.js";
import { registrarUndoRecord } from "./undo-record.js";
import { registrarUnlinkHabit } from "./unlink-habit.js";
import { registrarUpdateHabit } from "./update-habit.js";
import { registrarUpdateItem } from "./update-item.js";

/**
 * Uma ferramenta por arquivo nesta pasta; cada uma exporta seu `registrar*` e
 * entra nesta lista. A ferramenta só valida, chama o domínio e formata texto.
 */
export const FERRAMENTAS: ReadonlyArray<(servidor: McpServer, opcoes: OpcoesDasFerramentas) => void> = [
  registrarGetStatus,
  // leitura
  registrarGetToday,
  registrarListAgenda,
  registrarListHabits,
  registrarGetHabitHistory,
  // agenda
  registrarCreateEvent,
  registrarCreateActivity,
  registrarUpdateItem,
  registrarDeleteItem,
  registrarConvertItem,
  registrarCompleteActivity,
  registrarCheckIn,
  registrarUndoRecord,
  // hábitos
  registrarCreateHabit,
  registrarUpdateHabit,
  registrarLinkHabit,
  registrarUnlinkHabit,
  registrarLogHabit,
  registrarUndoHabitLog,
  // lote
  registrarBatch,
];
