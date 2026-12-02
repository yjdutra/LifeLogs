import { Prisma } from "@prisma/client";
import { conflito } from "../../lib/erros.js";
import { prisma } from "../../lib/prisma.js";
import type { DataCivil } from "../datas/index.js";

/**
 * Apoio da camada de banco do domínio: transação, travas e conversão de datas.
 * Só `src/dominio/` importa daqui (guarda de camadas).
 */

export type Tx = Prisma.TransactionClient;

/** `AAAA-MM-DD` → valor de coluna `@db.Date` (meia-noite UTC, como o Prisma lê). */
export const paraData = (d: DataCivil): Date => new Date(`${d}T00:00:00.000Z`);

/** Coluna `@db.Date` → `AAAA-MM-DD`. */
export const deData = (d: Date): DataCivil => d.toISOString().slice(0, 10);

/**
 * Roda `fn` numa transação. Unicidade violada por pedidos simultâneos (dois toques no
 * mesmo "concluir") vira 409 em vez de 500.
 */
export async function emTransacao<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(fn, { maxWait: 10_000, timeout: 30_000 });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      throw conflito("Outro pedido mudou isto ao mesmo tempo. Atualize e tente de novo.");
    }
    throw erro;
  }
}

/**
 * Trava a linha até o fim da transação (`FOR UPDATE`): dois pedidos no mesmo item ou
 * hábito se enfileiram em vez de planejar sobre o mesmo estado antigo.
 */
export async function travar(tx: Tx, tabela: "itens_de_agenda" | "habitos", id: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM ${Prisma.raw(`"${tabela}"`)} WHERE id = ${id}::uuid FOR UPDATE`;
}
