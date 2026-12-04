import { z } from "zod";

/** Tamanho mínimo da chave do /mcp (`openssl rand -hex 32` gera 64 caracteres). */
export const TAMANHO_MINIMO_DO_MCP_TOKEN = 32;

/** Tamanho mínimo do segredo que assina os access tokens. */
export const TAMANHO_MINIMO_DO_AUTH_SECRET = 32;

/**
 * Segredo fixo de dev/test: público (está no código), por isso produção recusa subir sem
 * `AUTH_SECRET` próprio.
 */
const AUTH_SECRET_DE_DESENVOLVIMENTO = "lifelogs-dev-auth-secret-nunca-use-em-producao";

/** Origens do app web em dev (prévia Expo em 8081) quando `CORS_ORIGINS` não vem. */
const ORIGENS_DE_DESENVOLVIMENTO = ["http://localhost:8081", "http://127.0.0.1:8081"];

/** Hostname sem esquema, caminho nem porta: `api.exemplo.com`, `localhost`, `[::1]`. */
const HOSTNAME = /^(\[[0-9a-f:.]+\]|[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*)$/;

/** Variável vazia (`MCP_TOKEN=`) conta como ausente. */
const vazioEhAusente = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/**
 * Conta de serviço do Firebase (o JSON baixado no console), só o que o envio usa. A
 * chave privada assina o JWT do OAuth (src/lib/fcm.ts); nenhuma mensagem a repete.
 */
const contaDeServicoSchema = z.object({
  project_id: z.string().min(1),
  client_email: z.string().email(),
  private_key: z.string().includes("PRIVATE KEY"),
  token_uri: z.string().url().default("https://oauth2.googleapis.com/token"),
});

export type ContaDeServicoDoFcm = z.infer<typeof contaDeServicoSchema>;

/** Base64 do JSON da conta de serviço → objeto. Erro sem repetir o valor. */
const contaDeServicoEmBase64 = z.string().transform((valor, ctx) => {
  try {
    const json: unknown = JSON.parse(Buffer.from(valor.trim(), "base64").toString("utf8"));
    const conta = contaDeServicoSchema.safeParse(json);
    if (conta.success) return conta.data;
  } catch {
    // cai na mensagem abaixo
  }
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    message:
      "FCM_SERVICE_ACCOUNT_JSON precisa ser o JSON da conta de serviço do Firebase em base64 " +
      "(com project_id, client_email e private_key)",
  });
  return z.NEVER;
});

/** `true/false/1/0/sim/não` → booleano. */
const booleano = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => ["true", "false", "1", "0", "sim", "nao", "não"].includes(v), "use true ou false")
  .transform((v) => ["true", "1", "sim"].includes(v));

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
    // Assina os access tokens (HMAC-SHA256). Obrigatório em produção; em dev/test, um
    // padrão público. Gere com `openssl rand -hex 32`. Nenhuma mensagem repete o valor.
    AUTH_SECRET: z.preprocess(
      vazioEhAusente,
      z
        .string()
        .min(
          TAMANHO_MINIMO_DO_AUTH_SECRET,
          `AUTH_SECRET precisa de ao menos ${TAMANHO_MINIMO_DO_AUTH_SECRET} caracteres`,
        )
        .optional(),
    ),
    // Origens do navegador aceitas no REST (CORS), separadas por vírgula, com esquema:
    // `http://localhost:8081`. Ausente: as da prévia web em dev; nenhuma em produção.
    // O app nativo não precisa (não é navegador).
    CORS_ORIGINS: z.preprocess(
      vazioEhAusente,
      z
        .string()
        .transform((v) =>
          v
            .split(",")
            .map((o) => o.trim())
            .filter((o) => o !== ""),
        )
        .pipe(z.array(z.string().regex(/^https?:\/\/[^/\s]+$/, "use esquema://host[:porta]")))
        .optional(),
    ),
    // Quantos proxies confiáveis há na frente da API (Railway: 1). O IP do cliente é o
    // que o proxy mais próximo anotou no X-Forwarded-For; o resto do header (forjável)
    // é ignorado. 0 = sem proxy: o IP é o da conexão. Nunca "confiar em todos".
    TRUST_PROXY_HOPS: z.preprocess(vazioEhAusente, z.coerce.number().int().min(0).max(10).default(0)),
    // Com ela, `POST /auth/signup` só aceita este e-mail (comparado normalizado): fecha a
    // janela entre o deploy e o cadastro do dono. Obrigatória em produção; ausente em
    // dev/test: qualquer e-mail (conta única).
    SIGNUP_EMAIL: z.preprocess(
      vazioEhAusente,
      z
        .string()
        .trim()
        .toLowerCase()
        .email("SIGNUP_EMAIL precisa ser um e-mail")
        .optional(),
    ),
    // JSON da conta de serviço do Firebase em base64 (`base64 -w0 conta.json`): envia os
    // lembretes pelo FCM HTTP v1. Opcional: sem ela a API sobe, avisa no log e o relógio
    // só registra que não enviou. Nenhuma mensagem repete o valor.
    FCM_SERVICE_ACCOUNT_JSON: z.preprocess(vazioEhAusente, contaDeServicoEmBase64.optional()),
    // Relógio dos lembretes (uma volta por minuto em cada instância). Padrão: ligado,
    // menos em test (os testes chamam a volta com relógio e remetente próprios).
    LEMBRETES_ATIVOS: z.preprocess(vazioEhAusente, booleano.optional()),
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
    if (!dados.AUTH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["AUTH_SECRET"],
        message: "AUTH_SECRET é obrigatória em produção (assina os tokens de login)",
      });
    } else if (dados.AUTH_SECRET === AUTH_SECRET_DE_DESENVOLVIMENTO) {
      // O padrão de dev está no código (repositório público): quem o lê forja tokens.
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["AUTH_SECRET"],
        message: "AUTH_SECRET de produção não pode ser o padrão público de desenvolvimento",
      });
    }
    if (!dados.SIGNUP_EMAIL) {
      // Sem ela, com o banco vazio (deploy novo, banco recriado), o primeiro estranho que
      // achar a URL cria a conta única e, com ela, o que o agente do /mcp lê e grava.
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["SIGNUP_EMAIL"],
        message: "SIGNUP_EMAIL é obrigatória em produção (só o dono cria a conta)",
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  throw new Error(`Configuração inválida:\n${issues.join("\n")}`);
}

const isProd = parsed.data.NODE_ENV === "production";

export const env = {
  ...parsed.data,
  isProd,
  isTest: parsed.data.NODE_ENV === "test",
  /** Em produção é sempre o do ambiente (o schema exige). */
  AUTH_SECRET: parsed.data.AUTH_SECRET ?? AUTH_SECRET_DE_DESENVOLVIMENTO,
  CORS_ORIGINS: parsed.data.CORS_ORIGINS ?? (isProd ? [] : ORIGENS_DE_DESENVOLVIMENTO),
  LEMBRETES_ATIVOS: parsed.data.LEMBRETES_ATIVOS ?? parsed.data.NODE_ENV !== "test",
};

export type Env = typeof env;
