import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test, before, after } from "node:test";
import { criarServidor } from "../src/servidor.ts";

let base = "";
let servidor: ReturnType<typeof criarServidor>;

before(async () => {
  servidor = criarServidor();
  await new Promise<void>((resolve) => servidor.listen(0, "127.0.0.1", resolve));
  const porta = (servidor.address() as AddressInfo).port;
  base = `http://127.0.0.1:${porta}`;
});

after(async () => {
  await new Promise<void>((resolve) => servidor.close(() => resolve()));
});

test("GET /api/health responde exatamente o contrato", async () => {
  const resposta = await fetch(`${base}/api/health`);
  assert.equal(resposta.status, 200);
  assert.equal(await resposta.text(), '{"ok":true,"agente":"ara677","porta":6770}');
});

test("GET /api/demo traz os três cenários", async () => {
  const resposta = await fetch(`${base}/api/demo`);
  assert.equal(resposta.status, 200);
  const demo = (await resposta.json()) as {
    agente: string;
    simulacoes: { desfecho: string }[];
  };
  assert.equal(demo.agente, "ara677");
  assert.equal(demo.simulacoes.length, 3);
  assert.equal(demo.simulacoes[0].desfecho, "sucesso");
});

test("POST /api/simular simula e devolve a linha do tempo", async () => {
  const resposta = await fetch(`${base}/api/simular`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      nome: "via api",
      resultados: [
        { resultado: "falha", codigo: 503 },
        { resultado: "sucesso", codigo: 200 },
      ],
    }),
  });
  assert.equal(resposta.status, 200);
  const sim = (await resposta.json()) as {
    desfecho: string;
    tentativas: unknown[];
    esperasMs: number[];
  };
  assert.equal(sim.desfecho, "sucesso");
  assert.equal(sim.tentativas.length, 2);
  assert.equal(sim.esperasMs.length, 1);
});

test("POST /api/simular com cenário inválido responde 400", async () => {
  const resposta = await fetch(`${base}/api/simular`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ resultados: [] }),
  });
  assert.equal(resposta.status, 400);
  const corpo = (await resposta.json()) as { ok: boolean; erro: string };
  assert.equal(corpo.ok, false);
  assert.ok(corpo.erro.includes("resultados"));
});

test("página inicial é o bumerangue, sem recursos externos", async () => {
  const resposta = await fetch(`${base}/`);
  assert.equal(resposta.status, 200);
  const html = await resposta.text();
  assert.ok(html.includes("ARA 677 · Retry Inteligente"));
  assert.ok(html.includes("arco-voo"));
  assert.ok(html.includes("/api/simular"));
  assert.ok(!/https?:\/\/(?!127\.0\.0\.1)/.test(html.replace("http://127.0.0.1", "")));
  assert.ok(!html.includes("cdn"));
});

test("rota desconhecida é 404 e método errado é 405", async () => {
  assert.equal((await fetch(`${base}/nada`)).status, 404);
  assert.equal((await fetch(`${base}/api/simular`)).status, 405);
});
