/**
 * Como a BarraMeta se desenha: um segmento por ponto da meta do hábito. Acima da meta,
 * os pontos viram "extras" (contam no histórico, não no progresso do dia).
 */
export interface BarraMetaCalculada {
  /** Um item por ponto da meta; `true` = segmento cheio. */
  segmentos: boolean[];
  extras: number;
  metaBatida: boolean;
  falta: number;
  /** "3/4 · falta 1", "4/4" ou "4/4 · +2 extra". */
  rotulo: string;
}

export function calcularBarraMeta(pontos: number, meta: number): BarraMetaCalculada {
  const m = Math.max(1, Math.floor(meta));
  const p = Math.max(0, Math.floor(pontos));
  const cheios = Math.min(p, m);
  const extras = Math.max(0, p - m);
  const metaBatida = p >= m;
  const falta = m - cheios;
  let rotulo = `${cheios}/${m}`;
  if (!metaBatida) rotulo += ` · falta ${falta}`;
  else if (extras > 0) rotulo += ` · +${extras} extra`;
  return {
    segmentos: Array.from({ length: m }, (_, i) => i < cheios),
    extras,
    metaBatida,
    falta,
    rotulo,
  };
}
