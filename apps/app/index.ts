/**
 * Entrada do bundle: o app (Expo Router) e, no APK Android, a tarefa do widget de ofensiva.
 * A tarefa roda em segundo plano (HeadlessJS) com este mesmo bundle, mesmo com o app fechado.
 */
import "expo-router/entry";

import { registrarWidget } from "./src/widget/registrar";

registrarWidget();
