import { regraViolada } from "../../lib/erros.js";

/** Limite por arquivo (decisão 2026-12-02, regras da v1). O banco tem o mesmo CHECK. */
export const TAMANHO_MAXIMO_DO_DOCUMENTO = 20 * 1024 * 1024;

export function validarDocumento(doc: { nome: string; tipo: string; tamanhoBytes: number }): void {
  if (doc.nome.trim().length === 0) throw regraViolada("O nome do arquivo é obrigatório.");
  if (!/^[\w.+-]+\/[\w.+-]+$/.test(doc.tipo)) throw regraViolada("Tipo de arquivo inválido.");
  if (!Number.isInteger(doc.tamanhoBytes) || doc.tamanhoBytes < 0) {
    throw regraViolada("Tamanho de arquivo inválido.");
  }
  if (doc.tamanhoBytes > TAMANHO_MAXIMO_DO_DOCUMENTO) {
    throw regraViolada("O arquivo passa de 20 MB.");
  }
}
