import AsyncStorage from "@react-native-async-storage/async-storage";

import { IDS_DAS_ARTES } from "./catalogo";
import type { LeituraDaOfensiva } from "./estado";
import type { MapaDeSorteio } from "./sorteio";

/**
 * O que o widget guarda no aparelho (AsyncStorage, o mesmo processo do app):
 * - a última leitura boa da ofensiva (para sem conexão, §2.11);
 * - o mapa do sorteio das artes (§2.9).
 * Nada aqui é segredo: a sessão continua só no secure-store, com o cliente da API.
 */

const CHAVE_LEITURA = "lifelogs.widget.leitura";
const CHAVE_SORTEIO = "lifelogs.widget.sorteio";

function ehLeitura(v: unknown): v is LeituraDaOfensiva {
  const l = v as Partial<LeituraDaOfensiva> | null;
  return (
    !!l &&
    typeof l.data === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(l.data) &&
    typeof l.fuso === "string" &&
    typeof l.dias === "number" &&
    typeof l.mantidaHoje === "boolean" &&
    typeof l.folgaHoje === "boolean" &&
    typeof l.lidoEm === "number"
  );
}

async function lerJson(chave: string): Promise<unknown> {
  try {
    const texto = await AsyncStorage.getItem(chave);
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}

export async function lerLeitura(): Promise<LeituraDaOfensiva | null> {
  const v = await lerJson(CHAVE_LEITURA);
  return ehLeitura(v) ? v : null;
}

export async function gravarLeitura(l: LeituraDaOfensiva): Promise<void> {
  await AsyncStorage.setItem(CHAVE_LEITURA, JSON.stringify(l)).catch(() => undefined);
}

export async function lerSorteio(): Promise<MapaDeSorteio> {
  const v = await lerJson(CHAVE_SORTEIO);
  if (!v || typeof v !== "object") return {};
  const saida: MapaDeSorteio = {};
  for (const [k, arte] of Object.entries(v as Record<string, unknown>)) {
    if (typeof arte === "string" && (IDS_DAS_ARTES as string[]).includes(arte)) saida[k] = arte as MapaDeSorteio[string];
  }
  return saida;
}

export async function gravarSorteio(m: MapaDeSorteio): Promise<void> {
  await AsyncStorage.setItem(CHAVE_SORTEIO, JSON.stringify(m)).catch(() => undefined);
}

/** Ao sair da conta: o widget esquece a ofensiva de quem saiu. */
export async function limparTudo(): Promise<void> {
  await AsyncStorage.multiRemove([CHAVE_LEITURA, CHAVE_SORTEIO]).catch(() => undefined);
}
