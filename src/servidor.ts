// servidor.ts — HTTP local do ARA 677, só em 127.0.0.1:6770.
// Serve a UI do bumerangue e a API JSON de simulação. Nenhuma rota
// faz chamada externa: simular é cálculo sobre o cenário enviado.

import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { executarDemo } from "./demo.ts";
import { paginaHtml } from "./pagina.ts";
import { simular, ErroRetry } from "./retry.ts";

export const PORTA_PADRAO = 6770;
export const VERSAO = "1.0.0";
const LIMITE_CORPO = 1024 * 1024;

function responderJson(res: ServerResponse, status: number, dados: unknown): void {
  const corpo = JSON.stringify(dados);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(corpo),
    "cache-control": "no-store",
  });
  res.end(corpo);
}

async function lerJson(req: IncomingMessage): Promise<unknown> {
  const pedacos: Buffer[] = [];
  let total = 0;
  for await (const pedaco of req) {
    const buffer = pedaco as Buffer;
    total += buffer.length;
    if (total > LIMITE_CORPO) throw new ErroRetry("corpo da requisição grande demais");
    pedacos.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(pedacos).toString("utf8"));
  } catch {
    throw new ErroRetry("corpo não é JSON válido");
  }
}

export function criarServidor(): Server {
  const demo = executarDemo();
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const caminho = url.pathname;
    try {
      if (caminho === "/") {
        if (req.method !== "GET") {
          return responderJson(res, 405, { ok: false, erro: "método não permitido" });
        }
        const html = paginaHtml(demo);
        res.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "content-length": Buffer.byteLength(html),
          "cache-control": "no-store",
        });
        return res.end(html);
      }
      if (caminho === "/api/health") {
        if (req.method !== "GET") {
          return responderJson(res, 405, { ok: false, erro: "método não permitido" });
        }
        return responderJson(res, 200, { ok: true, agente: "ara677", porta: PORTA_PADRAO });
      }
      if (caminho === "/api/demo") {
        if (req.method !== "GET") {
          return responderJson(res, 405, { ok: false, erro: "método não permitido" });
        }
        return responderJson(res, 200, demo);
      }
      if (caminho === "/api/simular") {
        if (req.method !== "POST") {
          return responderJson(res, 405, { ok: false, erro: "método não permitido" });
        }
        const corpo = await lerJson(req);
        return responderJson(res, 200, simular(corpo));
      }
      return responderJson(res, 404, { ok: false, erro: "rota não encontrada" });
    } catch (erro) {
      if (erro instanceof ErroRetry) {
        return responderJson(res, 400, { ok: false, erro: erro.message });
      }
      return responderJson(res, 500, { ok: false, erro: "erro interno" });
    }
  });
}

export function servir(porta: number = PORTA_PADRAO): Server {
  const servidor = criarServidor();
  servidor.listen(porta, "127.0.0.1", () => {
    console.log(`ARA 677 · Retry Inteligente em http://127.0.0.1:${porta}/ (só local)`);
  });
  return servidor;
}
