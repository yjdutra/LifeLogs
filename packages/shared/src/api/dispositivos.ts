import { z } from "zod";
import { dateSchema, idSchema, instantSchema } from "./comum.js";

/**
 * Aparelhos que recebem push (FCM HTTP v1) e o que vai dentro da notificação. O app
 * pega o token nativo (`getDevicePushTokenAsync`) e o registra depois do login e a cada
 * abertura. O token nunca volta nas respostas nem vai para o log.
 */

export const devicePlatformSchema = z.enum(["android", "ios"]);

/** Token do FCM: texto sem espaço (o do Android tem ~160 caracteres). */
export const deviceTokenSchema = z
  .string()
  .min(16)
  .max(4096)
  .regex(/^[\x21-\x7e]+$/, "Token inválido");

/**
 * `POST /devices`: registra (ou reativa) o aparelho nesta conta. Se o token já era de
 * outra conta, o aparelho muda de dono (um aparelho, uma conta por vez).
 */
export const registerDeviceRequestSchema = z.object({
  token: deviceTokenSchema,
  platform: devicePlatformSchema,
});

export const deviceSchema = z.object({
  id: idSchema,
  platform: devicePlatformSchema,
  active: z.boolean(),
  createdAt: instantSchema,
  updatedAt: instantSchema,
});

export const deviceResponseSchema = z.object({ device: deviceSchema });

/** `DELETE /devices/:token` (no logout, ANTES do `/auth/logout`). 204, idempotente. */
export const deviceTokenParamsSchema = z.object({ token: deviceTokenSchema });

/**
 * `POST /devices/test`: push de teste agora para os aparelhos ativos da conta. Sem
 * aparelho ativo, ou com o envio desligado no servidor: 422 `RULE_VIOLATION`.
 */
export const deviceTestResponseSchema = z.object({
  /** Aparelhos ativos quando o teste começou. */
  devices: z.number().int(),
  sent: z.number().int(),
  /** Desativados agora (o FCM disse que o token não vale mais). */
  deactivated: z.number().int(),
  /** Falhas passageiras (rede, FCM fora): tente de novo. */
  failed: z.number().int(),
});

/* ---------------------------------------------------------- dentro do push */

/** Canal Android das notificações de lembrete (importância alta). O app o cria. */
export const PUSH_CHANNEL_REMINDERS = "lembretes";

/** Tipos de push que o servidor manda (campo `kind` do `data`). */
export const pushKindSchema = z.enum(["reminder", "test"]);

/**
 * O `data` do push (o FCM só leva texto). `url` abre o item no app:
 * `lifelogs://item/{itemId}?data={originalDate}`. O push de teste só traz `kind`.
 */
export const pushDataSchema = z.object({
  kind: pushKindSchema,
  url: z.string().optional(),
  itemId: idSchema.optional(),
  /** Identidade da ocorrência (a data da regra). */
  originalDate: dateSchema.optional(),
  /** Onde ela cai (≠ `originalDate` se foi movida). */
  date: dateSchema.optional(),
});

export type DevicePlatform = z.infer<typeof devicePlatformSchema>;
export type RegisterDeviceRequest = z.infer<typeof registerDeviceRequestSchema>;
export type Device = z.infer<typeof deviceSchema>;
export type DeviceResponse = z.infer<typeof deviceResponseSchema>;
export type DeviceTestResponse = z.infer<typeof deviceTestResponseSchema>;
export type PushKind = z.infer<typeof pushKindSchema>;
export type PushData = z.infer<typeof pushDataSchema>;
