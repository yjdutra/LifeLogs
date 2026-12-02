import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { carregarEnvLocal, PASTA_DA_API, urlDoBancoDeTeste } from "./banco-de-teste.js";

/**
 * Roda uma vez, antes de toda a suíte: aplica as migrações no banco de teste
 * (`prisma migrate deploy` cria o banco se ele ainda não existir). Sem isso, um
 * teste que dependa de tabela nova falharia contra um banco desatualizado.
 */
export default function setup(): void {
  carregarEnvLocal();
  const url = urlDoBancoDeTeste();

  execFileSync(resolve(PASTA_DA_API, "node_modules/.bin/prisma"), ["migrate", "deploy"], {
    cwd: PASTA_DA_API,
    env: { ...process.env, DATABASE_URL: url },
    stdio: "inherit",
  });
}
