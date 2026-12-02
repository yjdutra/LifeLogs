import { type Cores, coresClaro, coresEscuro } from "../tokens";

/** Razão de contraste WCAG 2.x. AA: 4,5 para texto normal; 3 para texto grande (≥ 18,66 px negrito ou 24 px). */
function luminancia(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const canais = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (canais[0] ?? 0) + 0.7152 * (canais[1] ?? 0) + 0.0722 * (canais[2] ?? 0);
}
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

const TEMAS: [string, Cores][] = [
  ["escuro", coresEscuro],
  ["claro", coresClaro],
];
const FUNDOS = ["fundo", "superficie", "superficieElevada", "chipFundo"] as const;

describe("contraste AA dos tokens", () => {
  it("a própria conta confere com valores conhecidos", () => {
    expect(contraste("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contraste("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });

  it.each(TEMAS)("texto e textoSecundario passam AA em todo fundo (%s)", (_, c) => {
    for (const f of FUNDOS) {
      expect(contraste(c.texto, c[f])).toBeGreaterThanOrEqual(4.5);
      expect(contraste(c.textoSecundario, c[f])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(TEMAS)("acento e sobreAcento (botão primário, FAB) passam AA (%s)", (_, c) => {
    expect(contraste(c.sobreAcento, c.acento)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(c.acento, c.superficie)).toBeGreaterThanOrEqual(4.5);
  });

  // textoTerciario é usado como TEXTO ("Sem dados neste mês", letras da semana, selo cinza).
  it.each(TEMAS)("textoTerciario como texto passa AA em todo fundo (%s)", (_, c) => {
    for (const f of FUNDOS) expect(contraste(c.textoTerciario, c[f])).toBeGreaterThanOrEqual(4.5);
  });

  // Claro: número do SeloOfensiva (13 px) em fogo sobre fogoSuave; "4/4" em sucesso.
  it.each(TEMAS)("fogo sobre fogoSuave e superfície, sucesso sobre superfície e sucessoSuave (%s)", (_, c) => {
    expect(contraste(c.fogo, c.fogoSuave)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(c.fogo, c.superficie)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(c.sucesso, c.superficie)).toBeGreaterThanOrEqual(4.5);
    expect(contraste(c.sucesso, c.sucessoSuave)).toBeGreaterThanOrEqual(4.5);
  });

  // Número (15 px negrito) no dia "meta" do calendário e chip "RECORDE": texto em
  // sobreFogo (no lugar do branco fixo, que dava 2,4 no escuro).
  it.each(TEMAS)("sobreFogo sobre fogo passa AA (%s)", (_, c) => {
    expect(contraste(c.sobreFogo, c.fogo)).toBeGreaterThanOrEqual(4.5);
  });

  // Número de dia mantido sobre a faixa atual: as duas pontas do gradiente.
  it.each(TEMAS)("sobreGradiente passa AA nas duas pontas do gradiente de fogo (%s)", (_, c) => {
    for (const ponta of c.fogoGradiente) expect(contraste(c.sobreGradiente, ponta)).toBeGreaterThanOrEqual(4.5);
  });
});
