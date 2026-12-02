import { SENHA_MINIMA } from "@/api/contrato";

/**
 * Validação dos formulários de Login e de "Criar sua conta" (só para responder na hora;
 * a API valida de novo e é ela quem manda).
 */

export type ErrosDeCampos<K extends string> = Partial<Record<K, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function erroDeEmail(email: string): string | undefined {
  const e = email.trim();
  if (!e) return "Informe o e-mail";
  if (!EMAIL.test(e)) return "E-mail inválido";
  return undefined;
}

export function validarEntrada(v: { email: string; senha: string }): ErrosDeCampos<"email" | "senha"> {
  const erros: ErrosDeCampos<"email" | "senha"> = {};
  const email = erroDeEmail(v.email);
  if (email) erros.email = email;
  if (!v.senha) erros.senha = "Informe a senha";
  return erros;
}

export interface CamposDeCadastro {
  nome: string;
  email: string;
  senha: string;
  confirmacao: string;
}

export function validarCadastro(v: CamposDeCadastro): ErrosDeCampos<keyof CamposDeCadastro> {
  const erros: ErrosDeCampos<keyof CamposDeCadastro> = {};
  const email = erroDeEmail(v.email);
  if (email) erros.email = email;
  if (v.senha.length < SENHA_MINIMA) erros.senha = `Use pelo menos ${SENHA_MINIMA} caracteres`;
  if (!erros.senha && v.confirmacao !== v.senha) erros.confirmacao = "As senhas não são iguais";
  if (v.nome.trim().length > 80) erros.nome = "Use até 80 caracteres";
  return erros;
}

export const semErros = (e: object): boolean => Object.keys(e).length === 0;
