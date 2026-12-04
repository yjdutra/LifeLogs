import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import type { DeviceTestResponse, RegisterDeviceRequest } from "@lifelogs/shared";
import type { NotificationResponse } from "expo-notifications";
import { Linking } from "react-native";

import { cliente as clientePadrao, type ClienteDaApi } from "@/api/cliente";
import { CANAL_LEMBRETES, ROTAS } from "@/api/contrato";

import { logDev, notificacoesNativas } from "./modulo";

/**
 * Push dos lembretes (decisão 2026-12-04-notificacoes-v1): FCM direto da API, sem Expo Push.
 * O app só (1) cria o canal, (2) pede a permissão, (3) manda o token FCM nativo para
 * `POST /devices` e o tira no logout, e (4) abre o link que vem no toque. Quem decide quando
 * avisar é o servidor. Fora do Android com push (web, Expo Go, sem google-services.json),
 * tudo falha em silêncio (só log de desenvolvimento).
 */

/** Último token registrado na conta, para o `DELETE /devices/:token` do logout. */
const CHAVE_TOKEN = "lifelogs.pushToken";
/** A folha "Quer aviso...?" já apareceu uma vez (§6.2): depois, só o aviso discreto. */
const CHAVE_PERGUNTADO = "lifelogs.notificacoesPerguntadas";

/**
 * - `concedida`: pode notificar;
 * - `perguntar`: o Android ainda deixa pedir (Android 13+, antes de negar de vez);
 * - `negada`: só nos ajustes do sistema;
 * - `indisponivel`: este ambiente não tem push (web, Expo Go).
 */
export type Permissao = "concedida" | "perguntar" | "negada" | "indisponivel";

type Cliente = Pick<ClienteDaApi, "requisitar">;

function dePermissao(p: { granted: boolean; canAskAgain: boolean }): Permissao {
  if (p.granted) return "concedida";
  return p.canAskAgain ? "perguntar" : "negada";
}

/** Na abertura do app: canal "lembretes" e mostrar a notificação também com o app aberto. */
export async function prepararNotificacoes(): Promise<void> {
  const n = notificacoesNativas();
  if (!n) return;
  try {
    n.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    await n.setNotificationChannelAsync(CANAL_LEMBRETES, {
      name: "Lembretes",
      description: "Avisos antes dos seus eventos e atividades",
      importance: n.AndroidImportance.HIGH,
    });
  } catch (e) {
    logDev("canal não criado", e);
  }
}

export async function lerPermissao(): Promise<Permissao> {
  const n = notificacoesNativas();
  if (!n) return "indisponivel";
  try {
    return dePermissao(await n.getPermissionsAsync());
  } catch (e) {
    logDev("permissão ilegível", e);
    return "indisponivel";
  }
}

/** Pede o POST_NOTIFICATIONS (Android 13+; antes disso já vem concedida). */
export async function pedirPermissao(): Promise<Permissao> {
  const n = notificacoesNativas();
  if (!n) return "indisponivel";
  try {
    await AsyncStorage.setItem(CHAVE_PERGUNTADO, "1");
    return dePermissao(await n.requestPermissionsAsync());
  } catch (e) {
    logDev("pedido de permissão falhou", e);
    return lerPermissao();
  }
}

/** Se a folha explicativa ainda não apareceu (só na 1ª vez que liga o "Avisar"). */
export async function devePerguntar(): Promise<boolean> {
  if ((await lerPermissao()) !== "perguntar") return false;
  return (await AsyncStorage.getItem(CHAVE_PERGUNTADO).catch(() => "1")) === null;
}

export async function marcarPerguntado(): Promise<void> {
  await AsyncStorage.setItem(CHAVE_PERGUNTADO, "1").catch(() => undefined);
}

/**
 * Depois do login e a cada abertura com sessão: com a permissão concedida, manda o token
 * FCM nativo para a conta. Devolve o token registrado ou `null` (sem push, sem permissão,
 * sem Firebase ou API fora do ar), sem nunca lançar.
 */
export async function registrarAparelho(cliente: Cliente = clientePadrao): Promise<string | null> {
  const n = notificacoesNativas();
  if (!n) {
    logDev("sem push neste ambiente (web, iOS ou Expo Go)");
    return null;
  }
  try {
    if ((await lerPermissao()) !== "concedida") return null;
    // Sem google-services.json no build, isto lança ("FirebaseApp is not initialized").
    const { data: token } = await n.getDevicePushTokenAsync();
    if (typeof token !== "string" || !token) return null;
    const corpo: RegisterDeviceRequest = { token, platform: "android" };
    await cliente.requisitar(ROTAS.aparelhos, { metodo: "POST", corpo });
    await AsyncStorage.setItem(CHAVE_TOKEN, token);
    return token;
  } catch (e) {
    logDev("aparelho não registrado", e);
    return null;
  }
}

/**
 * Logout: tira o aparelho da conta (`DELETE /devices/:token`) ANTES de esquecer a sessão,
 * sem segurar a saída mais que `limiteMs` nem falhar por ela.
 */
export async function esquecerAparelho(cliente: Cliente = clientePadrao, limiteMs = 3000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const token = await AsyncStorage.getItem(CHAVE_TOKEN);
    if (!token) return;
    await AsyncStorage.removeItem(CHAVE_TOKEN);
    const limite = new Promise<void>((resolver) => {
      timer = setTimeout(resolver, limiteMs);
    });
    await Promise.race([cliente.requisitar(ROTAS.aparelho(token), { metodo: "DELETE" }), limite]);
  } catch (e) {
    logDev("aparelho não removido da conta", e);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * "Enviar notificação de teste" (`POST /devices/test`): antes, garante este aparelho na
 * conta. Sem aparelho ativo (ou envio desligado no servidor) a API devolve 422, que sobe
 * como erro para a tela mostrar a mensagem dela.
 */
export async function enviarTeste(cliente: Cliente = clientePadrao): Promise<DeviceTestResponse> {
  await registrarAparelho(cliente);
  return cliente.requisitar<DeviceTestResponse>(ROTAS.testeDePush, { metodo: "POST", corpo: {} });
}

/** "Abrir ajustes do Android": as notificações do app; sem isso, a tela do app. */
export async function abrirAjustesDoAndroid(): Promise<void> {
  const pacote = Constants.expoConfig?.android?.package;
  try {
    if (!pacote) throw new Error("sem package");
    await Linking.sendIntent("android.settings.APP_NOTIFICATION_SETTINGS", [
      { key: "android.provider.extra.APP_PACKAGE", value: pacote },
    ]);
  } catch {
    await Linking.openSettings().catch(() => undefined);
  }
}

// ---------------------------------------------------------------- toque na notificação

const ESQUEMA = "lifelogs://";
/** Caminho e query só com caracteres seguros (sem "..", sem outro esquema). */
const CAMINHO_SEGURO = /^[A-Za-z0-9][A-Za-z0-9/_-]*(\?[A-Za-z0-9=&_.%-]*)?$/;

/** `lifelogs://item/abc?data=2026-12-04` → `/item/abc?data=2026-12-04`; outro link → null. */
export function rotaDoLink(url: unknown): string | null {
  if (typeof url !== "string" || !url.startsWith(ESQUEMA)) return null;
  const caminho = url.slice(ESQUEMA.length);
  if (!CAMINHO_SEGURO.test(caminho) || caminho.includes("..")) return null;
  return `/${caminho}`;
}

type RespostaParcial = {
  notification?: {
    request?: {
      content?: { data?: Record<string, unknown> | null } | null;
      trigger?: unknown;
    } | null;
  } | null;
} | null;

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A rota do toque. Mensagem FCM direta (não Expo Push): o `data` dela (`PushData` do shared)
 * chega como está em `content.data` (app aberto ou em segundo plano);
 * `trigger.remoteMessage.data` é a reserva. O link leva a data ORIGINAL da ocorrência; se
 * ela foi movida, `date` (onde cai) vai junto como `dia`, para achar o dia certo.
 */
export function rotaDaResposta(r: NotificationResponse | RespostaParcial): string | null {
  const pedido = r?.notification?.request;
  const gatilho = pedido?.trigger as { remoteMessage?: { data?: Record<string, unknown> } } | null | undefined;
  for (const data of [pedido?.content?.data, gatilho?.remoteMessage?.data]) {
    const rota = rotaDoLink(data?.url);
    if (!rota) continue;
    const dia = data?.date;
    const movida = typeof dia === "string" && DATA.test(dia) && dia !== data?.originalDate;
    return movida && rota.startsWith("/item/") ? `${rota}${rota.includes("?") ? "&" : "?"}dia=${dia}` : rota;
  }
  return null;
}
