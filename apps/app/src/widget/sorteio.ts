import type { DataCivil } from "@/dados/tipos";
import { somarDias } from "@/lib/datas";

import { type ArteId, type EstadoDaOfensiva, type Periodo, poolDe } from "./catalogo";

/**
 * Sorteio da arte (§2.9). A chave é `data local|estado|período`:
 * - chave já guardada → a mesma arte (não troca nas atualizações do mesmo período, e voltar a
 *   um estado no mesmo período, ex.: desfazer, reaproveita a arte dele);
 * - chave nova → sorteia no pool, sem as artes que saíram ontem no mesmo período (qualquer
 *   estado); se não sobrar nenhuma (pools de 1), usa o pool inteiro;
 * - o mapa guarda só as chaves de hoje e de ontem.
 */

/** Chave → arte sorteada. */
export type MapaDeSorteio = Record<string, ArteId>;

export const chaveDoSorteio = (data: DataCivil, estado: EstadoDaOfensiva, periodo: Periodo) =>
  `${data}|${estado}|${periodo}`;

/** Só as chaves de `hoje` e da véspera. */
export function podarSorteio(mapa: MapaDeSorteio, hoje: DataCivil): MapaDeSorteio {
  const ontem = somarDias(hoje, -1);
  const saida: MapaDeSorteio = {};
  for (const [chave, arte] of Object.entries(mapa)) {
    const data = chave.split("|")[0];
    if (data === hoje || data === ontem) saida[chave] = arte;
  }
  return saida;
}

export function sortearArte(
  mapaGuardado: MapaDeSorteio,
  hoje: DataCivil,
  estado: EstadoDaOfensiva,
  periodo: Periodo,
  aleatorio: () => number = Math.random,
): { arte: ArteId; mapa: MapaDeSorteio } {
  const mapa = podarSorteio(mapaGuardado, hoje);
  const pool = poolDe(estado, periodo);
  const chave = chaveDoSorteio(hoje, estado, periodo);
  const guardada = mapa[chave];
  // A arte guardada só vale se ainda for do pool (o catálogo pode ter mudado numa versão nova).
  if (guardada && pool.includes(guardada)) return { arte: guardada, mapa };

  const ontem = somarDias(hoje, -1);
  const deOntem = new Set(
    Object.entries(mapa)
      .filter(([k]) => {
        const [data, , p] = k.split("|");
        return data === ontem && p === periodo;
      })
      .map(([, arte]) => arte),
  );
  const livres = pool.filter((a) => !deOntem.has(a));
  const candidatos = livres.length > 0 ? livres : pool;
  const i = Math.min(candidatos.length - 1, Math.floor(aleatorio() * candidatos.length));
  const arte = candidatos[i] as ArteId;
  return { arte, mapa: { ...mapa, [chave]: arte } };
}
