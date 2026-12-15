// demo.ts — demonstração determinística e offline do ARA 677.
// Cenários fictícios fixos, data de referência fixa, jitter de
// semente fixa: a saída é idêntica em qualquer máquina, sempre.
// Nenhuma rede é tocada — as "respostas" são dados do cenário.

import { relatorioSimulacao, simular } from "./retry.ts";
import type { Cenario, Simulacao } from "./retry.ts";

export const DATA_REFERENCIA = "2026-12-15";

export const CENARIOS_DEMO: Cenario[] = [
  {
    nome: "API de pagamentos instável (503, 503, 429 e volta)",
    politica: {
      maxTentativas: 6,
      esperaBaseMs: 200,
      multiplicador: 2,
      tetoMs: 5000,
      jitterFracao: 0.4,
      seed: 677,
      breaker: { limiarFalhas: 4, cooldownMs: 4000 },
    },
    resultados: [
      { resultado: "falha", codigo: 503, mensagem: "upstream fora do ar", duracaoMs: 180 },
      { resultado: "falha", codigo: 503, mensagem: "upstream fora do ar", duracaoMs: 170 },
      { resultado: "falha", codigo: 429, mensagem: "rate limit da conta", duracaoMs: 90 },
      { resultado: "sucesso", codigo: 200, mensagem: "pagamento confirmado", duracaoMs: 240 },
    ],
  },
  {
    nome: "Pedido inválido (422 não se repete)",
    politica: {
      maxTentativas: 6,
      esperaBaseMs: 200,
      multiplicador: 2,
      tetoMs: 5000,
      jitterFracao: 0.4,
      seed: 677,
      breaker: { limiarFalhas: 3, cooldownMs: 4000 },
    },
    resultados: [
      {
        resultado: "falha",
        codigo: 422,
        mensagem: "validação: campo valor obrigatório (token=demo-segredo-123)",
        duracaoMs: 60,
      },
      { resultado: "sucesso", codigo: 200, duracaoMs: 200 },
    ],
  },
  {
    nome: "Serviço caído: breaker abre, sonda acerta a volta",
    politica: {
      maxTentativas: 8,
      esperaBaseMs: 200,
      multiplicador: 2,
      tetoMs: 5000,
      jitterFracao: 0.4,
      seed: 42,
      breaker: { limiarFalhas: 3, cooldownMs: 4000 },
    },
    resultados: [
      { resultado: "falha", codigo: "ECONNRESET", mensagem: "conexão resetada", duracaoMs: 130 },
      { resultado: "falha", codigo: 502, mensagem: "gateway sem resposta", duracaoMs: 150 },
      { resultado: "falha", codigo: "ETIMEDOUT", mensagem: "timeout de leitura", duracaoMs: 2000 },
      { resultado: "sucesso", codigo: 200, mensagem: "serviço de volta", duracaoMs: 210 },
    ],
  },
];

export interface Demo {
  agente: string;
  dataReferencia: string;
  simulacoes: Simulacao[];
}

export function executarDemo(): Demo {
  return {
    agente: "ara677",
    dataReferencia: DATA_REFERENCIA,
    simulacoes: CENARIOS_DEMO.map((cenario) => simular(cenario)),
  };
}

export function relatorioDemo(demo: Demo): string {
  const linhas: string[] = [
    "ARA 677 · Retry Inteligente — demonstração offline",
    `Data de referência: ${demo.dataReferencia} · cenários fictícios, jitter de semente fixa`,
    "O bumerangue volta: cada falha temporária ganha outra tentativa,",
    "com espera crescente, teto e circuit breaker de guarda.",
    "",
  ];
  demo.simulacoes.forEach((sim, i) => {
    linhas.push(`--- Cenário ${i + 1} de ${demo.simulacoes.length} ---`);
    linhas.push(relatorioSimulacao(sim));
    linhas.push("");
  });
  const sucessos = demo.simulacoes.filter((s) => s.desfecho === "sucesso").length;
  linhas.push(
    `Resumo: ${demo.simulacoes.length} cenários · ${sucessos} com sucesso · ` +
      `${demo.simulacoes.reduce((soma, s) => soma + s.totalTentativas, 0)} tentativas no total · ` +
      `nenhuma rede externa tocada.`,
  );
  return linhas.join("\n");
}
