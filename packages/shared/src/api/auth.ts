import { z } from "zod";
import { dateSchema, idSchema, instantSchema } from "./comum.js";

/**
 * Conta única (decisão 2026-12-02, etapa 2): `POST /auth/signup` só funciona enquanto
 * não existe usuário. Sessão = access token (15 min, `Authorization: Bearer`) +
 * refresh token opaco (90 dias, troca a cada uso: guarde sempre o último).
 */

export const PASSWORD_MIN_LENGTH = 10;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `A senha tem ao menos ${PASSWORD_MIN_LENGTH} caracteres.`)
  .max(200);

/** Fuso IANA (`America/Sao_Paulo`). O servidor confere se existe. */
export const timezoneSchema = z.string().trim().min(1).max(64);

const emailSchema = z.string().trim().email().max(254);
/** Rótulo do aparelho para a lista de sessões ("Pixel 8"). */
const deviceNameSchema = z.string().trim().min(1).max(80);

/** `GET /auth/status` (público). */
export const authStatusResponseSchema = z.object({ needsSignup: z.boolean() });

/** `POST /auth/signup`. */
export const signupRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(80).optional(),
  timezone: timezoneSchema,
  deviceName: deviceNameSchema.optional(),
});

/** `POST /auth/login`. */
export const loginRequestSchema = z.object({
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(200),
  deviceName: deviceNameSchema.optional(),
});

/** `POST /auth/refresh` e `POST /auth/logout`. */
export const refreshRequestSchema = z.object({ refreshToken: z.string().min(1).max(200) });
export const logoutRequestSchema = refreshRequestSchema;

export const userSchema = z.object({
  id: idSchema,
  email: z.string(),
  name: z.string().nullable(),
  timezone: z.string(),
});

/** Resposta de signup (201), login e refresh (200). */
export const sessionResponseSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: instantSchema,
  refreshToken: z.string(),
  refreshTokenExpiresAt: instantSchema,
  user: userSchema,
});

/** `GET /me` e `PATCH /me`. `today` = o dia de agora no fuso da conta. */
export const meResponseSchema = userSchema.extend({ today: dateSchema });

/** `PATCH /me`. */
export const updateMeRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(80).nullable().optional(),
    timezone: timezoneSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nada para mudar.");

export type SignupRequest = z.infer<typeof signupRequestSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;
export type User = z.infer<typeof userSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;
