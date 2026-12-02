import { z } from "zod";

/** Tamanho mínimo da chave do /mcp (`openssl rand -hex 32` gera 64 caracteres). */
export const TAMANHO_MINIMO_DO_MCP_TOKEN = 32;

/** Hostname sem esquema, caminho nem porta: `api.exemplo.com`, `localhost`, `[::1]`. */
const HOSTNAME = /^(\[[0-9a-f:.]+\]|[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*)$/;

/** Variável vazia (`MCP_TOKEN=`) conta como ausente. */
const vazioEhAusente = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** `"a.com, B.com"` → `["a.com", "b.com"]`. */
const listaDeHosts = z
  .string()
  .transform((valor) =>
    valor
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h !== ""),
  )
  .pipe(
    z
      .array(z.string().regex(HOSTNAME, "use só o hostname, sem http://, caminho ou porta"))
      .min(1, "informe ao menos um hostname"),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3340),
    // Local por padrão; no Railway configure HOST=0.0.0.0.
    HOST: z.string().default("127.0.0.1"),
    DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória"),
    // Chave do /mcp (`Authorization: Bearer <MCP_TOKEN>`). Opcional fora de produção.
    // Nenhuma mensagem daqui repete o valor.
    MCP_TOKEN: z.preprocess(
      vazioEhAusente,
      z
        .string()
        .min(
          TAMANHO_MINIMO_DO_MCP_TOKEN,
          `MCP_TOKEN precisa de ao menos ${TAMANHO_MINIMO_DO_MCP_TOKEN} caracteres`,
        )
        .optional(),
    ),
    // Hostnames aceitos no Host/Origin do /mcp, separados por vírgula. Ausente fora de
    // produção = só a própria máquina (`HOSTS_LOCAIS` do plugin).
    MCP_ALLOWED_HOSTS: z.preprocess(vazioEhAusente, listaDeHosts.optional()),
  })
  .superRefine((dados, ctx) => {
    if (dados.NODE_ENV !== "production") return;
    if (!dados.MCP_TOKEN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["MCP_TOKEN"],
        message: "MCP_TOKEN é obrigatória em produção (o /mcp não pode ficar aberto)",
      });
    }
    if (!dados.MCP_ALLOWED_HOSTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["MCP_ALLOWED_HOSTS"],
        message: "MCP_ALLOWED_HOSTS é obrigatória em produção (domínio público da API)",
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  throw new Error(`Configuração inválida:\n${issues.join("\n")}`);
}

export const env = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
};

export type Env = typeof env;
