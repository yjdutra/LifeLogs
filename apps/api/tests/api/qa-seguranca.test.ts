import { randomUUID } from "node:crypto";
import { sessionResponseSchema } from "@lifelogs/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { prisma } from "../../src/lib/prisma.js";
import { type Cliente, corpo, criarApp, HOJE, INICIO, limparBanco, novoUsuario, Relogio } from "./apoio.js";

/**
 * Revisão de QA da etapa 2 antes da produção: inventário de rotas atrás do login,
 * isolamento em vínculos (card, entrada de outro hábito), concorrência (registro,
 * refresh, edição de série, limite de login em paralelo) e logs sem segredo.
 */
const relogio = new Relogio();
let app: FastifyInstance;

beforeAll(async () => {
  app = await criarApp(relogio);
});

beforeEach(async () => {
  relogio.agora = new Date(INICIO);
  await limparBanco();
});

afterAll(async () => {
  await limparBanco();
  await app.close();
  await prisma.$disconnect();
});

/* ------------------------------------------------------- inventário de rotas */

/**
 * `printRoutes` devolve uma árvore ("├── /habits (GET, POST)" com filhos indentados de
 * 4 em 4). Remonta o caminho completo de cada linha.
 */
function rotasDoApp(arvore: string): { metodo: string; caminho: string }[] {
  const pilha: string[] = [];
  const rotas: { metodo: string; caminho: string }[] = [];
  for (const linha of arvore.split("\n")) {
    const m = linha.match(/^(.*?)[├└]── (\/\S*)(?: \(([^)]+)\))?$/);
    if (!m) continue;
    const nivel = m[1]!.length / 4;
    pilha.length = nivel;
    pilha.push(m[2]!);
    const caminho = pilha.join("");
    for (const metodo of (m[3] ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
      if (metodo !== "HEAD") rotas.push({ metodo, caminho });
    }
  }
  return rotas;
}

const PUBLICAS = [/^\/health$/, /^\/auth\//, /^\/mcp$/];

describe("toda rota de produto exige login (inventário, não lista à mão)", () => {
  it("o inventário enxerga as rotas conhecidas (o parser funciona)", () => {
    const rotas = rotasDoApp(app.printRoutes({ commonPrefix: false }));
    const chaves = rotas.map((r) => `${r.metodo} ${r.caminho}`);
    expect(chaves).toEqual(
      expect.arrayContaining([
        "GET /health",
        "POST /auth/login",
        "PATCH /habits/:id",
        "DELETE /habits/:id/entries/:entryId",
        "PUT /items/:id/occurrences/:date/record",
        "DELETE /items/:id/links/:habitId",
        "PATCH /me",
      ]),
    );
    expect(rotas.length).toBeGreaterThanOrEqual(30);
  });

  it("cada rota fora de /health, /auth/* e /mcp responde 401 sem token e com token lixo", async () => {
    const rotas = rotasDoApp(app.printRoutes({ commonPrefix: false })).filter(
      (r) => !PUBLICAS.some((p) => p.test(r.caminho)),
    );
    const falhas: string[] = [];
    for (const { metodo, caminho } of rotas) {
      const url = caminho
        .replace(":entryId", randomUUID())
        .replace(":habitId", randomUUID())
        .replace(":id", randomUUID())
        .replace(":date", HOJE);
      for (const headers of [{}, { authorization: "Bearer lixo.lixo.lixo" }, { authorization: "Basic eDp5" }]) {
        const temCorpo = ["POST", "PUT", "PATCH"].includes(metodo);
        const res = await app.inject({
          method: metodo as "GET",
          url,
          headers,
          ...(temCorpo ? { payload: {} } : {}),
        });
        if (res.statusCode !== 401) falhas.push(`${metodo} ${caminho} ${JSON.stringify(headers)} → ${res.statusCode}`);
      }
    }
    expect(falhas).toEqual([]);
  });

  it("JWT com alg none (sem assinatura) é 401", async () => {
    const u = await novoUsuario(app, relogio);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const agora = Math.floor(relogio.agora.getTime() / 1000);
    const token = `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: u.id, sid: u.sessaoId, iat: agora, exp: agora + 900 })}.`;
    const res = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(401);
  });
});

/* ------------------------------------------------------------- isolamento */

describe("isolamento em vínculos", () => {
  let a: Cliente;
  let b: Cliente;
  beforeEach(async () => {
    a = await novoUsuario(app, relogio);
    b = await novoUsuario(app, relogio);
  });

  it("B não liga item a card de A (cardId alheio é 404); o próprio card funciona", async () => {
    const cardDe = async (usuarioId: string) => {
      const projeto = await prisma.projeto.create({ data: { usuarioId, nome: "P" } });
      const etapa = await prisma.etapa.create({ data: { projetoId: projeto.id, nome: "E", ordem: 0 } });
      return (await prisma.card.create({ data: { etapaId: etapa.id, titulo: "C", ordem: 0 } })).id;
    };
    const deA = await cardDe(a.id);
    const deB = await cardDe(b.id);
    const base = { type: "activity", title: "x", date: HOJE };
    const alheio = await b.post("/items", { ...base, cardId: deA });
    expect(alheio.statusCode, alheio.body).toBe(404);
    expect(await prisma.itemDeAgenda.count({ where: { usuarioId: b.id } })).toBe(0);
    const proprio = await b.post("/items", { ...base, cardId: deB });
    expect(proprio.statusCode, proprio.body).toBe(201);
    expect(corpo(proprio).item.cardId).toBe(deB);
  });

  it("entrada de A pelo caminho de um hábito de B é 404 (PATCH e DELETE) e fica intacta", async () => {
    const habitoA = corpo(await a.post("/habits", { name: "A" })).habit.id;
    const habitoB = corpo(await b.post("/habits", { name: "B" })).habit.id;
    const entrada = corpo(await a.post(`/habits/${habitoA}/entries`, { difficulty: "hard" })).entry.id;
    expect((await b.patch(`/habits/${habitoB}/entries/${entrada}`, { description: "x" })).statusCode).toBe(404);
    expect((await b.del(`/habits/${habitoB}/entries/${entrada}`)).statusCode).toBe(404);
    // E o próprio A, pelo hábito errado (outro hábito dele), também não alcança.
    const outroA = corpo(await a.post("/habits", { name: "A2" })).habit.id;
    expect((await a.del(`/habits/${outroA}/entries/${entrada}`)).statusCode).toBe(404);
    const linha = await prisma.registroDePontos.findUniqueOrThrow({ where: { id: entrada } });
    expect(linha).toMatchObject({ descricao: null, desfeitoEm: null, pontos: 3 });
  });

  it("criar item com dois hábitos, um de A e um de B, é 404 e nada é criado", async () => {
    const habitoA = corpo(await a.post("/habits", { name: "A" })).habit.id;
    const habitoB = corpo(await b.post("/habits", { name: "B" })).habit.id;
    const res = await b.post("/items", {
      type: "activity",
      title: "misto",
      date: HOJE,
      links: [
        { habitId: habitoB, difficulty: "easy" },
        { habitId: habitoA, difficulty: "easy" },
      ],
    });
    expect(res.statusCode).toBe(404);
    expect(await prisma.vinculo.count({ where: { habitoId: habitoA } })).toBe(0);
  });
});

/* ------------------------------------------------------------- concorrência */

describe("pedidos simultâneos", () => {
  it("dois PUT do mesmo registro ao mesmo tempo: um registro, pontos uma vez só", async () => {
    const eu = await novoUsuario(app, relogio);
    const h1 = corpo(await eu.post("/habits", { name: "H1" })).habit.id;
    const h2 = corpo(await eu.post("/habits", { name: "H2" })).habit.id;
    const item = corpo(
      await eu.post("/items", {
        type: "activity",
        title: "Treino",
        date: HOJE,
        links: [
          { habitId: h1, difficulty: "hard" },
          { habitId: h2, difficulty: "easy" },
        ],
      }),
    ).item.id;
    const url = `/items/${item}/occurrences/${HOJE}/record`;
    const respostas = await Promise.all([eu.put(url, { status: "done" }), eu.put(url, { status: "done" })]);
    for (const r of respostas) expect([200, 409], r.body).toContain(r.statusCode);
    expect(respostas.some((r) => r.statusCode === 200)).toBe(true);
    expect(await prisma.registroDeOcorrencia.count({ where: { itemId: item } })).toBe(1);
    const pontos = await prisma.registroDePontos.findMany({ where: { usuarioId: eu.id, desfeitoEm: null } });
    expect(pontos.map((p) => [p.habitoId, p.pontos]).sort()).toEqual([[h1, 3], [h2, 1]].sort());
  });

  it("registrar e desfazer ao mesmo tempo terminam coerentes (registro ⇔ pontos)", async () => {
    const eu = await novoUsuario(app, relogio);
    const h = corpo(await eu.post("/habits", { name: "H" })).habit.id;
    const item = corpo(
      await eu.post("/items", { type: "activity", title: "x", date: HOJE, links: [{ habitId: h, difficulty: "medium" }] }),
    ).item.id;
    const url = `/items/${item}/occurrences/${HOJE}/record`;
    for (let i = 0; i < 5; i++) {
      const rs = await Promise.all([eu.put(url, { status: "done" }), eu.del(url), eu.put(url, { status: "done" })]);
      for (const r of rs) expect([200, 409], r.body).toContain(r.statusCode);
      const registros = await prisma.registroDeOcorrencia.count({ where: { itemId: item } });
      const vivos = await prisma.registroDePontos.count({ where: { habitoId: h, desfeitoEm: null } });
      expect(vivos).toBe(registros);
    }
  });

  it("duas edições 'seguintes' da mesma série ao mesmo tempo: cada dia segue com uma ocorrência", async () => {
    const eu = await novoUsuario(app, relogio);
    const inicio = "2026-11-27";
    const item = corpo(
      await eu.post("/items", { type: "activity", title: "Série", date: inicio, recurrence: { frequency: "daily" } }),
    ).item.id;
    await eu.put(`/items/${item}/occurrences/2026-12-01/record`, { status: "done" });
    const rs = await Promise.all([
      eu.patch(`/items/${item}`, { scope: "following", occurrenceDate: HOJE, title: "A" }),
      eu.patch(`/items/${item}`, { scope: "following", occurrenceDate: "2026-12-04", title: "B" }),
    ]);
    for (const r of rs) expect([200, 404, 409, 422], r.body).toContain(r.statusCode);
    expect(rs.some((r) => r.statusCode === 200)).toBe(true);
    for (let d = 0; d < 12; d++) {
      const dia = new Date(Date.UTC(2026, 10, 27 + d)).toISOString().slice(0, 10);
      const itens = corpo(await eu.get(`/agenda/day?date=${dia}`)).items;
      expect(itens, dia).toHaveLength(1);
    }
    const ontem = corpo(await eu.get("/agenda/day?date=2026-12-01")).items[0];
    expect(ontem.status).toBe("done");
  });

  it("dois refresh simultâneos com o mesmo token: no máximo um vence", async () => {
    const eu = await novoUsuario(app, relogio);
    const login = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email: eu.email, password: "senha-de-teste-123" },
    });
    const { refreshToken } = sessionResponseSchema.parse(login.json());
    const rs = await Promise.all(
      [0, 1].map(() => app.inject({ method: "POST", url: "/auth/refresh", payload: { refreshToken } })),
    );
    const ok = rs.filter((r) => r.statusCode === 200);
    expect(ok.length).toBeLessThanOrEqual(1);
    for (const r of rs) expect([200, 401, 409], r.body).toContain(r.statusCode);
  });
});

/* ------------------------------------------------------ limite em paralelo */

describe("limite de login com pedidos em paralelo", () => {
  async function rajada(n: number) {
    const eu = await novoUsuario(app, relogio);
    const rs = await Promise.all(
      Array.from({ length: n }, (_, i) =>
        app.inject({
          method: "POST",
          url: "/auth/login",
          payload: { email: eu.email, password: `errada-${i}-xxxxxx` },
          remoteAddress: `10.1.0.${i}`,
        }),
      ),
    );
    return rs.map((r) => r.statusCode);
  }

  it("em sequência, sem esperar, a 6ª falha do e-mail já é 429 (irmão positivo, mesma montagem)", async () => {
    const eu = await novoUsuario(app, relogio);
    const codigos: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: eu.email, password: `errada-${i}-xxxxxx` },
        remoteAddress: `10.2.0.${i}`,
      });
      codigos.push(r.statusCode);
    }
    // Espera progressiva por e-mail (a partir da 5ª falha), sem o relógio andar.
    expect(codigos.filter((c) => c === 401)).toHaveLength(5);
    expect(codigos.slice(5)).toEqual(Array(7).fill(429));
  });

  it("login certo não gasta a cota do IP: 15 acertos seguidos do mesmo IP passam", async () => {
    const eu = await novoUsuario(app, relogio);
    for (let i = 0; i < 15; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: { email: eu.email, password: "senha-de-teste-123" },
        remoteAddress: "10.3.0.1",
      });
      expect(r.statusCode, `acerto ${i + 1}`).toBe(200);
    }
  });

  it("30 tentativas erradas ao mesmo tempo: no máximo 5 chegam a conferir a senha", async () => {
    const codigos = await rajada(30);
    expect(codigos.filter((c) => c === 401).length).toBeLessThanOrEqual(5);
    expect(codigos.filter((c) => c === 429).length).toBeGreaterThanOrEqual(25);
  });
});

/* ------------------------------------------------------- borda do calendário */

describe("datas no fim do calendário (ano 9999)", () => {
  async function comSerieDiaria() {
    const eu = await novoUsuario(app, relogio);
    await eu.post("/items", { type: "activity", title: "s", date: HOJE, recurrence: { frequency: "daily" } });
    return eu;
  }

  it("9999-12-30 responde 200 (irmão positivo, mesma montagem)", async () => {
    const eu = await comSerieDiaria();
    expect((await eu.get("/agenda/day?date=9999-12-30")).statusCode).toBe(200);
    expect((await eu.get("/agenda/month?month=9999-11")).statusCode).toBe(200);
  });

  // BUG: o contrato aceita 9999-12-31, mas `somarDias` estoura em 10000-01-01 (RangeError
  // em dominio/datas/datas.ts:32 via ocorrencias.ts:36) e vira 500. Esperado: 200 ou 422.
  it.fails("9999-12-31 com série diária não é 500", async () => {
    const eu = await comSerieDiaria();
    for (const url of ["/agenda/day?date=9999-12-31", "/agenda/month?month=9999-12"]) {
      expect((await eu.get(url)).statusCode, url).toBeLessThan(500);
    }
  });
});

/* ------------------------------------------------------------------- logs */

describe("logs sem senha nem token", () => {
  it("cadastro, login errado e certo, refresh, logout e erro 422 não escrevem segredo no log", async () => {
    const linhas: string[] = [];
    const comLog = await buildApp({ relogio: () => relogio.agora, destinoDoLog: { write: (l) => linhas.push(l) } });
    await comLog.ready();
    try {
      const senha = "senha-secreta-do-log-123";
      const cad = await comLog.inject({
        method: "POST",
        url: "/auth/signup",
        payload: { email: "log@exemplo.com", password: senha, timezone: "America/Sao_Paulo" },
      });
      expect(cad.statusCode).toBe(201);
      const s1 = sessionResponseSchema.parse(cad.json());
      await comLog.inject({ method: "POST", url: "/auth/login", payload: { email: "log@exemplo.com", password: "senha-errada-do-log-1" } });
      const s2 = sessionResponseSchema.parse(
        (await comLog.inject({ method: "POST", url: "/auth/login", payload: { email: "log@exemplo.com", password: senha } })).json(),
      );
      const s3 = sessionResponseSchema.parse(
        (await comLog.inject({ method: "POST", url: "/auth/refresh", payload: { refreshToken: s2.refreshToken } })).json(),
      );
      await comLog.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${s3.accessToken}` } });
      await comLog.inject({
        method: "PATCH",
        url: "/me",
        headers: { authorization: `Bearer ${s3.accessToken}` },
        payload: { timezone: 42 },
      });
      await comLog.inject({ method: "POST", url: "/auth/logout", payload: { refreshToken: s3.refreshToken } });

      const log = linhas.join("\n");
      expect(linhas.length).toBeGreaterThan(5); // o log está mesmo ligado
      for (const segredo of [
        senha,
        "senha-errada-do-log-1",
        s1.refreshToken,
        s1.accessToken,
        s2.refreshToken,
        s3.refreshToken,
        s3.accessToken,
      ]) {
        expect(log.includes(segredo), `segredo no log: ${segredo.slice(0, 6)}…`).toBe(false);
      }
    } finally {
      await comLog.close();
    }
  });
});
