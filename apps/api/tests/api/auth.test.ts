import {
  authStatusResponseSchema,
  errorResponseSchema,
  meResponseSchema,
  sessionResponseSchema,
} from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { assinarAccessToken, senhaConfere } from "../../src/dominio/conta/index.js";
import { prisma } from "../../src/lib/prisma.js";
import { corpo, criarApp, limparBanco, Relogio } from "./apoio.js";

/**
 * Login de ponta a ponta: conta única, sessão com rotação de refresh, reuso que revoga,
 * logout, expiração do access token e limite de tentativas.
 */
const relogio = new Relogio();
let app: FastifyInstance;

const CADASTRO = {
  email: " Yuri@Exemplo.com ",
  password: "uma-senha-boa-123",
  name: "Yuri",
  timezone: "America/Sao_Paulo",
};

const post = (url: string, payload: object, headers: Record<string, string> = {}) =>
  app.inject({ method: "POST", url, payload, headers });
const get = (url: string, token?: string) =>
  app.inject({ method: "GET", url, headers: token ? { authorization: `Bearer ${token}` } : {} });

async function cadastrarELogar() {
  const res = await post("/auth/signup", CADASTRO);
  expect(res.statusCode).toBe(201);
  return sessionResponseSchema.parse(res.json());
}

beforeAll(async () => {
  app = await criarApp(relogio);
});

beforeEach(async () => {
  relogio.agora = new Date("2026-12-02T15:00:00.000Z");
  await limparBanco();
});

afterAll(async () => {
  await limparBanco();
  await app.close();
  await prisma.$disconnect();
});

describe("cadastro (conta única)", () => {
  it("status pede cadastro só enquanto não há usuário", async () => {
    expect(authStatusResponseSchema.parse((await get("/auth/status")).json())).toEqual({ needsSignup: true });
    await cadastrarELogar();
    expect(corpo(await get("/auth/status"))).toEqual({ needsSignup: false });
  });

  it("cria a conta (e-mail normalizado, senha com scrypt e sal) e já devolve a sessão", async () => {
    const sessao = await cadastrarELogar();
    expect(sessao.user).toMatchObject({ email: "yuri@exemplo.com", name: "Yuri", timezone: "America/Sao_Paulo" });
    expect(new Date(sessao.accessTokenExpiresAt).getTime() - relogio.agora.getTime()).toBe(15 * 60_000);

    const u = await prisma.usuario.findUniqueOrThrow({ where: { email: "yuri@exemplo.com" } });
    expect(u.senhaHash).toMatch(/^scrypt\$16384\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(u.senhaHash).not.toContain(CADASTRO.password);
    expect(await senhaConfere(CADASTRO.password, u.senhaHash)).toBe(true);
    expect(await senhaConfere("outra-senha-qualquer", u.senhaHash)).toBe(false);
    // Só o hash do refresh token vai para o banco.
    const s = await prisma.sessao.findFirstOrThrow({ where: { usuarioId: u.id } });
    expect(s.tokenHash).not.toBe(sessao.refreshToken);
    expect(s.tokenHash).toHaveLength(64);
  });

  it("segundo cadastro é 403, mesmo com outro e-mail", async () => {
    await cadastrarELogar();
    const res = await post("/auth/signup", { ...CADASTRO, email: "outra@exemplo.com" });
    expect(res.statusCode).toBe(403);
    expect(errorResponseSchema.parse(res.json()).error.code).toBe("FORBIDDEN");
    expect(await prisma.usuario.count()).toBe(1);
  });

  it("dois cadastros ao mesmo tempo criam uma conta só", async () => {
    const [a, b] = await Promise.all([
      post("/auth/signup", CADASTRO),
      post("/auth/signup", { ...CADASTRO, email: "b@exemplo.com" }),
    ]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 403]);
    expect(await prisma.usuario.count()).toBe(1);
  });

  it.each([
    [{ ...CADASTRO, password: "curta-9ch" }, "VALIDATION_ERROR"],
    [{ ...CADASTRO, email: "sem-arroba" }, "VALIDATION_ERROR"],
    [{ ...CADASTRO, timezone: "Marte/Olympus" }, "RULE_VIOLATION"],
  ])("recusa cadastro inválido (%j)", async (payload, code) => {
    const res = await post("/auth/signup", payload);
    expect(res.statusCode).toBe(422);
    expect(corpo(res).error.code).toBe(code);
    expect(await prisma.usuario.count()).toBe(0);
  });
});

describe("cadastro restrito a um e-mail (SIGNUP_EMAIL)", () => {
  const PERMITIDO = "Dono@Exemplo.com";
  let restrito: FastifyInstance;

  beforeAll(async () => {
    restrito = await buildApp({ relogio: () => relogio.agora, emailDeCadastro: PERMITIDO });
    await restrito.ready();
  });
  afterAll(() => restrito.close());

  const cadastro = (email: string) =>
    restrito.inject({ method: "POST", url: "/auth/signup", payload: { ...CADASTRO, email } });

  it("outro e-mail recebe o mesmo 403 de 'conta já existe', sem citar o permitido", async () => {
    const outro = await cadastro("intruso@exemplo.com");
    expect(outro.statusCode).toBe(403);
    expect(outro.body).not.toMatch(/dono/i);
    expect(await prisma.usuario.count()).toBe(0);

    // Corpo idêntico ao 403 de conta existente.
    expect((await cadastro(" dono@EXEMPLO.com ")).statusCode).toBe(201);
    const existente = await cadastro("dono@exemplo.com");
    expect(existente.statusCode).toBe(403);
    expect(existente.json()).toEqual(outro.json());
  });

  it("e-mail permitido (comparado normalizado) cria a conta", async () => {
    const res = await cadastro("  DONO@exemplo.COM");
    expect(res.statusCode).toBe(201);
    expect(sessionResponseSchema.parse(res.json()).user.email).toBe("dono@exemplo.com");
  });

  it("sem a restrição, qualquer e-mail cria (comportamento padrão)", async () => {
    expect((await post("/auth/signup", { ...CADASTRO, email: "qualquer@exemplo.com" })).statusCode).toBe(201);
  });
});

describe("login, /me e rotas protegidas", () => {
  it("entra com e-mail em qualquer caixa; /me traz o fuso e o dia de hoje", async () => {
    await cadastrarELogar();
    const res = await post("/auth/login", { email: "YURI@exemplo.com", password: CADASTRO.password });
    expect(res.statusCode).toBe(200);
    const sessao = sessionResponseSchema.parse(res.json());

    const me = meResponseSchema.parse((await get("/me", sessao.accessToken)).json());
    expect(me).toMatchObject({ email: "yuri@exemplo.com", timezone: "America/Sao_Paulo", today: "2026-12-02" });
  });

  it("PATCH /me troca o fuso (o 'hoje' muda junto) e recusa fuso desconhecido", async () => {
    const { accessToken } = await cadastrarELogar();
    // 15:00Z = 12:00 do dia 2 em São Paulo e 00:00 do dia 3 em Tóquio.
    const auth = { authorization: `Bearer ${accessToken}` };
    const res = await app.inject({ method: "PATCH", url: "/me", headers: auth, payload: { timezone: "asia/tokyo" } });
    expect(res.statusCode).toBe(200);
    expect(corpo(res)).toMatchObject({ timezone: "Asia/Tokyo", today: "2026-12-03" });

    const ruim = await app.inject({ method: "PATCH", url: "/me", headers: auth, payload: { timezone: "Lua/Base" } });
    expect(ruim.statusCode).toBe(422);
    expect(corpo(ruim).error.code).toBe("RULE_VIOLATION");
  });

  it("senha errada e e-mail desconhecido dão o mesmo 401 INVALID_CREDENTIALS", async () => {
    await cadastrarELogar();
    for (const payload of [
      { email: CADASTRO.email, password: "senha-errada-123" },
      { email: "ninguem@exemplo.com", password: CADASTRO.password },
    ]) {
      const res = await post("/auth/login", payload);
      expect(res.statusCode).toBe(401);
      expect(corpo(res).error).toEqual({ code: "INVALID_CREDENTIALS", message: "E-mail ou senha incorretos." });
    }
  });

  it.each(["/me", "/habits", "/today", "/streak", "/agenda/month"])(
    "%s sem token é 401 com WWW-Authenticate; /health continua público",
    async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(401);
      expect(res.headers["www-authenticate"]).toBe("Bearer");
      expect(corpo(res).error.code).toBe("UNAUTHORIZED");
      expect((await get("/health")).statusCode).toBe(200);
    },
  );

  it("token adulterado, com outro segredo ou de outro formato é 401", async () => {
    const { accessToken, user } = await cadastrarELogar();
    const [h, p, s] = accessToken.split(".");
    const outro = JSON.parse(Buffer.from(p!, "base64url").toString());
    const forjado = `${h}.${Buffer.from(JSON.stringify({ ...outro, exp: outro.exp + 3600 })).toString("base64url")}.${s}`;
    const semAlg = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${p}.`;
    const outroSegredo = assinarAccessToken(
      { usuarioId: user.id, sessaoId: outro.sid, agora: relogio.agora },
      "x".repeat(40),
    ).token;
    for (const token of [forjado, semAlg, outroSegredo, "abc", `${accessToken}x`]) {
      expect((await get("/me", token)).statusCode, token).toBe(401);
    }
    expect((await get("/me", accessToken)).statusCode).toBe(200);
  });

  it("access token vence em 15 minutos", async () => {
    const { accessToken } = await cadastrarELogar();
    relogio.avancar(14 * 60_000 + 59_000);
    expect((await get("/me", accessToken)).statusCode).toBe(200);
    relogio.avancar(1_000);
    const res = await get("/me", accessToken);
    expect(res.statusCode).toBe(401);
    expect(corpo(res).error.code).toBe("UNAUTHORIZED");
  });
});

describe("refresh com rotação", () => {
  it("troca os dois tokens e estende a sessão; o refresh antigo não serve mais", async () => {
    const primeira = await cadastrarELogar();
    relogio.avancar(20 * 60_000);
    expect((await get("/me", primeira.accessToken)).statusCode).toBe(401);

    const res = await post("/auth/refresh", { refreshToken: primeira.refreshToken });
    expect(res.statusCode).toBe(200);
    const segunda = sessionResponseSchema.parse(res.json());
    expect(segunda.refreshToken).not.toBe(primeira.refreshToken);
    expect(new Date(segunda.refreshTokenExpiresAt) > new Date(primeira.refreshTokenExpiresAt)).toBe(true);
    expect((await get("/me", segunda.accessToken)).statusCode).toBe(200);

    // E a nova renova de novo.
    const terceira = await post("/auth/refresh", { refreshToken: segunda.refreshToken });
    expect(terceira.statusCode).toBe(200);
  });

  it("refresh reusado revoga a sessão inteira (o token novo e o access token também caem)", async () => {
    const primeira = await cadastrarELogar();
    const segunda = sessionResponseSchema.parse((await post("/auth/refresh", { refreshToken: primeira.refreshToken })).json());

    const reuso = await post("/auth/refresh", { refreshToken: primeira.refreshToken });
    expect(reuso.statusCode).toBe(401);
    expect(corpo(reuso).error.message).toMatch(/reutilizado/);

    expect((await post("/auth/refresh", { refreshToken: segunda.refreshToken })).statusCode).toBe(401);
    expect((await get("/me", segunda.accessToken)).statusCode).toBe(401);
    const s = await prisma.sessao.findFirstOrThrow({});
    expect(s.revogadaEm).not.toBeNull();
  });

  it("outra sessão (outro aparelho) não é afetada pelo reuso", async () => {
    const a = await cadastrarELogar();
    const b = sessionResponseSchema.parse(
      (await post("/auth/login", { email: CADASTRO.email, password: CADASTRO.password })).json(),
    );
    await post("/auth/refresh", { refreshToken: a.refreshToken });
    await post("/auth/refresh", { refreshToken: a.refreshToken }); // reuso em A
    expect((await get("/me", b.accessToken)).statusCode).toBe(200);
    expect((await post("/auth/refresh", { refreshToken: b.refreshToken })).statusCode).toBe(200);
  });

  it("token desconhecido e sessão vencida (90 dias) são 401", async () => {
    const s = await cadastrarELogar();
    expect((await post("/auth/refresh", { refreshToken: "nao-existe" })).statusCode).toBe(401);
    relogio.avancarDias(91);
    expect((await post("/auth/refresh", { refreshToken: s.refreshToken })).statusCode).toBe(401);
  });
});

describe("logout", () => {
  it("revoga a sessão: refresh e access token param na hora; repetir é 204", async () => {
    const s = await cadastrarELogar();
    expect((await post("/auth/logout", { refreshToken: s.refreshToken })).statusCode).toBe(204);
    expect((await get("/me", s.accessToken)).statusCode).toBe(401);
    expect((await post("/auth/refresh", { refreshToken: s.refreshToken })).statusCode).toBe(401);
    expect((await post("/auth/logout", { refreshToken: s.refreshToken })).statusCode).toBe(204);
  });
});

describe("limite de tentativas de login", () => {
  /** Login vindo de um IP próprio: isola a chave de e-mail da de IP. */
  let ip = 0;
  const deIp = (password: string, email = CADASTRO.email) =>
    app.inject({ method: "POST", url: "/auth/login", payload: { email, password }, remoteAddress: `10.0.${Math.floor(++ip / 250)}.${ip % 250}` });

  it("e-mail: 4 falhas seguidas passam; da 5ª em diante, espera de 2 s, 4 s, 8 s… (429 + Retry-After)", async () => {
    await cadastrarELogar();
    for (let i = 0; i < 5; i++) expect((await deIp(`errada-${i}-xxxx`)).statusCode).toBe(401);

    const espera = await deIp(CADASTRO.password); // até a senha certa espera
    expect(espera.statusCode).toBe(429);
    expect(corpo(espera).error).toMatchObject({ code: "TOO_MANY_REQUESTS", message: expect.stringMatching(/2 s/) });
    expect(espera.headers["retry-after"]).toBe("2");

    relogio.avancar(2_000);
    expect((await deIp("errada-5-xxxx")).statusCode).toBe(401); // 6ª falha → espera 4 s
    relogio.avancar(3_000);
    expect((await deIp(CADASTRO.password)).headers["retry-after"]).toBe("1");
    relogio.avancar(1_000);
    expect((await deIp(CADASTRO.password)).statusCode).toBe(200);
  });

  it("um estranho com o e-mail não tranca o dono: a espera nunca passa de 5 min", async () => {
    await cadastrarELogar();
    // O atacante tenta assim que pode, por 15 minutos.
    let maior = 0;
    const fim = relogio.agora.getTime() + 15 * 60_000;
    while (relogio.agora.getTime() < fim) {
      const r = await deIp("chute-errado-xxxx");
      if (r.statusCode === 429) {
        const s = Number(r.headers["retry-after"]);
        maior = Math.max(maior, s);
        relogio.avancar(s * 1000);
      } else expect(r.statusCode).toBe(401);
    }
    expect(maior).toBe(300);
    // O dono, no pior caso, espera o teto e entra.
    const dono = await deIp(CADASTRO.password);
    const s = dono.statusCode === 429 ? Number(dono.headers["retry-after"]) : 0;
    expect(s).toBeLessThanOrEqual(300);
    relogio.avancar(s * 1000);
    expect((await deIp(CADASTRO.password)).statusCode).toBe(200);
  });

  it("acertar zera a contagem do e-mail", async () => {
    await cadastrarELogar();
    for (let i = 0; i < 4; i++) await deIp("senha-errada-xx");
    expect((await deIp(CADASTRO.password)).statusCode).toBe(200);
    for (let i = 0; i < 4; i++) expect((await deIp("senha-errada-xx")).statusCode).toBe(401);
    expect((await deIp(CADASTRO.password)).statusCode).toBe(200);
  });

  it("IP continua rígido: 10 falhas em 15 min, mesmo com e-mails diferentes, barram até 15 min", async () => {
    await cadastrarELogar();
    for (let i = 0; i < 10; i++) {
      expect((await post("/auth/login", { email: `x${i}@exemplo.com`, password: "qualquer-coisa" })).statusCode).toBe(401);
    }
    const bloqueado = await post("/auth/login", { email: CADASTRO.email, password: CADASTRO.password });
    expect(bloqueado.statusCode).toBe(429);
    expect(Number(bloqueado.headers["retry-after"])).toBe(900);
    relogio.avancar(15 * 60_000);
    expect((await post("/auth/login", { email: CADASTRO.email, password: CADASTRO.password })).statusCode).toBe(200);
  });
});

describe("IP real atrás do proxy (TRUST_PROXY_HOPS)", () => {
  const PROXY = "10.250.0.1";
  const tentar = (a: FastifyInstance, n: number, xff: string) =>
    a.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: `y${n}@exemplo.com`, password: "qualquer-coisa" },
      remoteAddress: PROXY,
      headers: { "x-forwarded-for": xff },
    });

  it("com 1 salto, o IP é o anotado pelo proxy; o X-Forwarded-For forjado à esquerda não muda nada", async () => {
    const comProxy = await buildApp({ relogio: () => relogio.agora, saltosDeProxy: 1 });
    try {
      await cadastrarELogar();
      // Mesmo cliente real (203.0.113.7), trocando o IP forjado a cada tentativa.
      for (let i = 0; i < 10; i++) expect((await tentar(comProxy, i, `198.51.100.${i}, 203.0.113.7`)).statusCode).toBe(401);
      expect((await tentar(comProxy, 10, "198.51.100.99, 203.0.113.7")).statusCode).toBe(429);
      // Forjar só o IP do vizinho não escapa (o proxy anota o real no fim)...
      expect((await tentar(comProxy, 11, "203.0.113.8, 203.0.113.7")).statusCode).toBe(429);
      // ...e outro cliente real não paga pelo primeiro.
      expect((await tentar(comProxy, 12, "203.0.113.8")).statusCode).toBe(401);
    } finally {
      await comProxy.close();
    }
  });

  it("sem proxy (0, o padrão), o X-Forwarded-For é ignorado: vale o IP da conexão", async () => {
    await cadastrarELogar();
    for (let i = 0; i < 10; i++) await tentar(app, i, `203.0.113.${i}`);
    expect((await tentar(app, 10, "203.0.113.200")).statusCode).toBe(429);
  });
});

describe("limite do cadastro", () => {
  const cadastroDe = (ip: string) =>
    app.inject({ method: "POST", url: "/auth/signup", payload: { ...CADASTRO, email: "z@exemplo.com" }, remoteAddress: ip });

  it("5 tentativas por IP em 15 min (todas contam); a 6ª é 429; outro IP segue", async () => {
    await cadastrarELogar();
    for (let i = 0; i < 4; i++) expect((await cadastroDe("192.0.2.1")).statusCode).toBe(403);
    // A 1ª foi o próprio cadastro (127.0.0.1); este IP ainda tem 1.
    expect((await cadastroDe("192.0.2.1")).statusCode).toBe(403);
    const barrado = await cadastroDe("192.0.2.1");
    expect(barrado.statusCode).toBe(429);
    expect(corpo(barrado).error.message).toMatch(/criar a conta/);
    expect((await cadastroDe("192.0.2.2")).statusCode).toBe(403);
    relogio.avancar(15 * 60_000);
    expect((await cadastroDe("192.0.2.1")).statusCode).toBe(403);
  });
});

describe("CORS da prévia web", () => {
  it("responde o preflight de origem permitida e ignora as outras", async () => {
    const ok = await app.inject({
      method: "OPTIONS",
      url: "/habits",
      headers: { origin: "http://localhost:8081", "access-control-request-method": "POST" },
    });
    expect(ok.statusCode).toBe(204);
    expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:8081");
    expect(String(ok.headers["access-control-allow-headers"])).toContain("authorization");

    const fora = await app.inject({ method: "GET", url: "/auth/status", headers: { origin: "https://evil.example" } });
    expect(fora.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
