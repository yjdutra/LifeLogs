import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Onde o refresh token mora entre aberturas do app: Keystore do Android / Keychain do iOS
 * (`expo-secure-store`). No web (só prévia) não há armazenamento seguro: usa localStorage.
 * O access token nunca é gravado; fica só em memória no cliente.
 */
export interface ArmazenamentoDeToken {
  ler(): Promise<string | null>;
  gravar(valor: string): Promise<void>;
  apagar(): Promise<void>;
}

const CHAVE = "lifelogs.refreshToken";

const web: ArmazenamentoDeToken = {
  ler: async () => globalThis.localStorage?.getItem(CHAVE) ?? null,
  gravar: async (v) => globalThis.localStorage?.setItem(CHAVE, v),
  apagar: async () => globalThis.localStorage?.removeItem(CHAVE),
};

const nativo: ArmazenamentoDeToken = {
  ler: () => SecureStore.getItemAsync(CHAVE),
  gravar: (v) => SecureStore.setItemAsync(CHAVE, v),
  apagar: () => SecureStore.deleteItemAsync(CHAVE),
};

export const armazenamentoSeguro: ArmazenamentoDeToken = Platform.OS === "web" ? web : nativo;

/** Para testes: guarda em memória. */
export function armazenamentoEmMemoria(inicial: string | null = null): ArmazenamentoDeToken & { valor: string | null } {
  const a = {
    valor: inicial,
    ler: async () => a.valor,
    gravar: async (v: string) => {
      a.valor = v;
    },
    apagar: async () => {
      a.valor = null;
    },
  };
  return a;
}
