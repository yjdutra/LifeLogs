import type { NotificationResponse } from "expo-notifications";
import { type Href, router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { logDev, notificacoesNativas } from "./modulo";
import {
  lerPermissao,
  pedirPermissao,
  type Permissao,
  prepararNotificacoes,
  registrarAparelho,
  rotaDaResposta,
} from "./push";

/** Toques já tratados (a abertura a frio chega pelo "último toque" e às vezes também pelo ouvinte). */
const tratadas = new Set<string>();

/** Na raiz do app, com ou sem sessão: canal "lembretes" e o comportamento em primeiro plano. */
export function usePrepararNotificacoes(): void {
  useEffect(() => {
    void prepararNotificacoes();
  }, []);
}

/**
 * Dentro da sessão (montado no layout de `(app)`, então roda depois do login e a cada
 * abertura com sessão):
 * - registra o token FCM na conta (e de novo se o FCM trocar o token);
 * - abre o link do toque na notificação, com o app fechado (último toque) ou aberto (ouvinte).
 */
export function useNotificacoesDaSessao(navegar: (rota: string) => void = (r) => router.push(r as Href)): void {
  const navegarRef = useRef(navegar);
  navegarRef.current = navegar;

  useEffect(() => {
    void registrarAparelho();
    const n = notificacoesNativas();
    if (!n) return;
    let vivo = true;

    const abrir = (r: NotificationResponse | null) => {
      if (!r || !vivo) return;
      const id = r.notification.request.identifier ?? String(r.notification.date);
      if (tratadas.has(id)) return;
      tratadas.add(id);
      // Sem isto, um novo login (o layout monta de novo) reabriria o mesmo item.
      n.clearLastNotificationResponseAsync().catch(() => undefined);
      const rota = rotaDaResposta(r);
      if (rota) navegarRef.current(rota);
      else logDev("toque sem link conhecido", r.notification.request.content.data);
    };

    n.getLastNotificationResponseAsync()
      .then(abrir)
      .catch((e) => logDev("último toque ilegível", e));
    const toque = n.addNotificationResponseReceivedListener(abrir);
    const token = n.addPushTokenListener(() => void registrarAparelho());
    return () => {
      vivo = false;
      toque.remove();
      token.remove();
    };
  }, []);
}

/**
 * Status da permissão, relido quando o app volta ao primeiro plano (o usuário pode ter
 * mudado nos ajustes do Android). `pedir` registra o aparelho se vier concedida.
 */
export function usePermissaoDeNotificacao() {
  const [permissao, setPermissao] = useState<Permissao | null>(null);
  const montado = useRef(true);
  const anterior = useRef<Permissao | null>(null);

  const atualizar = useCallback(async () => {
    const p = await lerPermissao();
    // Liberada nos ajustes do Android com a tela aberta: registra o aparelho na hora.
    if (p === "concedida" && anterior.current !== null && anterior.current !== "concedida") {
      void registrarAparelho();
    }
    anterior.current = p;
    if (montado.current) setPermissao(p);
    return p;
  }, []);

  useEffect(() => {
    montado.current = true;
    void atualizar();
    const sub = AppState.addEventListener("change", (estado) => {
      if (estado === "active") void atualizar();
    });
    return () => {
      montado.current = false;
      sub.remove();
    };
  }, [atualizar]);

  const pedir = useCallback(async () => {
    const p = await pedirPermissao();
    anterior.current = p;
    if (montado.current) setPermissao(p);
    if (p === "concedida") void registrarAparelho();
    return p;
  }, []);

  return { permissao, atualizar, pedir };
}

/** Para testes. */
export function esquecerToquesTratados(): void {
  tratadas.clear();
}
