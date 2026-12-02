/**
 * `fetch` mínimo sobre `node:http`, para os testes de integração contra a API local: o
 * preset do React Native troca o `fetch` global do Jest por um falso. Só o que o cliente
 * usa: método, cabeçalhos, corpo, `signal`, `status`, `ok` e `text()`.
 */
/** O pedaço de `node:http` usado aqui (o app não tem `@types/node`). */
interface RespostaNode {
  statusCode?: number;
  setEncoding(c: string): void;
  on(evento: "data" | "end", f: (c: string) => void): void;
}
interface PedidoNode {
  on(evento: "error", f: (e: Error) => void): void;
  destroy(e: Error): void;
  write(corpo: string): void;
  end(): void;
}
// eslint-disable-next-line @typescript-eslint/no-require-imports
const http = require("node:http") as {
  request(url: string, op: { method: string; headers?: Record<string, string> }, cb: (r: RespostaNode) => void): PedidoNode;
};

export function fetchNode(url: string, init: RequestInit = {}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      { method: init.method ?? "GET", headers: init.headers as Record<string, string> },
      (res: RespostaNode) => {
        let corpo = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => (corpo += c));
        res.on("end", () => {
          const status = res.statusCode ?? 0;
          resolve({ status, ok: status >= 200 && status < 300, text: async () => corpo } as Response);
        });
      },
    );
    req.on("error", reject);
    init.signal?.addEventListener("abort", () => req.destroy(new Error("abortado")));
    if (typeof init.body === "string") req.write(init.body);
    req.end();
  });
}
