import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { executarDemo, relatorioDemo } from "../src/demo.ts";
import { gerarGrafico } from "../src/grafico.ts";

test("demo é determinística e tem os três desfechos esperados", () => {
  const a = executarDemo();
  const b = executarDemo();
  assert.deepEqual(a, b);
  assert.equal(a.dataReferencia, "2026-12-15");
  assert.deepEqual(
    a.simulacoes.map((s) => s.desfecho),
    ["sucesso", "permanente", "sucesso"],
  );
  assert.equal(a.simulacoes[2].aberturasBreaker, 1);
});

test("relatório da demo não vaza o segredo fictício", () => {
  const texto = relatorioDemo(executarDemo());
  assert.ok(texto.includes("ARA 677"));
  assert.ok(!texto.includes("demo-segredo-123"));
  assert.equal(texto, relatorioDemo(executarDemo()));
});

test("grafico é determinístico e bate com assets/grafico.svg", () => {
  const svg = gerarGrafico();
  assert.equal(svg, gerarGrafico());
  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.includes("teto 5000 ms"));
  const emDisco = readFileSync(new URL("../assets/grafico.svg", import.meta.url), "utf8");
  assert.equal(svg, emDisco);
});
