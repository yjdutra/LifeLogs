/**
 * Endereço da API. `EXPO_PUBLIC_API_URL` é embutido no bundle na hora do build:
 * - desenvolvimento (Expo Go por USB): padrão http://localhost:3340, com
 *   `adb reverse tcp:3340 tcp:3340` para o celular alcançar a API da máquina;
 * - APK: scripts/build-apk.sh passa a URL de produção.
 */
export const URL_DE_PRODUCAO = "https://api-production-d1fe592d.up.railway.app";
export const URL_PADRAO_DEV = "http://localhost:3340";

/** Sem barra no fim, para juntar com caminhos que começam com "/". */
export function urlDaApi(valor = process.env.EXPO_PUBLIC_API_URL): string {
  const url = valor?.trim() || URL_PADRAO_DEV;
  return url.replace(/\/+$/, "");
}

/** Tempo máximo de uma requisição antes de virar erro de "tempo". */
export const TEMPO_LIMITE_MS = 15_000;
