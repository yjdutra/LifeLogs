import { existsSync } from "node:fs";
import { resolve } from "node:path";

/** Pasta do pacote da API (onde ficam `.env` e `prisma/`). */
export const PASTA_DA_API = resolve(import.meta.dirname, "..");

/** Carrega `apps/api/.env`, se existir. Variável já definida no ambiente (CI) prevalece. */
export function carregarEnvLocal(): void {
  const arquivo = resolve(PASTA_DA_API, ".env");
  if (existsSync(arquivo)) process.loadEnvFile(arquivo);
}

/**
 * URL do banco dos testes, vinda de `TEST_DATABASE_URL`. Recusa qualquer banco cujo
 * nome não termine em `_test`: a suíte grava e apaga dados, e nunca pode cair no
 * banco de desenvolvimento (nem no de produção) por engano.
 */
export function urlDoBancoDeTeste(ambiente: NodeJS.ProcessEnv = process.env): string {
  const url = ambiente.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL não definida. Veja apps/api/.env.example (banco lifelogs_test).",
    );
  }

  let nome: string;
  try {
    nome = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    throw new Error("TEST_DATABASE_URL inválida: não é uma URL.");
  }

  if (!nome.endsWith("_test")) {
    throw new Error(
      `Recusando rodar os testes: o banco de TEST_DATABASE_URL ("${nome}") não termina em _test.`,
    );
  }
  return url;
}
