import type { MensagemDePush, RemetenteDePush } from "../../lib/fcm.js";
import { prisma } from "../../lib/prisma.js";

/**
 * Entrega de um push a vários aparelhos. Token que o FCM recusa de vez (UNREGISTERED /
 * INVALID_ARGUMENT) desativa o aparelho; falha passageira só conta. Nada aqui loga ou
 * devolve o token.
 */

/** Onde o domínio escreve o log (o logger do Fastify serve). */
export interface Registro {
  info(objeto: object, mensagem: string): void;
  warn(objeto: object, mensagem: string): void;
  error(objeto: object, mensagem: string): void;
}

export interface AparelhoAtivo {
  id: string;
  token: string;
}

export interface ResultadoDaEntrega {
  enviados: number;
  desativados: number;
  falhas: number;
  /** Código de cada falha passageira (sem token), para o log. */
  detalhes: string[];
}

export async function entregar(
  aparelhos: readonly AparelhoAtivo[],
  mensagem: MensagemDePush,
  remetente: RemetenteDePush,
): Promise<ResultadoDaEntrega> {
  const resultados = await Promise.all(aparelhos.map((a) => remetente.enviar(a.token, mensagem)));
  const invalidos = aparelhos.filter((_, i) => {
    const r = resultados[i]!;
    return !r.ok && r.motivo === "tokenInvalido";
  });
  if (invalidos.length > 0) {
    await prisma.dispositivoPush.updateMany({
      where: { id: { in: invalidos.map((a) => a.id) } },
      data: { ativo: false },
    });
  }
  const detalhes = resultados.flatMap((r) => (!r.ok && r.motivo === "falha" ? [r.detalhe] : []));
  return {
    enviados: resultados.filter((r) => r.ok).length,
    desativados: invalidos.length,
    falhas: detalhes.length,
    detalhes,
  };
}
