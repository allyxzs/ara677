import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { test } from "node:test";

const RAIZ = new URL("..", import.meta.url).pathname;

function rodar(args: string[]): { status: number; stdout: string; stderr: string } {
  const r = spawnSync("./bin/ara677", args, { cwd: RAIZ, encoding: "utf8" });
  return { status: r.status ?? 1, stdout: r.stdout, stderr: r.stderr };
}

test("--version e --help", () => {
  const versao = rodar(["--version"]);
  assert.equal(versao.status, 0);
  assert.equal(versao.stdout.trim(), "ara677 1.0.0");
  const ajuda = rodar(["--help"]);
  assert.equal(ajuda.status, 0);
  assert.ok(ajuda.stdout.includes("simular exemplo/cenario.json"));
  assert.ok(ajuda.stdout.includes("127.0.0.1:6770"));
});

test("demo roda offline e é idêntica entre execuções", () => {
  const a = rodar(["demo"]);
  const b = rodar(["demo"]);
  assert.equal(a.status, 0);
  assert.equal(a.stdout, b.stdout);
  assert.ok(a.stdout.includes("nenhuma rede externa tocada"));
  assert.ok(!a.stdout.includes("demo-segredo-123"));
});

test("simular no exemplo chega ao sucesso e mascara o segredo", () => {
  const r = rodar(["simular", "exemplo/cenario.json"]);
  assert.equal(r.status, 0);
  assert.ok(r.stdout.includes("Webhook de cobrança instável"));
  assert.ok(r.stdout.includes("Desfecho: SUCESSO"));
  assert.ok(!r.stdout.includes("exemplo-segredo"));
});

test("simular --json devolve JSON válido", () => {
  const saida = execFileSync("./bin/ara677", ["simular", "exemplo/cenario.json", "--json"], {
    cwd: RAIZ,
    encoding: "utf8",
  });
  const sim = JSON.parse(saida) as { desfecho: string; totalTentativas: number };
  assert.equal(sim.desfecho, "sucesso");
  assert.equal(sim.totalTentativas, 4);
});

test("grafico imprime SVG determinístico", () => {
  const a = rodar(["grafico"]);
  const b = rodar(["grafico"]);
  assert.equal(a.status, 0);
  assert.ok(a.stdout.startsWith("<svg"));
  assert.equal(a.stdout, b.stdout);
});

test("comando desconhecido e arquivo ausente falham com código", () => {
  assert.equal(rodar(["voar"]).status, 2);
  const ausente = rodar(["simular", "exemplo/nao-existe.json"]);
  assert.equal(ausente.status, 1);
  assert.ok(ausente.stderr.includes("não consegui ler"));
  assert.equal(rodar(["simular"]).status, 2);
});
