// main.ts — CLI do ARA 677 Retry Inteligente.
//
//   bin/ara677 demo [--json]
//   bin/ara677 simular exemplo/cenario.json [--json]
//   bin/ara677 grafico [arquivo]
//   bin/ara677 serve [--porta 6770]
//
// Simulação local e determinística: nenhuma chamada de rede de
// verdade é feita; o cenário descreve as respostas hipotéticas.

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { executarDemo, relatorioDemo } from "./demo.ts";
import { gerarGrafico } from "./grafico.ts";
import { relatorioSimulacao, simular, ErroRetry } from "./retry.ts";
import { servir, PORTA_PADRAO, VERSAO } from "./servidor.ts";

export { VERSAO };

const AJUDA = `ARA 677 · Retry Inteligente ${VERSAO}
Falhas temporárias vencidas com tentativas espertas.

Políticas de nova tentativa desenhadas e simuladas 100% na sua
máquina: backoff exponencial com jitter de semente fixa, teto de
espera, circuit breaker (fechado/aberto/meio-aberto) e
classificação de erro temporário × permanente. Nenhuma chamada de
rede de verdade é feita — você simula o cenário, confere a linha
do tempo e só então leva a política para o código real.

Uso:
  ./bin/ara677 demo                       demonstração offline (3 cenários)
  ./bin/ara677 demo --json                a mesma demo em JSON
  ./bin/ara677 simular exemplo/cenario.json
                                          simula o cenário do arquivo
  ./bin/ara677 simular cenario.json --json
                                          simulação em JSON
  ./bin/ara677 grafico                    imprime assets/grafico.svg
  ./bin/ara677 grafico arq.svg            grava o gráfico em arq.svg
  ./bin/ara677 serve                      bumerangue web em http://127.0.0.1:${PORTA_PADRAO}/
  ./bin/ara677 --version                  versão
  ./bin/ara677 --help                     esta ajuda

Cenário (JSON): {"nome": "...", "politica": {...}, "resultados": [...]}
  politica: maxTentativas, esperaBaseMs, multiplicador, tetoMs,
            jitterFracao (0 a 1), seed,
            breaker: {limiarFalhas, cooldownMs}
  resultados: [{"resultado": "falha", "codigo": 503},
               {"resultado": "falha", "codigo": "ECONNRESET"},
               {"resultado": "sucesso", "codigo": 200}]
              (também aceita textos soltos: "503", "sucesso")

Temporário (repete): timeout, 408, 429, 5xx, ECONNRESET e afins.
Permanente (para na hora): demais 4xx e erros de validação.
Segredos em mensagens são mascarados na saída.
`;

function opcao(args: string[], nome: string): string | undefined {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : undefined;
}

export function executar(argv: string[]): number {
  const [comando, ...args] = argv;
  try {
    switch (comando) {
      case undefined:
      case "help":
      case "--help":
      case "-h":
        console.log(AJUDA);
        return 0;
      case "--version":
      case "-v":
      case "version":
        console.log(`ara677 ${VERSAO}`);
        return 0;
      case "demo": {
        const demo = executarDemo();
        if (args.includes("--json")) {
          console.log(JSON.stringify(demo, null, 2));
        } else {
          console.log(relatorioDemo(demo));
        }
        return 0;
      }
      case "simular": {
        const arquivo = args.find((a) => !a.startsWith("--"));
        if (!arquivo) {
          console.error("uso: ./bin/ara677 simular <cenario.json> [--json]");
          return 2;
        }
        let dados: unknown;
        try {
          dados = JSON.parse(readFileSync(arquivo, "utf8"));
        } catch (erro) {
          const detalhe = erro instanceof Error ? erro.message : String(erro);
          throw new ErroRetry(`não consegui ler o cenário ${arquivo}: ${detalhe}`);
        }
        const sim = simular(dados);
        if (args.includes("--json")) {
          console.log(JSON.stringify(sim, null, 2));
        } else {
          console.log(relatorioSimulacao(sim));
        }
        return 0;
      }
      case "grafico": {
        const arquivo = args.find((a) => !a.startsWith("--"));
        const svg = gerarGrafico();
        if (arquivo) {
          writeFileSync(arquivo, svg);
          console.log(`gráfico gravado em ${arquivo}`);
        } else {
          process.stdout.write(svg);
        }
        return 0;
      }
      case "serve": {
        const portaTexto = opcao(args, "--porta");
        const porta = portaTexto === undefined ? PORTA_PADRAO : Number(portaTexto);
        if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
          console.error(`porta inválida: ${portaTexto}`);
          return 2;
        }
        servir(porta);
        return 0;
      }
      default:
        console.error(`comando desconhecido: ${comando}\n`);
        console.error(AJUDA);
        return 2;
    }
  } catch (erro) {
    if (erro instanceof ErroRetry) {
      console.error(`erro: ${erro.message}`);
      return 1;
    }
    throw erro;
  }
}

const executadoDireto =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (executadoDireto) {
  process.exitCode = executar(process.argv.slice(2));
}
