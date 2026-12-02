import { buildApp } from "./app.js";
import { env } from "./lib/env.js";
import { prisma } from "./lib/prisma.js";

async function main(): Promise<void> {
  const app = await buildApp();

  // SIGINT + SIGTERM juntos (ou Ctrl+C duas vezes) não podem fechar tudo duas vezes.
  let encerrando = false;
  const encerrar = async (sinal: string): Promise<void> => {
    if (encerrando) return;
    encerrando = true;
    app.log.info({ sinal }, "encerrando");
    let codigo = 0;
    try {
      await app.close();
      await prisma.$disconnect();
    } catch (error) {
      app.log.error({ err: error }, "falha ao encerrar");
      codigo = 1;
    }
    process.exit(codigo);
  };

  process.on("SIGTERM", () => void encerrar("SIGTERM"));
  process.on("SIGINT", () => void encerrar("SIGINT"));

  await app.listen({ port: env.PORT, host: env.HOST });
}

main().catch((error) => {
  console.error("falha ao subir a API", error);
  process.exit(1);
});
