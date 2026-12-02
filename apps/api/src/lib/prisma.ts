import { PrismaClient } from "@prisma/client";

/** Cliente único do banco. Só a camada de domínio (`src/dominio/`) o importa. */
export const prisma = new PrismaClient({ log: ["warn", "error"] });
