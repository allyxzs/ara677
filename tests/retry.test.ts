import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calcularEspera,
  calcularEsperas,
  classificarErro,
  criarRng,
  mascararSegredos,
  simular,
  validarPolitica,
  CircuitBreaker,
  ErroRetry,
  POLITICA_PADRAO,
} from "../src/retry.ts";

test("jitter é determinístico: mesma seed, mesma sequência", () => {
  const a = calcularEsperas(POLITICA_PADRAO, 8);
  const b = calcularEsperas(POLITICA_PADRAO, 8);
  assert.deepEqual(a, b);
  const rng1 = criarRng(677);
  const rng2 = criarRng(677);
  assert.deepEqual([rng1(), rng1(), rng1()], [rng2(), rng2(), rng2()]);
});

test("seed diferente muda a sequência de esperas", () => {
  const a = calcularEsperas(POLITICA_PADRAO, 6);
  const b = calcularEsperas({ ...POLITICA_PADRAO, seed: 42 }, 6);
  assert.notDeepEqual(a, b);
});

test("sem jitter, backoff é exponencial puro", () => {
  const politica = { ...POLITICA_PADRAO, jitterFracao: 0, tetoMs: 100000 };
  assert.deepEqual(calcularEsperas(politica, 5), [200, 400, 800, 1600, 3200]);
});

test("teto limita qualquer espera, mesmo com jitter para cima", () => {
  const esperas = calcularEsperas(POLITICA_PADRAO, 20);
  assert.ok(esperas.every((e) => e <= POLITICA_PADRAO.tetoMs));
  assert.equal(calcularEspera(POLITICA_PADRAO, 30, 0.999), POLITICA_PADRAO.tetoMs);
});

test("jitter fica dentro da faixa ±fração/2 do valor bruto", () => {
  const politica = { ...POLITICA_PADRAO, tetoMs: 1000000 };
  for (let retry = 1; retry <= 6; retry++) {
    const bruto = 200 * 2 ** (retry - 1);
    for (const aleatorio of [0, 0.25, 0.5, 0.999]) {
      const espera = calcularEspera(politica, retry, aleatorio);
      assert.ok(espera >= Math.floor(bruto * 0.8) - 1, `${espera} < faixa`);
      assert.ok(espera <= Math.ceil(bruto * 1.2) + 1, `${espera} > faixa`);
    }
  }
});

test("classificação: temporários clássicos", () => {
  for (const codigo of [408, 429, 500, 502, 503, 504, 599]) {
    assert.equal(classificarErro(codigo).classe, "temporario", String(codigo));
  }
  for (const codigo of ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "EAI_AGAIN", "timeout"]) {
    assert.equal(classificarErro(codigo).classe, "temporario", codigo);
  }
});

test("classificação: permanentes clássicos", () => {
  for (const codigo of [400, 401, 403, 404, 409, 422]) {
    assert.equal(classificarErro(codigo).classe, "permanente", String(codigo));
  }
  assert.equal(classificarErro("VALIDACAO").classe, "permanente");
  assert.equal(classificarErro(undefined, "campo obrigatório ausente").classe, "permanente");
});

test("circuit breaker: abre no limiar, sonda após cooldown, sucesso fecha", () => {
  const breaker = new CircuitBreaker({ limiarFalhas: 3, cooldownMs: 4000 });
  assert.equal(breaker.estadoEm(0), "fechado");
  breaker.registrarFalhaTemporaria(100);
  breaker.registrarFalhaTemporaria(200);
  assert.equal(breaker.estadoEm(200), "fechado");
  breaker.registrarFalhaTemporaria(300);
  assert.equal(breaker.estadoEm(300), "aberto");
  assert.equal(breaker.esperaRestanteMs(1300), 3000);
  assert.equal(breaker.estadoEm(4299), "aberto");
  assert.equal(breaker.estadoEm(4300), "meio-aberto");
  assert.equal(breaker.registrarSucesso(), "fechado");
  assert.equal(breaker.falhasConsecutivas, 0);
  assert.equal(breaker.aberturas, 1);
});

test("circuit breaker: sonda que falha reabre na hora", () => {
  const breaker = new CircuitBreaker({ limiarFalhas: 2, cooldownMs: 1000 });
  breaker.registrarFalhaTemporaria(0);
  breaker.registrarFalhaTemporaria(0);
  assert.equal(breaker.estadoEm(1000), "meio-aberto");
  assert.equal(breaker.registrarFalhaTemporaria(1000), "aberto");
  assert.equal(breaker.aberturas, 2);
  assert.equal(breaker.estadoEm(1999), "aberto");
  assert.equal(breaker.estadoEm(2000), "meio-aberto");
});

test("simulação: sucesso após falhas temporárias", () => {
  const sim = simular({
    nome: "teste",
    resultados: [
      { resultado: "falha", codigo: 503 },
      { resultado: "falha", codigo: 429 },
      { resultado: "sucesso", codigo: 200 },
    ],
  });
  assert.equal(sim.desfecho, "sucesso");
  assert.equal(sim.totalTentativas, 3);
  assert.equal(sim.esperasMs.length, 2);
  assert.equal(sim.tentativas[2].esperaAposMs, null);
  assert.ok(sim.tempoTotalMs > sim.esperasMs[0] + sim.esperasMs[1]);
});

test("simulação: erro permanente para na hora, sem espera", () => {
  const sim = simular({
    resultados: [
      { resultado: "falha", codigo: 422 },
      { resultado: "sucesso", codigo: 200 },
    ],
  });
  assert.equal(sim.desfecho, "permanente");
  assert.equal(sim.totalTentativas, 1);
  assert.deepEqual(sim.esperasMs, []);
  assert.equal(sim.breakerFinal, "fechado");
});

test("simulação: esgota maxTentativas mesmo com resultados sobrando", () => {
  const sim = simular({
    politica: { maxTentativas: 3, breaker: { limiarFalhas: 50, cooldownMs: 0 } },
    resultados: Array.from({ length: 10 }, () => ({
      resultado: "falha" as const,
      codigo: 503,
    })),
  });
  assert.equal(sim.desfecho, "esgotado");
  assert.equal(sim.totalTentativas, 3);
  assert.equal(sim.esperasMs.length, 2);
});

test("simulação: breaker aberto impõe cooldown e a sonda fecha", () => {
  const sim = simular({
    politica: {
      maxTentativas: 8,
      esperaBaseMs: 100,
      breaker: { limiarFalhas: 3, cooldownMs: 4000 },
    },
    resultados: [
      { resultado: "falha", codigo: 503, duracaoMs: 10 },
      { resultado: "falha", codigo: 503, duracaoMs: 10 },
      { resultado: "falha", codigo: 503, duracaoMs: 10 },
      { resultado: "sucesso", codigo: 200, duracaoMs: 10 },
    ],
  });
  assert.equal(sim.desfecho, "sucesso");
  assert.equal(sim.aberturasBreaker, 1);
  assert.equal(sim.tentativas[2].breakerDepois, "aberto");
  assert.equal(sim.tentativas[2].esperaAposMs, 4000);
  assert.equal(sim.tentativas[2].esperaPorCooldown, true);
  assert.equal(sim.tentativas[3].breakerAntes, "meio-aberto");
  assert.equal(sim.tentativas[3].breakerDepois, "fechado");
});

test("simulação: cenário curto demais é inconclusivo", () => {
  const sim = simular({ resultados: [{ resultado: "falha", codigo: 503 }] });
  assert.equal(sim.desfecho, "inconclusivo");
  assert.equal(sim.totalTentativas, 1);
});

test("simulação aceita resultados em texto solto", () => {
  const sim = simular({ resultados: ["503", "ECONNRESET", "sucesso"] });
  assert.equal(sim.desfecho, "sucesso");
  assert.equal(sim.tentativas[0].codigo, 503);
  assert.equal(sim.tentativas[1].codigo, "ECONNRESET");
});

test("simulação é determinística byte a byte no JSON", () => {
  const cenario = {
    nome: "fixo",
    resultados: ["503", "503", "429", "sucesso"],
  };
  assert.equal(JSON.stringify(simular(cenario)), JSON.stringify(simular(cenario)));
});

test("segredos são mascarados em mensagens e nomes", () => {
  const sim = simular({
    nome: "token=abc123 cenario",
    resultados: [
      { resultado: "falha", codigo: 503, mensagem: "Bearer xyz789 recusado, senha=hunter2" },
      { resultado: "sucesso" },
    ],
  });
  const texto = JSON.stringify(sim);
  assert.ok(!texto.includes("abc123"));
  assert.ok(!texto.includes("xyz789"));
  assert.ok(!texto.includes("hunter2"));
  assert.equal(mascararSegredos("api_key: segredo)"), "api_key: ***)");
});

test("validação rejeita política e cenário inválidos", () => {
  assert.throws(() => validarPolitica({ maxTentativas: 0 }), ErroRetry);
  assert.throws(() => validarPolitica({ jitterFracao: 2 }), ErroRetry);
  assert.throws(() => validarPolitica({ multiplicador: 0.5 }), ErroRetry);
  assert.throws(() => simular({ resultados: [] }), ErroRetry);
  assert.throws(() => simular({ resultados: [{ resultado: "talvez" }] }), ErroRetry);
  assert.throws(() => simular("nada"), ErroRetry);
});
