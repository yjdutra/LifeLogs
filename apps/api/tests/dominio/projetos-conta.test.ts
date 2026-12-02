import { describe, expect, it } from "vitest";
import { normalizarEmail } from "../../src/dominio/conta/index.js";
import {
  etapasIniciais,
  TAMANHO_MAXIMO_DO_DOCUMENTO,
  validarDocumento,
} from "../../src/dominio/projetos/index.js";
import { ErroDeDominio } from "../../src/lib/erros.js";

describe("projetos", () => {
  it("projeto novo nasce com A fazer · Fazendo · Feito, em ordem", () => {
    expect(etapasIniciais()).toEqual([
      { nome: "A fazer", ordem: 0 },
      { nome: "Fazendo", ordem: 1 },
      { nome: "Feito", ordem: 2 },
    ]);
    // Cada chamada devolve objetos novos (quem grava pode mexer sem afetar a próxima).
    expect(etapasIniciais()).not.toBe(etapasIniciais());
  });

  it("documento até 20 MB", () => {
    const doc = { nome: "foto.png", tipo: "image/png", tamanhoBytes: TAMANHO_MAXIMO_DO_DOCUMENTO };
    expect(() => validarDocumento(doc)).not.toThrow();
    expect(() => validarDocumento({ ...doc, tamanhoBytes: doc.tamanhoBytes + 1 })).toThrow(/20 MB/);
    expect(() => validarDocumento({ ...doc, tipo: "png" })).toThrow(ErroDeDominio);
    expect(() => validarDocumento({ ...doc, nome: " " })).toThrow(ErroDeDominio);
  });
});

describe("conta", () => {
  it("e-mail normalizado", () => {
    expect(normalizarEmail("  Yuri@Exemplo.COM ")).toBe("yuri@exemplo.com");
  });
});
