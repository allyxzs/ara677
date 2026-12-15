// grafico.ts — SVG determinístico (byte a byte) da curva de esperas
// da política padrão do ARA 677: backoff exponencial com jitter de
// semente fixa, até encostar no teto. Gerado pelo próprio código
// (comando `grafico`); make check confere com diff.

import { calcularEsperas, POLITICA_PADRAO } from "./retry.ts";

const LARGURA = 760;
const ALTURA = 420;
const MARGEM = { esquerda: 72, direita: 28, topo: 56, base: 54 };
const RETRIES = 10;

function n(valor: number): string {
  return valor.toFixed(1);
}

export function gerarGrafico(): string {
  const politica = POLITICA_PADRAO;
  const esperas = calcularEsperas(politica, RETRIES);
  const larguraUtil = LARGURA - MARGEM.esquerda - MARGEM.direita;
  const alturaUtil = ALTURA - MARGEM.topo - MARGEM.base;
  const maxY = politica.tetoMs * 1.12;
  const x = (i: number) =>
    MARGEM.esquerda + (larguraUtil * i) / (RETRIES - 1);
  const y = (ms: number) =>
    MARGEM.topo + alturaUtil - (alturaUtil * ms) / maxY;

  const pontos = esperas.map((ms, i) => `${n(x(i))},${n(y(ms))}`).join(" ");
  const yTeto = y(politica.tetoMs);

  const grade: string[] = [];
  for (const ms of [0, 1000, 2000, 3000, 4000, 5000]) {
    grade.push(
      `<line x1="${MARGEM.esquerda}" y1="${n(y(ms))}" x2="${LARGURA - MARGEM.direita}" y2="${n(y(ms))}" stroke="#e3d3b8" stroke-width="1"/>`,
      `<text x="${MARGEM.esquerda - 10}" y="${n(y(ms) + 4)}" text-anchor="end" font-size="12" fill="#7a5a3a">${ms / 1000}s</text>`,
    );
  }
  const marcas = esperas
    .map(
      (ms, i) =>
        `<circle cx="${n(x(i))}" cy="${n(y(ms))}" r="5" fill="#b3391f" stroke="#fff7e8" stroke-width="2"/>` +
        `<text x="${n(x(i))}" y="${n(y(ms) - 12)}" text-anchor="middle" font-size="11" fill="#5d3a1a">${ms}</text>` +
        `<text x="${n(x(i))}" y="${ALTURA - MARGEM.base + 22}" text-anchor="middle" font-size="12" fill="#7a5a3a">${i + 1}</text>`,
    )
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${ALTURA}" viewBox="0 0 ${LARGURA} ${ALTURA}" role="img" aria-label="Curva de esperas do retry: backoff exponencial com jitter até o teto">
  <rect width="${LARGURA}" height="${ALTURA}" fill="#fdf6e9"/>
  <text x="${MARGEM.esquerda}" y="30" font-family="Georgia, serif" font-size="20" font-weight="bold" fill="#5d3a1a">ARA 677 · espera antes de cada nova tentativa</text>
  <text x="${MARGEM.esquerda}" y="48" font-family="Georgia, serif" font-size="13" fill="#7a5a3a">base ${politica.esperaBaseMs} ms ×${politica.multiplicador} · jitter ${Math.round(politica.jitterFracao * 100)}% (seed ${politica.seed}) · teto ${politica.tetoMs} ms</text>
  ${grade.join("\n  ")}
  <line x1="${MARGEM.esquerda}" y1="${n(yTeto)}" x2="${LARGURA - MARGEM.direita}" y2="${n(yTeto)}" stroke="#b3391f" stroke-width="1.6" stroke-dasharray="7 5"/>
  <text x="${LARGURA - MARGEM.direita}" y="${n(yTeto - 8)}" text-anchor="end" font-size="12" font-weight="bold" fill="#b3391f">teto ${politica.tetoMs} ms</text>
  <polyline points="${pontos}" fill="none" stroke="#8a5a2b" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
  ${marcas}
  <text x="${MARGEM.esquerda + larguraUtil / 2}" y="${ALTURA - 12}" text-anchor="middle" font-size="13" fill="#7a5a3a">número do retry (espera em ms sobre cada ponto)</text>
</svg>
`;
}
