import { describe, expect, it } from "vitest";
import { urlDoBancoDeTeste } from "./banco-de-teste.js";

const base = "postgresql://u:s@localhost:5433";

describe("urlDoBancoDeTeste", () => {
  it("aceita banco cujo nome termina em _test, com ou sem query string", () => {
    const comQuery = `${base}/lifelogs_test?schema=public`;
    expect(urlDoBancoDeTeste({ TEST_DATABASE_URL: comQuery })).toBe(comQuery);
    expect(urlDoBancoDeTeste({ TEST_DATABASE_URL: `${base}/x_test` })).toBe(`${base}/x_test`);
  });

  it("recusa o banco de desenvolvimento", () => {
    expect(() =>
      urlDoBancoDeTeste({ TEST_DATABASE_URL: `${base}/lifelogs?schema=public` }),
    ).toThrow(/não termina em _test/);
  });

  it("recusa _test fora do nome do banco (ex.: só na query string)", () => {
    expect(() =>
      urlDoBancoDeTeste({ TEST_DATABASE_URL: `${base}/lifelogs?schema=public&x=_test` }),
    ).toThrow(/não termina em _test/);
  });

  it("sem TEST_DATABASE_URL, não cai no DATABASE_URL", () => {
    expect(() => urlDoBancoDeTeste({ DATABASE_URL: `${base}/lifelogs_test` })).toThrow(
      /TEST_DATABASE_URL não definida/,
    );
  });

  it("recusa valor que não é URL", () => {
    expect(() => urlDoBancoDeTeste({ TEST_DATABASE_URL: "lifelogs_test" })).toThrow(/inválida/);
  });
});
