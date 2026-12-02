import { defineConfig } from "vitest/config";

/**
 * Testes de integração: sobem o Fastify inteiro e falam com o Postgres do
 * `TEST_DATABASE_URL` (banco lifelogs_test do docker compose). Sem mock de banco.
 * `globalSetup` aplica as migrações uma vez; `setupFiles` aponta o DATABASE_URL
 * para o banco de teste em cada arquivo, antes de importar a aplicação.
 */
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    setupFiles: ["tests/setup.ts"],
    // Uma suíte por vez: elas compartilham o mesmo banco.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
