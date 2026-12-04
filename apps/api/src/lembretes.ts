import type { FastifyInstance } from "fastify";
import { RelogioDeLembretes } from "./dominio/notificacoes/index.js";
import type { RemetenteDePush } from "./lib/fcm.js";
import type { Relogio } from "./rotas/autenticacao.js";

/** Uma volta por minuto, em cada instância (o dedupe entre elas é do banco). */
export const INTERVALO_DO_RELOGIO_MS = 60_000;

/**
 * Liga o relógio dos lembretes no ciclo de vida do app: primeira volta quando o app fica
 * pronto (recupera o que venceu durante o deploy, até o atraso máximo), depois a cada
 * minuto; `close` para o timer e espera a volta em curso. Os testes não ligam isto: chamam
 * `RelogioDeLembretes.volta` direto, com relógio e remetente próprios.
 */
export function ligarRelogioDosLembretes(
  app: FastifyInstance,
  opcoes: { remetente: RemetenteDePush | null; relogio: Relogio },
): void {
  const log = app.log.child({ modulo: "lembretes" });
  const relogio = new RelogioDeLembretes(opcoes.remetente, log);
  let timer: NodeJS.Timeout | null = null;
  let emCurso: Promise<unknown> = Promise.resolve();

  const volta = () => {
    emCurso = relogio.volta(opcoes.relogio()).catch((err: unknown) => {
      log.error({ err }, "volta dos lembretes falhou");
    });
  };

  app.addHook("onReady", async () => {
    volta();
    timer = setInterval(volta, INTERVALO_DO_RELOGIO_MS);
    timer.unref();
  });
  app.addHook("onClose", async () => {
    if (timer) clearInterval(timer);
    await emCurso;
  });
}
