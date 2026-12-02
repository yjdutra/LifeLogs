/**
 * E-mail como a conta o guarda: sem espaços nas pontas e minúsculo, para o UNIQUE do
 * banco valer sem distinguir maiúsculas (o banco confere com um CHECK).
 */
export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}
