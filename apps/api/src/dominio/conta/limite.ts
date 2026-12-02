import { ErroDeDominio } from "../../lib/erros.js";

/**
 * Limite de tentativas por chave numa janela deslizante (15 min). Duas regras:
 * - **rígida** (IP no login, IP no cadastro): `maximo` tentativas na janela, depois 429
 *   até a mais antiga sair;
 * - **espera progressiva** (e-mail no login): a partir da `aPartirDe`-ésima falha, a
 *   próxima tentativa só vale `2^(k − aPartirDe + 1)` s depois da última (k = falhas na
 *   janela), com teto `tetoMs`. Quem sabe o e-mail do dono não o tranca por 15 min com
 *   10 tentativas: no máximo o obriga a esperar alguns minutos entre tentativas.
 *
 * Guardado EM MEMÓRIA, por instância: com várias réplicas da API, cada uma conta à
 * parte, e reiniciar zera. Para uma conta pessoal numa instância só (Railway hoje),
 * basta; com mais réplicas, mover para o banco. O IP é o real só com `TRUST_PROXY_HOPS`
 * certo (Railway: 1); sem ele, todos parecem o proxy.
 */
export interface EsperaProgressiva {
  /** Qual chave segue a espera progressiva (as outras são rígidas). */
  aplicaA(chave: string): boolean;
  aPartirDe: number;
  tetoMs: number;
}

export class LimiteDeTentativas {
  private readonly falhas = new Map<string, number[]>();

  constructor(
    readonly maximo = 10,
    readonly janelaMs = 15 * 60_000,
    readonly progressiva: EsperaProgressiva | null = null,
    /** Texto do 429 ("entrar", "criar a conta"). */
    readonly acao = "entrar",
  ) {}

  private recentes(chave: string, agora: number): number[] {
    const lista = (this.falhas.get(chave) ?? []).filter((t) => t > agora - this.janelaMs);
    if (lista.length === 0) this.falhas.delete(chave);
    else this.falhas.set(chave, lista);
    return lista;
  }

  /** Até quando (ms) a chave está barrada, ou 0. */
  private liberaEm(chave: string, t: number): number {
    const lista = this.recentes(chave, t);
    const p = this.progressiva;
    if (p?.aplicaA(chave)) {
      if (lista.length < p.aPartirDe) return 0;
      const espera = Math.min(2 ** (lista.length - p.aPartirDe + 1) * 1000, p.tetoMs);
      return lista.at(-1)! + espera;
    }
    return lista.length >= this.maximo ? lista[lista.length - this.maximo]! + this.janelaMs : 0;
  }

  /** Recusa com 429 se alguma chave está barrada. `Retry-After` = quando ela libera. */
  conferir(chaves: readonly string[], agora: Date): void {
    const t = agora.getTime();
    const espera = Math.max(0, ...chaves.map((c) => this.liberaEm(c, t) - t));
    if (espera > 0) {
      const segundos = Math.max(1, Math.ceil(espera / 1000));
      const quando = segundos < 60 ? `${segundos} s` : `${Math.ceil(segundos / 60)} min`;
      throw new ErroDeDominio(
        429,
        "TOO_MANY_REQUESTS",
        `Muitas tentativas de ${this.acao}. Tente de novo em ${quando}.`,
        { "retry-after": String(segundos) },
      );
    }
  }

  registrarFalha(chaves: readonly string[], agora: Date): void {
    const t = agora.getTime();
    for (const chave of chaves) this.falhas.set(chave, [...this.recentes(chave, t), t]);
    // Poda geral de vez em quando: chaves antigas não ficam para sempre.
    if (this.falhas.size > 1000) for (const chave of [...this.falhas.keys()]) this.recentes(chave, t);
  }

  /**
   * Confere e JÁ conta a tentativa, no mesmo passo síncrono (atômico no Node): pedidos em
   * paralelo não passam todos do `conferir` antes de o primeiro chegar a `registrarFalha`
   * (que só viria depois do scrypt). Quem acerta a senha devolve com `devolver`.
   */
  reservar(chaves: readonly string[], agora: Date): void {
    this.conferir(chaves, agora);
    this.registrarFalha(chaves, agora);
  }

  /** Desfaz uma tentativa reservada em `agora` (o login deu certo). */
  devolver(chaves: readonly string[], agora: Date): void {
    const t = agora.getTime();
    for (const chave of chaves) {
      const lista = this.falhas.get(chave);
      const i = lista?.lastIndexOf(t) ?? -1;
      if (!lista || i < 0) continue;
      lista.splice(i, 1);
      if (lista.length === 0) this.falhas.delete(chave);
    }
  }

  limpar(chaves: readonly string[]): void {
    for (const chave of chaves) this.falhas.delete(chave);
  }

  /** Testes. */
  limparTudo(): void {
    this.falhas.clear();
  }
}

/**
 * Login desta instância: por IP, 10 falhas em 15 min (rígido); por e-mail, espera
 * progressiva a partir da 5ª falha (2 s, 4 s, 8 s … teto 5 min).
 */
export const limiteDeLogin = new LimiteDeTentativas(10, 15 * 60_000, {
  aplicaA: (chave) => chave.startsWith("email:"),
  aPartirDe: 5,
  tetoMs: 5 * 60_000,
});

/** Cadastro: 5 tentativas por IP em 15 min (todas contam, deram certo ou não). */
export const limiteDeCadastro = new LimiteDeTentativas(5, 15 * 60_000, null, "criar a conta");
