import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ContaDeServicoDoFcm } from "../src/lib/env.js";
import { assinarJwtDaConta, criarRemetenteFcm, type MensagemDePush } from "../src/lib/fcm.js";

/**
 * Cliente do FCM HTTP v1 com `fetch` falso (nada de rede): JWT RS256 da conta de serviço,
 * token de acesso em cache até perto de vencer, formato da mensagem e tradução dos erros.
 */

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const CONTA: ContaDeServicoDoFcm = {
  project_id: "lifelogs-teste",
  client_email: "envio@lifelogs-teste.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  token_uri: "https://oauth2.googleapis.com/token",
};
const TOKEN_DO_APARELHO = "aparelho-token-de-teste-1234567890";
const MENSAGEM: MensagemDePush = {
  titulo: "Desligar",
  corpo: "Começa em 10 min · 22:00",
  dados: { kind: "reminder", url: "lifelogs://item/x?data=2026-12-04" },
};

interface Pedido {
  url: string;
  init: RequestInit;
}

/** `fetch` falso: responde o OAuth com um token e o FCM com a fila `respostasDoFcm`. */
function falso(respostasDoFcm: (() => Response)[], expiraEmS = 3600) {
  const pedidos: Pedido[] = [];
  let tokens = 0;
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    pedidos.push({ url: String(url), init: init ?? {} });
    if (String(url) === CONTA.token_uri) {
      tokens++;
      return Response.json({ access_token: `acesso-${tokens}`, expires_in: expiraEmS, token_type: "Bearer" });
    }
    const proxima = respostasDoFcm.shift();
    if (!proxima) throw new Error("FCM chamado mais vezes que o esperado");
    return proxima();
  }) as typeof fetch;
  return { buscar, pedidos, oauth: () => pedidos.filter((p) => p.url === CONTA.token_uri) };
}

const ok = () => Response.json({ name: "projects/lifelogs-teste/messages/1" });
const erroDoFcm = (status: number, statusTexto: string, codigo?: string) => () =>
  Response.json(
    {
      error: {
        code: status,
        status: statusTexto,
        message: "x",
        details: codigo ? [{ "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: codigo }] : [],
      },
    },
    { status },
  );

describe("JWT da conta de serviço", () => {
  it("RS256 com iss, escopo do FCM, aud do token_uri e uma hora de vida; assinatura confere", () => {
    const jwt = assinarJwtDaConta(CONTA, Date.parse("2026-12-04T12:00:00Z"));
    const [cabecalho, conteudo, assinatura] = jwt.split(".") as [string, string, string];
    expect(JSON.parse(Buffer.from(cabecalho, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(Buffer.from(conteudo, "base64url").toString())).toEqual({
      iss: CONTA.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: CONTA.token_uri,
      iat: 1_796_385_600,
      exp: 1_796_385_600 + 3600,
    });
    const valida = verify("RSA-SHA256", Buffer.from(`${cabecalho}.${conteudo}`), publicKey, Buffer.from(assinatura, "base64url"));
    expect(valida).toBe(true);
  });
});

describe("remetente FCM", () => {
  it("mensagem com notificação, dados e canal Android 'lembretes' de alta prioridade", async () => {
    const f = falso([ok]);
    const r = await criarRemetenteFcm({ conta: CONTA, fetch: f.buscar }).enviar(TOKEN_DO_APARELHO, MENSAGEM);
    expect(r).toEqual({ ok: true });

    const [troca, envio] = f.pedidos as [Pedido, Pedido];
    expect(troca.init.method).toBe("POST");
    const form = new URLSearchParams(String(troca.init.body));
    expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    expect(form.get("assertion")?.split(".")).toHaveLength(3);

    expect(envio.url).toBe("https://fcm.googleapis.com/v1/projects/lifelogs-teste/messages:send");
    expect((envio.init.headers as Record<string, string>).authorization).toBe("Bearer acesso-1");
    expect(JSON.parse(String(envio.init.body))).toEqual({
      message: {
        token: TOKEN_DO_APARELHO,
        notification: { title: "Desligar", body: "Começa em 10 min · 22:00" },
        data: MENSAGEM.dados,
        android: { priority: "high", notification: { channel_id: "lembretes" } },
      },
    });
  });

  it("token de acesso fica em cache até perto de vencer; envios simultâneos trocam uma vez só", async () => {
    let agora = Date.parse("2026-12-04T12:00:00Z");
    const f = falso([ok, ok, ok, ok], 3600);
    const remetente = criarRemetenteFcm({ conta: CONTA, fetch: f.buscar, agora: () => agora });
    await Promise.all([remetente.enviar("a".repeat(20), MENSAGEM), remetente.enviar("b".repeat(20), MENSAGEM)]);
    expect(f.oauth()).toHaveLength(1);
    agora += 58 * 60_000; // ainda fora da margem de 1 min
    await remetente.enviar(TOKEN_DO_APARELHO, MENSAGEM);
    expect(f.oauth()).toHaveLength(1);
    agora += 2 * 60_000; // dentro da margem: troca de novo
    await remetente.enviar(TOKEN_DO_APARELHO, MENSAGEM);
    expect(f.oauth()).toHaveLength(2);
  });

  it("401 do FCM: troca o token de acesso e tenta uma vez", async () => {
    const f = falso([erroDoFcm(401, "UNAUTHENTICATED"), ok]);
    expect(await criarRemetenteFcm({ conta: CONTA, fetch: f.buscar }).enviar(TOKEN_DO_APARELHO, MENSAGEM)).toEqual({ ok: true });
    expect(f.oauth()).toHaveLength(2);
  });

  it("UNREGISTERED e INVALID_ARGUMENT = token inválido; 5xx, cota e rede = falha passageira", async () => {
    const casos: [() => Response, string, string][] = [
      [erroDoFcm(404, "NOT_FOUND", "UNREGISTERED"), "tokenInvalido", "UNREGISTERED"],
      [erroDoFcm(400, "INVALID_ARGUMENT", "INVALID_ARGUMENT"), "tokenInvalido", "INVALID_ARGUMENT"],
      [erroDoFcm(400, "INVALID_ARGUMENT"), "tokenInvalido", "INVALID_ARGUMENT"],
      [erroDoFcm(503, "UNAVAILABLE", "UNAVAILABLE"), "falha", "FCM HTTP 503 UNAVAILABLE"],
      [erroDoFcm(429, "RESOURCE_EXHAUSTED", "QUOTA_EXCEEDED"), "falha", "FCM HTTP 429 QUOTA_EXCEEDED"],
      [() => new Response("x", { status: 500 }), "falha", "FCM HTTP 500"],
      [
        () => {
          throw new TypeError("fetch failed");
        },
        "falha",
        "rede: TypeError",
      ],
    ];
    for (const [resposta, motivo, detalhe] of casos) {
      const f = falso([resposta]);
      const r = await criarRemetenteFcm({ conta: CONTA, fetch: f.buscar }).enviar(TOKEN_DO_APARELHO, MENSAGEM);
      expect(r).toEqual({ ok: false, motivo, detalhe });
      // Nada que volte para o log carrega o token do aparelho.
      expect(JSON.stringify(r)).not.toContain(TOKEN_DO_APARELHO);
    }
  });

  it("OAuth recusado vira falha passageira, sem expor a chave", async () => {
    const buscar = (async () => Response.json({ error: "invalid_grant" }, { status: 400 })) as typeof fetch;
    const r = await criarRemetenteFcm({ conta: CONTA, fetch: buscar }).enviar(TOKEN_DO_APARELHO, MENSAGEM);
    expect(r).toEqual({ ok: false, motivo: "falha", detalhe: "OAuth HTTP 400" });
  });
});
