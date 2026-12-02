import { validarCadastro, validarEntrada } from "../conta";
import {
  alternarDia,
  dicaDaMeta,
  habitoInicial,
  passoDaMeta,
  pedidoDoHabito,
  validarHabito,
} from "../habito";

describe("Novo hábito (§3.11)", () => {
  it("padrão: todos os dias ativos, meta 4", () => {
    expect(habitoInicial()).toEqual({ nome: "", forma: "polvo", cor: "roxo", diasAtivos: [0, 1, 2, 3, 4, 5, 6], meta: 4 });
  });

  it("meta anda de 1 em 1 entre 1 e 12", () => {
    expect(passoDaMeta(4, 1)).toBe(5);
    expect(passoDaMeta(1, -1)).toBe(1);
    expect(passoDaMeta(12, 1)).toBe(12);
  });

  it.each([
    [1, "1 = 1 fácil"],
    [2, "2 = 1 média"],
    [3, "3 = 1 difícil ou 1 média + 1 fácil"],
    [4, "4 = 2 médias ou 1 difícil + 1 fácil"],
    [6, "6 = 2 difíceis ou 3 médias"],
    [7, "7 = 2 difíceis + 1 fácil ou 3 médias + 1 fácil"],
    [12, "12 = 4 difíceis ou 6 médias"],
  ])("a dica do que fecha a meta %i", (meta, texto) => {
    expect(dicaDaMeta(meta)).toBe(texto);
  });

  it("valida nome, pelo menos um dia ativo e meta", () => {
    expect(validarHabito({ ...habitoInicial(), nome: " " })).toEqual({ nome: "Dê um nome ao hábito" });
    expect(validarHabito({ ...habitoInicial(), nome: "Inglês", diasAtivos: [] })).toEqual({
      diasAtivos: "Escolha pelo menos um dia",
    });
    expect(validarHabito({ ...habitoInicial(), nome: "Inglês", meta: 13 })).toEqual({ meta: "Meta de 1 a 12" });
    expect(validarHabito({ ...habitoInicial(), nome: "Inglês" })).toEqual({});
    // a meta que o hábito já tem (ex.: criado pela IA com 20) passa; outra fora da faixa, não
    expect(validarHabito({ ...habitoInicial(), nome: "Inglês", meta: 20 }, 20)).toEqual({});
    expect(validarHabito({ ...habitoInicial(), nome: "Inglês", meta: 13 }, 20)).toEqual({ meta: "Meta de 1 a 12" });
  });

  it("alternar dia liga e desliga mantendo a ordem", () => {
    expect(alternarDia([1, 3], 2)).toEqual([1, 2, 3]);
    expect(alternarDia([1, 2, 3], 2)).toEqual([1, 3]);
  });

  it("pedido para a API em inglês", () => {
    expect(pedidoDoHabito({ ...habitoInicial(), nome: " Inglês ", forma: "gota", cor: "azul", diasAtivos: [5, 1] })).toEqual({
      name: "Inglês",
      icon: "gota",
      color: "azul",
      activeWeekdays: [1, 5],
      dailyGoal: 4,
    });
  });
});

describe("Login e cadastro: validação", () => {
  it("login pede e-mail válido e senha", () => {
    expect(validarEntrada({ email: "", senha: "" })).toEqual({ email: "Informe o e-mail", senha: "Informe a senha" });
    expect(validarEntrada({ email: "yuri@", senha: "x" })).toEqual({ email: "E-mail inválido" });
    expect(validarEntrada({ email: " yuri@exemplo.com ", senha: "x" })).toEqual({});
  });

  it("cadastro: senha com mínimo de 10, confirmação igual, nome opcional", () => {
    const ok = { nome: "", email: "yuri@exemplo.com", senha: "0123456789", confirmacao: "0123456789" };
    expect(validarCadastro(ok)).toEqual({});
    expect(validarCadastro({ ...ok, senha: "012345678", confirmacao: "012345678" })).toEqual({
      senha: "Use pelo menos 10 caracteres",
    });
    expect(validarCadastro({ ...ok, confirmacao: "0123456780" })).toEqual({ confirmacao: "As senhas não são iguais" });
  });
});
