import type {
  LoginRequest,
  MeResponse,
  SessionResponse,
  SignupRequest,
  UpdateMeRequest,
  User,
} from "@lifelogs/shared";
import { ErroDeDominio, naoAutorizado, proibido, regraViolada } from "../../lib/erros.js";
import { prisma } from "../../lib/prisma.js";
import { emTransacao, type Tx } from "../banco/index.js";
import { ehFusoValido } from "../datas/index.js";
import { hojeDoUsuario } from "../habitos/pontuacao.js";
import type { ContextoDoUsuario } from "./contexto.js";
import { normalizarEmail } from "./email.js";
import { limiteDeCadastro, limiteDeLogin } from "./limite.js";
import { gerarHashDeSenha, hashDeSenhaFalso, senhaConfere, validarSenhaNova } from "./senha.js";
import {
  assinarAccessToken,
  DURACAO_DA_SESSAO_MS,
  hashDoRefreshToken,
  novoRefreshToken,
  verificarAccessToken,
} from "./token.js";

/**
 * Conta única e sessões (decisão 2026-12-02, etapa 2). Regras:
 * - cadastro só enquanto não há usuário (depois, 403);
 * - login com limite de tentativas por IP e por e-mail (`limiteDeLogin`, em memória);
 * - refresh troca o token a cada uso; um token já trocado que volta revoga a sessão
 *   (alguém tem uma cópia) — o app precisa renovar UMA vez por vez;
 * - sair revoga a sessão; o access token dela para de valer na hora (`autenticar`).
 */

/** Trava de aplicação para o cadastro: dois cadastros simultâneos não criam duas contas. */
const TRAVA_DO_CADASTRO = 4_401_001;

interface Pedido {
  agora: Date;
  /** IP do cliente (limite de tentativas). */
  ip?: string;
}

const usuarioParaApi = (u: { id: string; email: string; nome: string | null; fuso: string }): User => ({
  id: u.id,
  email: u.email,
  name: u.nome,
  timezone: u.fuso,
});

async function abrirSessao(
  tx: Tx,
  usuario: { id: string; email: string; nome: string | null; fuso: string },
  agora: Date,
  descricao: string | null,
): Promise<SessionResponse> {
  const refreshToken = novoRefreshToken();
  const expiraEm = new Date(agora.getTime() + DURACAO_DA_SESSAO_MS);
  const sessao = await tx.sessao.create({
    data: {
      usuarioId: usuario.id,
      tokenHash: hashDoRefreshToken(refreshToken),
      descricao,
      criadaEm: agora,
      expiraEm,
      ultimoUsoEm: agora,
    },
  });
  const acesso = assinarAccessToken({ usuarioId: usuario.id, sessaoId: sessao.id, agora });
  return {
    accessToken: acesso.token,
    accessTokenExpiresAt: acesso.expiraEm.toISOString(),
    refreshToken,
    refreshTokenExpiresAt: expiraEm.toISOString(),
    user: usuarioParaApi(usuario),
  };
}

function exigirFuso(fuso: string): string {
  if (!ehFusoValido(fuso)) throw regraViolada(`Fuso horário desconhecido: ${fuso}.`);
  // Forma canônica do Intl ("america/sao_paulo" → "America/Sao_Paulo").
  return new Intl.DateTimeFormat("en-US", { timeZone: fuso }).resolvedOptions().timeZone;
}

/** `GET /auth/status`: o app mostra "Criar conta" só enquanto não há usuário. */
export async function statusDaConta(): Promise<{ needsSignup: boolean }> {
  return { needsSignup: (await prisma.usuario.count()) === 0 };
}

const CONTA_JA_EXISTE = "A conta deste LifeLogs já existe. Entre com e-mail e senha.";

/**
 * Cadastro da conta única. Ordem barata primeiro: limite por IP (5 em 15 min), depois
 * "já existe conta" e o e-mail permitido (env `SIGNUP_EMAIL`) ANTES do scrypt — o
 * `/auth/status` já conta se há conta, então recusar cedo não revela nada. E-mail fora
 * do permitido recebe o MESMO 403 de "conta já existe" (nunca cita o permitido). A
 * conferência se repete na transação, sob trava, contra cadastros simultâneos.
 */
export async function cadastrar(
  entrada: SignupRequest,
  pedido: Pedido & { emailPermitido?: string | undefined },
): Promise<SessionResponse> {
  limiteDeCadastro.reservar([`ip:${pedido.ip ?? "?"}`], pedido.agora);
  validarSenhaNova(entrada.password);
  const fuso = exigirFuso(entrada.timezone);
  const email = normalizarEmail(entrada.email);
  const permitido = pedido.emailPermitido === undefined || normalizarEmail(pedido.emailPermitido) === email;
  if (!permitido || (await prisma.usuario.count()) > 0) throw proibido(CONTA_JA_EXISTE);
  // scrypt fora da transação: é lento de propósito.
  const senhaHash = await gerarHashDeSenha(entrada.password);
  return emTransacao(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRAVA_DO_CADASTRO})`;
    if ((await tx.usuario.count()) > 0) throw proibido(CONTA_JA_EXISTE);
    const usuario = await tx.usuario.create({
      data: { email, senhaHash, nome: entrada.name ?? null, fuso },
    });
    return abrirSessao(tx, usuario, pedido.agora, entrada.deviceName ?? null);
  });
}

export async function entrar(entrada: LoginRequest, pedido: Pedido): Promise<SessionResponse> {
  const email = normalizarEmail(entrada.email);
  const chaves = [`email:${email}`, ...(pedido.ip ? [`ip:${pedido.ip}`] : [])];
  // A tentativa conta ANTES do scrypt: senão uma rajada em paralelo passa toda do limite.
  limiteDeLogin.reservar(chaves, pedido.agora);

  const usuario = await prisma.usuario.findUnique({ where: { email } });
  // Sem usuário, confere contra um hash falso: o tempo não revela se o e-mail existe.
  const ok = await senhaConfere(entrada.password, usuario?.senhaHash ?? (await hashDeSenhaFalso()));
  if (!usuario || !ok) {
    throw new ErroDeDominio(401, "INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
  }
  limiteDeLogin.limpar([`email:${email}`]);
  limiteDeLogin.devolver(chaves, pedido.agora);
  return emTransacao((tx) => abrirSessao(tx, usuario, pedido.agora, entrada.deviceName ?? null));
}

type ResultadoDaRenovacao =
  | { ok: true; sessao: SessionResponse }
  | { ok: false; mensagem: string };

export async function renovar(refreshToken: string, pedido: Pedido): Promise<SessionResponse> {
  const { agora } = pedido;
  const hash = hashDoRefreshToken(refreshToken);
  // A revogação por reuso precisa ser gravada ANTES do 401: a transação devolve o
  // resultado e o erro sai depois do commit.
  const resultado = await emTransacao(async (tx): Promise<ResultadoDaRenovacao> => {
    const sessao = await tx.sessao.findUnique({ where: { tokenHash: hash }, include: { usuario: true } });
    if (!sessao) {
      const usado = await tx.tokenDeSessaoUsado.findUnique({ where: { tokenHash: hash } });
      if (usado) {
        await tx.sessao.updateMany({
          where: { id: usado.sessaoId, revogadaEm: null },
          data: { revogadaEm: agora },
        });
        return {
          ok: false,
          mensagem: "Sessão encerrada por segurança (token de renovação reutilizado). Entre de novo.",
        };
      }
      return { ok: false, mensagem: "Sessão inválida. Entre de novo." };
    }
    const senhaTrocada = sessao.usuario.senhaAlteradaEm !== null && sessao.usuario.senhaAlteradaEm > sessao.criadaEm;
    if (sessao.revogadaEm !== null || sessao.expiraEm <= agora || senhaTrocada) {
      return { ok: false, mensagem: "Sessão encerrada. Entre de novo." };
    }

    const novo = novoRefreshToken();
    const expiraEm = new Date(agora.getTime() + DURACAO_DA_SESSAO_MS);
    // Condicional no hash antigo: de dois refresh simultâneos com o mesmo token, só um
    // troca; o outro é reuso.
    const trocou = await tx.sessao.updateMany({
      where: { id: sessao.id, tokenHash: hash, revogadaEm: null },
      data: { tokenHash: hashDoRefreshToken(novo), ultimoUsoEm: agora, expiraEm },
    });
    if (trocou.count !== 1) {
      await tx.sessao.updateMany({ where: { id: sessao.id, revogadaEm: null }, data: { revogadaEm: agora } });
      return { ok: false, mensagem: "Sessão encerrada por segurança (renovação duplicada). Entre de novo." };
    }
    await tx.tokenDeSessaoUsado.create({ data: { tokenHash: hash, sessaoId: sessao.id, usadoEm: agora } });
    await tx.tokenDeSessaoUsado.deleteMany({
      where: { sessaoId: sessao.id, usadoEm: { lt: new Date(agora.getTime() - DURACAO_DA_SESSAO_MS) } },
    });

    const acesso = assinarAccessToken({ usuarioId: sessao.usuarioId, sessaoId: sessao.id, agora });
    return {
      ok: true,
      sessao: {
        accessToken: acesso.token,
        accessTokenExpiresAt: acesso.expiraEm.toISOString(),
        refreshToken: novo,
        refreshTokenExpiresAt: expiraEm.toISOString(),
        user: usuarioParaApi(sessao.usuario),
      },
    };
  });
  if (!resultado.ok) throw naoAutorizado(resultado.mensagem);
  return resultado.sessao;
}

/** Revoga a sessão do refresh token (atual ou já trocado). Idempotente. */
export async function sair(refreshToken: string, pedido: Pedido): Promise<void> {
  const hash = hashDoRefreshToken(refreshToken);
  const usado = await prisma.tokenDeSessaoUsado.findUnique({ where: { tokenHash: hash } });
  await prisma.sessao.updateMany({
    where: { revogadaEm: null, OR: [{ tokenHash: hash }, ...(usado ? [{ id: usado.sessaoId }] : [])] },
    data: { revogadaEm: pedido.agora },
  });
}

/**
 * Access token → quem pede. Confere assinatura e validade, e que a sessão segue viva
 * (não revogada nem expirada, senha não trocada depois dela).
 */
export async function autenticar(accessToken: string, agora: Date): Promise<ContextoDoUsuario> {
  const conteudo = verificarAccessToken(accessToken, agora);
  const sessao = await prisma.sessao.findUnique({
    where: { id: conteudo.sid },
    select: {
      usuarioId: true,
      criadaEm: true,
      revogadaEm: true,
      expiraEm: true,
      usuario: { select: { fuso: true, senhaAlteradaEm: true } },
    },
  });
  const viva =
    sessao !== null &&
    sessao.usuarioId === conteudo.sub &&
    sessao.revogadaEm === null &&
    sessao.expiraEm > agora &&
    !(sessao.usuario.senhaAlteradaEm !== null && sessao.usuario.senhaAlteradaEm > sessao.criadaEm);
  if (!viva) throw naoAutorizado("Sessão encerrada. Entre de novo.");
  return { usuarioId: sessao.usuarioId, fuso: sessao.usuario.fuso, agora, sessaoId: conteudo.sid, porIa: false };
}

/**
 * Quem um agente (MCP) representa, enquanto não há OAuth: a conta única do LifeLogs.
 * Nenhuma conta → recusa (o usuário cria no app). Uma → ela. Mais de uma (só em dev ou
 * teste) → a do e-mail de cadastro (`SIGNUP_EMAIL`), senão recusa. O contexto sai com
 * `porIa: true`: tudo que o agente cria ou registra leva a marca "criado por IA".
 */
export async function contextoDoAgente(pedido: {
  agora: Date;
  emailDaConta?: string | undefined;
}): Promise<ContextoDoUsuario> {
  const campos = { id: true, fuso: true } as const;
  const contas = await prisma.usuario.findMany({ select: campos, take: 2 });
  if (contas.length === 0) {
    throw regraViolada("Ainda não há conta no LifeLogs: crie a conta no app antes de usar o agente.");
  }
  let conta = contas.length === 1 ? contas[0]! : null;
  if (conta === null) {
    const email = pedido.emailDaConta ? normalizarEmail(pedido.emailDaConta) : null;
    conta = email ? await prisma.usuario.findUnique({ where: { email }, select: campos }) : null;
    if (conta === null) {
      throw regraViolada(
        "Há mais de uma conta neste LifeLogs e nenhuma é a de SIGNUP_EMAIL: não sei qual usar.",
      );
    }
  }
  return { usuarioId: conta.id, fuso: conta.fuso, agora: pedido.agora, sessaoId: null, porIa: true };
}

export async function perfil(ctx: ContextoDoUsuario): Promise<MeResponse> {
  const u = await prisma.usuario.findUniqueOrThrow({ where: { id: ctx.usuarioId } });
  return { ...usuarioParaApi(u), today: hojeDoUsuario(ctx.agora, u.fuso) };
}

/** `PATCH /me`: nome e fuso. Trocar o fuso muda o "hoje" de tudo a partir de agora. */
export async function atualizarPerfil(ctx: ContextoDoUsuario, entrada: UpdateMeRequest): Promise<MeResponse> {
  const fuso = entrada.timezone !== undefined ? exigirFuso(entrada.timezone) : undefined;
  const u = await prisma.usuario.update({
    where: { id: ctx.usuarioId },
    data: {
      ...(entrada.name !== undefined ? { nome: entrada.name } : {}),
      ...(fuso !== undefined ? { fuso } : {}),
    },
  });
  return { ...usuarioParaApi(u), today: hojeDoUsuario(ctx.agora, u.fuso) };
}
