// retry.ts — núcleo do ARA 677 Retry Inteligente.
//
// Políticas de nova tentativa, 100% locais e determinísticas:
//   * backoff exponencial com jitter de semente fixa (LCG próprio,
//     nada de Math.random — a mesma política gera sempre a mesma
//     sequência de esperas, o que torna demo e testes reproduzíveis);
//   * teto de espera aplicado depois do jitter;
//   * circuit breaker fechado → aberto → meio-aberto (sonda), com
//     limiar de falhas consecutivas e cooldown;
//   * classificação de erro temporário × permanente;
//   * simulação de cenários: uma sequência de resultados
//     (sucesso/falha com código) vira uma linha do tempo de
//     tentativas, esperas, estados do breaker e desfecho.
//
// Nenhuma rede externa é tocada: "tentar de novo" aqui é simulação
// sobre dados fornecidos pelo usuário, para desenhar a política
// antes de colocá-la no código de verdade.

export class ErroRetry extends Error {}

export type EstadoBreaker = "fechado" | "aberto" | "meio-aberto";
export type ClasseErro = "temporario" | "permanente";
export type Desfecho = "sucesso" | "esgotado" | "permanente" | "inconclusivo";

export interface PoliticaBreaker {
  /** Falhas temporárias consecutivas que abrem o circuito. */
  limiarFalhas: number;
  /** Quanto tempo o circuito fica aberto antes da sonda (ms). */
  cooldownMs: number;
}

export interface Politica {
  /** Total de tentativas, incluindo a primeira (1 = sem retry). */
  maxTentativas: number;
  /** Espera base antes da 2ª tentativa (ms). */
  esperaBaseMs: number;
  /** Fator de crescimento da espera a cada retry (> 1). */
  multiplicador: number;
  /** Teto absoluto de qualquer espera (ms). */
  tetoMs: number;
  /** Fração de jitter, de 0 (sem jitter) a 1. */
  jitterFracao: number;
  /** Semente do gerador determinístico do jitter. */
  seed: number;
  breaker: PoliticaBreaker;
}

export const POLITICA_PADRAO: Politica = {
  maxTentativas: 6,
  esperaBaseMs: 200,
  multiplicador: 2,
  tetoMs: 5000,
  jitterFracao: 0.4,
  seed: 677,
  breaker: { limiarFalhas: 3, cooldownMs: 4000 },
};

export interface ResultadoEntrada {
  resultado: "sucesso" | "falha";
  /** Código HTTP (número) ou código de erro (texto, ex.: ECONNRESET). */
  codigo?: number | string;
  mensagem?: string;
  /** Duração simulada da tentativa (ms). Padrão: 120. */
  duracaoMs?: number;
}

export interface Cenario {
  nome?: string;
  politica?: Partial<Politica> & { breaker?: Partial<PoliticaBreaker> };
  resultados: ResultadoEntrada[];
}

export interface Tentativa {
  numero: number;
  inicioMs: number;
  duracaoMs: number;
  resultado: "sucesso" | "falha";
  codigo: number | string | null;
  classe: ClasseErro | null;
  motivo: string;
  mensagem: string;
  breakerAntes: EstadoBreaker;
  breakerDepois: EstadoBreaker;
  /** Espera até a próxima tentativa; null quando não há próxima. */
  esperaAposMs: number | null;
  /** true quando a espera foi dominada pelo cooldown do breaker. */
  esperaPorCooldown: boolean;
}

export interface Simulacao {
  nome: string;
  politica: Politica;
  tentativas: Tentativa[];
  esperasMs: number[];
  desfecho: Desfecho;
  totalTentativas: number;
  tempoTotalMs: number;
  breakerFinal: EstadoBreaker;
  aberturasBreaker: number;
  resumo: string;
}

// ------------------------------------------------------------------
// Segredos nunca aparecem em saída.

export function mascararSegredos(texto: string): string {
  return texto
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 ***")
    .replace(
      /\b(token|senha|password|passwd|secret|api[_-]?key|authorization|cookie)\b(\s*[:=]\s*)[^\s)\],;]+/gi,
      "$1$2***",
    )
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "sk-***");
}

// ------------------------------------------------------------------
// Jitter determinístico: LCG (Numerical Recipes), semente fixa.
// Mesma semente ⇒ mesma sequência, em qualquer máquina.

export function criarRng(seed: number): () => number {
  let estado = seed >>> 0;
  if (estado === 0) estado = 0x9e3779b9;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 4294967296; // [0, 1)
  };
}

/**
 * Espera antes do retry de número `retry` (1 = espera após a 1ª
 * tentativa): base × multiplicador^(retry-1), com jitter igual
 * (equal jitter) de ±jitterFracao/2 em torno do valor, e teto
 * aplicado por último. `aleatorio` vem do LCG semeado.
 */
export function calcularEspera(
  politica: Politica,
  retry: number,
  aleatorio: number,
): number {
  const bruto = politica.esperaBaseMs * politica.multiplicador ** (retry - 1);
  const fator = 1 - politica.jitterFracao / 2 + politica.jitterFracao * aleatorio;
  return Math.round(Math.min(politica.tetoMs, bruto * fator));
}

/** As primeiras `quantas` esperas da política, na ordem. */
export function calcularEsperas(politica: Politica, quantas: number): number[] {
  const rng = criarRng(politica.seed);
  const esperas: number[] = [];
  for (let retry = 1; retry <= quantas; retry++) {
    esperas.push(calcularEspera(politica, retry, rng()));
  }
  return esperas;
}

// ------------------------------------------------------------------
// Classificação de erro: vale tentar de novo?

const CODIGOS_TEMPORARIOS = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "EPIPE",
  "TIMEOUT",
  "RATE_LIMIT",
  "TOO_MANY_REQUESTS",
]);

const CODIGOS_PERMANENTES = new Set([
  "VALIDACAO",
  "VALIDATION",
  "NAO_AUTORIZADO",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "ENOTFOUND",
  "CERTIFICADO_INVALIDO",
]);

export function classificarErro(
  codigo: number | string | undefined,
  mensagem = "",
): { classe: ClasseErro; motivo: string } {
  if (typeof codigo === "number") {
    if (codigo === 408) return { classe: "temporario", motivo: "408 tempo esgotado no servidor" };
    if (codigo === 429) return { classe: "temporario", motivo: "429 limite de requisições (rate limit)" };
    if (codigo >= 500 && codigo <= 599) {
      return { classe: "temporario", motivo: `${codigo} erro do servidor, pode passar` };
    }
    if (codigo >= 400 && codigo <= 499) {
      return { classe: "permanente", motivo: `${codigo} erro do cliente, repetir não conserta` };
    }
    return { classe: "permanente", motivo: `${codigo} fora das faixas de erro conhecidas` };
  }
  const chave = (codigo ?? "").toUpperCase().replace(/[\s-]+/g, "_");
  if (CODIGOS_TEMPORARIOS.has(chave)) {
    return { classe: "temporario", motivo: `${chave} falha transitória de rede/tempo` };
  }
  if (CODIGOS_PERMANENTES.has(chave)) {
    return { classe: "permanente", motivo: `${chave} repetir do mesmo jeito não resolve` };
  }
  const texto = mensagem.toLowerCase();
  if (/timeout|timed out|tempo esgotado|rate limit|temporariamente|indispon/.test(texto)) {
    return { classe: "temporario", motivo: "mensagem indica falha transitória" };
  }
  if (/valida|inv[aá]lid|obrigat[oó]rio|n[aã]o encontrado|sem permiss/.test(texto)) {
    return { classe: "permanente", motivo: "mensagem indica erro de validação/permissão" };
  }
  // Sem código nem pista: tratar como temporário é o padrão dos
  // clientes HTTP (falha de rede sem resposta), mas com teto de
  // tentativas o custo do engano é limitado.
  return { classe: "temporario", motivo: "sem código: assumido transitório (rede sem resposta)" };
}

// ------------------------------------------------------------------
// Circuit breaker: fechado → (limiar de falhas) aberto →
// (cooldown) meio-aberto/sonda → sucesso fecha, falha reabre.
// Falha permanente não conta: erro do cliente não é doença do
// serviço, e abrir o circuito por causa dele puniria os outros.

export class CircuitBreaker {
  estado: EstadoBreaker = "fechado";
  falhasConsecutivas = 0;
  aberturas = 0;
  private abertoEmMs = 0;
  private politica: PoliticaBreaker;

  constructor(politica: PoliticaBreaker) {
    this.politica = politica;
  }

  /** Estado no instante `agoraMs`, já promovendo aberto→meio-aberto. */
  estadoEm(agoraMs: number): EstadoBreaker {
    if (
      this.estado === "aberto" &&
      agoraMs - this.abertoEmMs >= this.politica.cooldownMs
    ) {
      this.estado = "meio-aberto";
    }
    return this.estado;
  }

  /** ms que faltam para a sonda ser permitida (0 se já pode). */
  esperaRestanteMs(agoraMs: number): number {
    if (this.estadoEm(agoraMs) !== "aberto") return 0;
    return this.politica.cooldownMs - (agoraMs - this.abertoEmMs);
  }

  registrarSucesso(): EstadoBreaker {
    this.falhasConsecutivas = 0;
    this.estado = "fechado";
    return this.estado;
  }

  registrarFalhaTemporaria(agoraMs: number): EstadoBreaker {
    this.falhasConsecutivas += 1;
    if (
      this.estado === "meio-aberto" ||
      this.falhasConsecutivas >= this.politica.limiarFalhas
    ) {
      this.estado = "aberto";
      this.abertoEmMs = agoraMs;
      this.aberturas += 1;
    }
    return this.estado;
  }
}

// ------------------------------------------------------------------
// Validação de entrada (CLI e API compartilham).

function numeroValido(
  valor: unknown,
  campo: string,
  min: number,
  max: number,
  inteiro = false,
): number {
  if (typeof valor !== "number" || !Number.isFinite(valor)) {
    throw new ErroRetry(`${campo} precisa ser um número`);
  }
  if (inteiro && !Number.isInteger(valor)) {
    throw new ErroRetry(`${campo} precisa ser um número inteiro`);
  }
  if (valor < min || valor > max) {
    throw new ErroRetry(`${campo} fora da faixa permitida (${min} a ${max}): ${valor}`);
  }
  return valor;
}

export function validarPolitica(
  entrada: Cenario["politica"] | undefined,
): Politica {
  const p: Politica = {
    ...POLITICA_PADRAO,
    ...(entrada ?? {}),
    breaker: { ...POLITICA_PADRAO.breaker, ...(entrada?.breaker ?? {}) },
  };
  numeroValido(p.maxTentativas, "maxTentativas", 1, 50, true);
  numeroValido(p.esperaBaseMs, "esperaBaseMs", 0, 600000);
  numeroValido(p.multiplicador, "multiplicador", 1, 10);
  numeroValido(p.tetoMs, "tetoMs", 0, 3600000);
  numeroValido(p.jitterFracao, "jitterFracao", 0, 1);
  numeroValido(p.seed, "seed", 0, 4294967295, true);
  numeroValido(p.breaker.limiarFalhas, "breaker.limiarFalhas", 1, 50, true);
  numeroValido(p.breaker.cooldownMs, "breaker.cooldownMs", 0, 3600000);
  return p;
}

export function validarCenario(dados: unknown): Cenario {
  if (typeof dados !== "object" || dados === null) {
    throw new ErroRetry("cenário precisa ser um objeto JSON");
  }
  const obj = dados as Record<string, unknown>;
  // Aceita tanto o cenário direto quanto {"cenario": {...}}.
  const bruto =
    typeof obj.cenario === "object" && obj.cenario !== null
      ? (obj.cenario as Record<string, unknown>)
      : obj;
  if (!Array.isArray(bruto.resultados) || bruto.resultados.length === 0) {
    throw new ErroRetry("cenário precisa de resultados: lista não vazia");
  }
  if (bruto.resultados.length > 200) {
    throw new ErroRetry("resultados demais (máximo 200)");
  }
  const resultados: ResultadoEntrada[] = bruto.resultados.map((item, i) => {
    if (typeof item === "string") {
      if (item === "sucesso") return { resultado: "sucesso" };
      const numero = Number(item);
      return {
        resultado: "falha",
        codigo: Number.isFinite(numero) && item.trim() !== "" ? numero : item,
      };
    }
    if (typeof item !== "object" || item === null) {
      throw new ErroRetry(`resultados[${i}] precisa ser objeto ou texto`);
    }
    const r = item as Record<string, unknown>;
    if (r.resultado !== "sucesso" && r.resultado !== "falha") {
      throw new ErroRetry(`resultados[${i}].resultado precisa ser "sucesso" ou "falha"`);
    }
    if (
      r.codigo !== undefined &&
      typeof r.codigo !== "number" &&
      typeof r.codigo !== "string"
    ) {
      throw new ErroRetry(`resultados[${i}].codigo precisa ser número ou texto`);
    }
    if (r.mensagem !== undefined && typeof r.mensagem !== "string") {
      throw new ErroRetry(`resultados[${i}].mensagem precisa ser texto`);
    }
    if (r.duracaoMs !== undefined) {
      numeroValido(r.duracaoMs, `resultados[${i}].duracaoMs`, 0, 600000);
    }
    return {
      resultado: r.resultado,
      codigo: r.codigo as number | string | undefined,
      mensagem: r.mensagem as string | undefined,
      duracaoMs: r.duracaoMs as number | undefined,
    };
  });
  const nome =
    typeof bruto.nome === "string" && bruto.nome.trim() !== ""
      ? mascararSegredos(bruto.nome.trim()).slice(0, 120)
      : "cenário sem nome";
  return {
    nome,
    politica: validarPolitica(
      bruto.politica as Cenario["politica"] | undefined,
    ),
    resultados,
  };
}

// ------------------------------------------------------------------
// Simulação: relógio simulado em ms, sem dormir de verdade.

export function simular(cenarioBruto: unknown): Simulacao {
  const cenario = validarCenario(cenarioBruto);
  const politica = cenario.politica as Politica;
  const rng = criarRng(politica.seed);
  const breaker = new CircuitBreaker(politica.breaker);
  const tentativas: Tentativa[] = [];
  let relogioMs = 0;
  let desfecho: Desfecho = "inconclusivo";

  for (let i = 0; i < cenario.resultados.length; i++) {
    if (tentativas.length >= politica.maxTentativas) {
      desfecho = "esgotado";
      break;
    }
    const entrada = cenario.resultados[i];
    const breakerAntes = breaker.estadoEm(relogioMs);
    const duracaoMs = entrada.duracaoMs ?? 120;
    const inicioMs = relogioMs;
    relogioMs += duracaoMs;

    let classe: ClasseErro | null = null;
    let motivo = "resposta de sucesso";
    let breakerDepois: EstadoBreaker;
    if (entrada.resultado === "sucesso") {
      breakerDepois = breaker.registrarSucesso();
    } else {
      const classificacao = classificarErro(entrada.codigo, entrada.mensagem ?? "");
      classe = classificacao.classe;
      motivo = classificacao.motivo;
      breakerDepois =
        classe === "temporario"
          ? breaker.registrarFalhaTemporaria(relogioMs)
          : breaker.estadoEm(relogioMs);
    }

    const tentativa: Tentativa = {
      numero: tentativas.length + 1,
      inicioMs,
      duracaoMs,
      resultado: entrada.resultado,
      codigo: entrada.codigo ?? null,
      classe,
      motivo,
      mensagem: mascararSegredos(entrada.mensagem ?? ""),
      breakerAntes,
      breakerDepois,
      esperaAposMs: null,
      esperaPorCooldown: false,
    };
    tentativas.push(tentativa);

    if (entrada.resultado === "sucesso") {
      desfecho = "sucesso";
      break;
    }
    if (classe === "permanente") {
      desfecho = "permanente";
      break;
    }
    if (tentativas.length >= politica.maxTentativas) {
      desfecho = "esgotado";
      break;
    }
    if (i === cenario.resultados.length - 1) {
      desfecho = "inconclusivo";
      break;
    }
    // Espera até a próxima: backoff com jitter; se o breaker abriu,
    // quem manda é o maior entre backoff e cooldown restante.
    const backoff = calcularEspera(politica, tentativas.length, rng());
    const cooldown = breaker.esperaRestanteMs(relogioMs);
    tentativa.esperaAposMs = Math.max(backoff, cooldown);
    tentativa.esperaPorCooldown = cooldown > backoff;
    relogioMs += tentativa.esperaAposMs;
  }

  const esperasMs = tentativas
    .map((t) => t.esperaAposMs)
    .filter((e): e is number => e !== null);
  const tempoTotalMs = relogioMs;
  const resumo = montarResumo(desfecho, tentativas.length, tempoTotalMs, breaker.aberturas);
  return {
    nome: cenario.nome ?? "cenário sem nome",
    politica,
    tentativas,
    esperasMs,
    desfecho,
    totalTentativas: tentativas.length,
    tempoTotalMs,
    breakerFinal: breaker.estadoEm(relogioMs),
    aberturasBreaker: breaker.aberturas,
    resumo,
  };
}

function montarResumo(
  desfecho: Desfecho,
  total: number,
  tempoTotalMs: number,
  aberturas: number,
): string {
  const tempo = formatarMs(tempoTotalMs);
  const breaker =
    aberturas === 0
      ? "breaker nunca abriu"
      : `breaker abriu ${aberturas} ${aberturas === 1 ? "vez" : "vezes"}`;
  switch (desfecho) {
    case "sucesso":
      return `sucesso na tentativa ${total} após ${tempo} (${breaker})`;
    case "permanente":
      return `parou na tentativa ${total}: erro permanente, sem novas tentativas (${tempo})`;
    case "esgotado":
      return `esgotou as ${total} tentativas em ${tempo} (${breaker})`;
    case "inconclusivo":
      return `cenário acabou na tentativa ${total} sem sucesso nem esgotamento (${tempo})`;
  }
}

export function formatarMs(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const segundos = ms / 1000;
  return `${segundos.toFixed(segundos < 10 ? 2 : 1).replace(".", ",")} s`;
}

const ROTULO_DESFECHO: Record<Desfecho, string> = {
  sucesso: "SUCESSO",
  esgotado: "ESGOTADO",
  permanente: "PERMANENTE — não repete",
  inconclusivo: "INCONCLUSIVO — cenário curto demais",
};

export function relatorioSimulacao(sim: Simulacao): string {
  const p = sim.politica;
  const linhas: string[] = [
    `Cenário: ${sim.nome}`,
    `Política: até ${p.maxTentativas} tentativas · base ${p.esperaBaseMs} ms ×${p.multiplicador}` +
      ` · teto ${p.tetoMs} ms · jitter ${Math.round(p.jitterFracao * 100)}% (seed ${p.seed})` +
      ` · breaker abre com ${p.breaker.limiarFalhas} falhas, cooldown ${p.breaker.cooldownMs} ms`,
  ];
  for (const t of sim.tentativas) {
    const codigo = t.codigo === null ? "" : ` [${t.codigo}]`;
    const classe = t.classe === null ? "" : ` ${t.classe}`;
    const sonda = t.breakerAntes === "meio-aberto" ? " (sonda do breaker)" : "";
    linhas.push(
      `  #${t.numero} t=${formatarMs(t.inicioMs)}${sonda} ${t.resultado}${codigo}${classe}` +
        ` — ${t.motivo}` +
        (t.mensagem ? ` · "${t.mensagem}"` : "") +
        ` · breaker ${t.breakerAntes} → ${t.breakerDepois}`,
    );
    if (t.esperaAposMs !== null) {
      linhas.push(
        `      espera ${formatarMs(t.esperaAposMs)}` +
          (t.esperaPorCooldown ? " (cooldown do breaker manda)" : " (backoff com jitter)"),
      );
    }
  }
  linhas.push(`Desfecho: ${ROTULO_DESFECHO[sim.desfecho]} — ${sim.resumo}`);
  return linhas.join("\n");
}
