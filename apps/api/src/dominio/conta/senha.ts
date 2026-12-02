import { randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from "node:crypto";
import { PASSWORD_MIN_LENGTH } from "@lifelogs/shared";
import { regraViolada } from "../../lib/erros.js";

/**
 * Senha com scrypt do Node (sem dependência nova). O texto guardado leva o algoritmo
 * e os parâmetros, para dar para subir o custo depois sem invalidar as senhas antigas:
 * `scrypt$N$r$p$<sal base64url>$<hash base64url>`.
 */
const N = 16_384;
const R = 8;
const P = 1;
const TAMANHO_DO_HASH = 64;
const TAMANHO_DO_SAL = 16;
/** 128·N·r = 16 MiB por hash; o padrão do Node (32 MiB) já cobre, mas fica explícito. */
const MEMORIA_MAXIMA = 64 * 1024 * 1024;

function derivar(senha: string, sal: Buffer, n: number, r: number, p: number, tamanho: number) {
  const opcoes: ScryptOptions = { N: n, r, p, maxmem: MEMORIA_MAXIMA };
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(senha.normalize("NFKC"), sal, tamanho, opcoes, (erro, chave) =>
      erro ? reject(erro) : resolve(chave),
    );
  });
}

/** Regra da senha (o contrato da API confere o mesmo; o MCP/OAuth passa por aqui). */
export function validarSenhaNova(senha: string): void {
  if (senha.length < PASSWORD_MIN_LENGTH) {
    throw regraViolada(`A senha tem ao menos ${PASSWORD_MIN_LENGTH} caracteres.`);
  }
}

export async function gerarHashDeSenha(senha: string): Promise<string> {
  const sal = randomBytes(TAMANHO_DO_SAL);
  const hash = await derivar(senha, sal, N, R, P, TAMANHO_DO_HASH);
  return ["scrypt", N, R, P, sal.toString("base64url"), hash.toString("base64url")].join("$");
}

/** Confere em tempo constante. Hash em formato desconhecido = senha errada (nunca lança). */
export async function senhaConfere(senha: string, guardado: string): Promise<boolean> {
  const partes = guardado.split("$");
  if (partes.length !== 6 || partes[0] !== "scrypt") return false;
  const [n, r, p] = partes.slice(1, 4).map(Number) as [number, number, number];
  if (![n, r, p].every((x) => Number.isInteger(x) && x > 0)) return false;
  const sal = Buffer.from(partes[4]!, "base64url");
  const esperado = Buffer.from(partes[5]!, "base64url");
  if (esperado.length === 0) return false;
  try {
    const calculado = await derivar(senha, sal, n, r, p, esperado.length);
    return timingSafeEqual(calculado, esperado);
  } catch {
    return false;
  }
}

/**
 * Hash de uma senha que ninguém sabe: o login com e-mail inexistente confere contra
 * ele, para levar o mesmo tempo que um e-mail que existe (não vaza quem tem conta).
 */
let hashFalso: Promise<string> | null = null;
export function hashDeSenhaFalso(): Promise<string> {
  hashFalso ??= gerarHashDeSenha(randomBytes(32).toString("base64url"));
  return hashFalso;
}
