import type { Device, DeviceTestResponse, RegisterDeviceRequest } from "@lifelogs/shared";
import { regraViolada } from "../../lib/erros.js";
import type { RemetenteDePush } from "../../lib/fcm.js";
import { prisma } from "../../lib/prisma.js";
import type { ContextoDoUsuario } from "../conta/contexto.js";
import { entregar, type Registro } from "./envio.js";

/**
 * Aparelhos que recebem push. Um token pertence a uma conta por vez: registrar de novo
 * (noutra conta, depois de trocar de login) muda o dono e reativa. Todo acesso filtra
 * pelo usuário, salvo essa troca de dono pelo próprio token (quem tem o token é o aparelho).
 */

interface LinhaDoDispositivo {
  id: string;
  plataforma: "android" | "ios";
  ativo: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

const paraApi = (d: LinhaDoDispositivo): Device => ({
  id: d.id,
  platform: d.plataforma,
  active: d.ativo,
  createdAt: d.criadoEm.toISOString(),
  updatedAt: d.atualizadoEm.toISOString(),
});

/** `POST /devices`: registra ou reativa o aparelho nesta conta. */
export async function registrarDispositivo(ctx: ContextoDoUsuario, entrada: RegisterDeviceRequest): Promise<Device> {
  const linha = await prisma.dispositivoPush.upsert({
    where: { token: entrada.token },
    create: { usuarioId: ctx.usuarioId, token: entrada.token, plataforma: entrada.platform, ativo: true },
    update: { usuarioId: ctx.usuarioId, plataforma: entrada.platform, ativo: true },
  });
  return paraApi(linha);
}

/** `DELETE /devices/:token` (logout): tira o aparelho desta conta. Idempotente. */
export async function removerDispositivo(ctx: ContextoDoUsuario, token: string): Promise<void> {
  await prisma.dispositivoPush.deleteMany({ where: { token, usuarioId: ctx.usuarioId } });
}

/** `POST /devices/test`: um push agora para os aparelhos ativos da conta. */
export async function enviarPushDeTeste(
  ctx: ContextoDoUsuario,
  remetente: RemetenteDePush | null,
  log: Registro,
): Promise<DeviceTestResponse> {
  if (!remetente) throw regraViolada("O envio de notificações não está configurado no servidor.");
  const aparelhos = await prisma.dispositivoPush.findMany({
    where: { usuarioId: ctx.usuarioId, ativo: true },
    select: { id: true, token: true },
    orderBy: { criadoEm: "asc" },
  });
  if (aparelhos.length === 0) {
    throw regraViolada(
      "Nenhum aparelho com notificações ativas nesta conta. Abra o app no celular e permita as notificações.",
    );
  }
  const r = await entregar(
    aparelhos,
    {
      titulo: "LifeLogs",
      corpo: "Notificações funcionando. Os lembretes chegam assim.",
      dados: { kind: "test" },
    },
    remetente,
  );
  log.info(
    { aparelhos: aparelhos.length, enviados: r.enviados, desativados: r.desativados, falhas: r.detalhes },
    "push de teste",
  );
  return { devices: aparelhos.length, sent: r.enviados, deactivated: r.desativados, failed: r.falhas };
}
