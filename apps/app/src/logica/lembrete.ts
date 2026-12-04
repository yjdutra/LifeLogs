/** Antecedências do "Avisar" (§3.10): Na hora · 5 · 10 · 15 · 30 · 60 min. */
export const ANTECEDENCIAS = [0, 5, 10, 15, 30, 60] as const;
/** Ao ligar o "Avisar". */
export const ANTECEDENCIA_PADRAO = 10;

/** Rótulo do chip de antecedência: 0 → "Na hora", 10 → "10 min", 120 → "2 h", 90 → "1 h 30". */
export function rotuloDaAntecedencia(minutos: number): string {
  if (minutos === 0) return "Na hora";
  if (minutos <= 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `${h} h` : `${h} h ${m}`;
}

/** Linha da folha Item: "Aviso na hora" ou "Aviso 10 min antes". */
export function textoDoLembrete(minutos: number): string {
  return minutos === 0 ? "Aviso na hora" : `Aviso ${rotuloDaAntecedencia(minutos)} antes`;
}

/**
 * Chips do "Avisar". Se o item veio com outra antecedência (ex.: 20 min, posta por um agente),
 * ela aparece junto, no lugar dela, para não sumir ao editar.
 */
export function opcoesDeAntecedencia(atual: number | null): number[] {
  const base: number[] = [...ANTECEDENCIAS];
  if (atual !== null && !base.includes(atual)) base.push(atual);
  return base.sort((a, b) => a - b);
}
