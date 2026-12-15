// pagina.ts — UI-objeto do ARA 677: um bumerangue de madeira
// pintado voltando em arco sobre terra vermelha, no fim de tarde.
// Cada tentativa é um marco numerado ao longo do arco tracejado do
// voo; a política mora numa tábua de pintura rupestre estilizada.
// Sem CDN, sem fonte externa, sem gradiente roxo: faixas chapadas
// de céu, sol baixo, poeira ocre. O formulário chama
// POST /api/simular e redesenha os marcos no arco.

import type { Demo } from "./demo.ts";
import { formatarMs } from "./retry.ts";
import type { Simulacao, Tentativa } from "./retry.ts";

// Arco do voo: curva quadrática de (90,470) a (880,470), controle
// (485,60). Os marcos das tentativas são pontos dessa curva.
const ARCO = { x0: 90, y0: 470, cx: 485, cy: 60, x1: 880, y1: 470 };

function pontoArco(t: number): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * ARCO.x0 + 2 * u * t * ARCO.cx + t * t * ARCO.x1,
    y: u * u * ARCO.y0 + 2 * u * t * ARCO.cy + t * t * ARCO.y1,
  };
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function marcosSvg(sim: Simulacao): string {
  const total = Math.max(sim.tentativas.length, 1);
  return sim.tentativas
    .map((t: Tentativa, i: number) => {
      const pos = pontoArco(total === 1 ? 0.5 : 0.06 + (0.88 * i) / (total - 1 || 1));
      const cor =
        t.resultado === "sucesso"
          ? "#3f7a3a"
          : t.classe === "permanente"
            ? "#4a3220"
            : "#b3391f";
      const rotulo =
        t.resultado === "sucesso"
          ? "✓"
          : t.codigo === null
            ? "!"
            : String(t.codigo);
      return (
        `<g class="marco"><circle cx="${pos.x.toFixed(1)}" cy="${pos.y.toFixed(1)}" r="17" fill="${cor}" stroke="#fff3da" stroke-width="3"/>` +
        `<text x="${pos.x.toFixed(1)}" y="${(pos.y + 5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="bold" fill="#fff3da">${t.numero}</text>` +
        `<text x="${pos.x.toFixed(1)}" y="${(pos.y + 36).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="bold" fill="#5d3a1a">${escaparHtml(rotulo)}</text></g>`
      );
    })
    .join("");
}

function linhaDoTempo(sim: Simulacao): string {
  return sim.tentativas
    .map((t) => {
      const espera =
        t.esperaAposMs === null
          ? ""
          : ` → espera ${formatarMs(t.esperaAposMs)}${t.esperaPorCooldown ? " (cooldown)" : ""}`;
      const sonda = t.breakerAntes === "meio-aberto" ? " · sonda" : "";
      return `<li><strong>#${t.numero}</strong> t=${formatarMs(t.inicioMs)}${sonda} — ${escaparHtml(t.resultado)}${t.codigo === null ? "" : ` [${escaparHtml(String(t.codigo))}]`}${t.classe ? ` ${t.classe}` : ""} · breaker ${t.breakerAntes} → ${t.breakerDepois}${espera}</li>`;
    })
    .join("");
}

export function paginaHtml(demo: Demo): string {
  const sim = demo.simulacoes[0];
  const p = sim.politica;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ARA 677 · Retry Inteligente</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Georgia, "Times New Roman", serif; background: #f3e2c2; color: #4a3220; }
  header { padding: 22px 28px 4px; }
  h1 { margin: 0; font-size: 30px; letter-spacing: .02em; color: #6e2f16; }
  .slogan { margin: 4px 0 0; font-style: italic; color: #8a5a2b; font-size: 16px; }
  main { display: grid; grid-template-columns: minmax(0, 1fr) 350px; gap: 18px; padding: 16px 28px 30px; align-items: start; }
  @media (max-width: 900px) { main { grid-template-columns: 1fr; } }
  .ceu { border: 3px solid #6e2f16; border-radius: 6px 22px 8px 18px; overflow: hidden; box-shadow: 0 6px 0 rgba(110,47,22,.35); }
  .ceu svg { display: block; width: 100%; height: auto; }
  .tabua { background: #7c4a26; color: #ffe9c4; border: 3px solid #5d3418;
    border-radius: 46% 54% 12px 14px / 26px 30px 12px 14px; padding: 26px 22px 20px;
    box-shadow: inset 0 0 0 6px rgba(255,233,196,.14), 0 6px 0 rgba(93,52,24,.4); position: relative; }
  .tabua::before { content: "· · · ◉ · · ·"; display: block; text-align: center; letter-spacing: .5em; color: #e8b06a; margin-bottom: 8px; font-size: 13px; }
  .tabua h2 { margin: 0 0 12px; font-size: 19px; text-align: center; color: #ffd98f; }
  .grade { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; }
  label { font-size: 13px; display: block; }
  label span { display: block; margin-bottom: 3px; color: #f6cf92; }
  input, textarea { width: 100%; font: inherit; font-size: 15px; padding: 6px 8px; color: #4a3220;
    background: #fff3da; border: 2px solid #5d3418; border-radius: 3px 10px 4px 9px; }
  textarea { min-height: 92px; resize: vertical; font-family: ui-monospace, Menlo, monospace; font-size: 14px; }
  .inteira { grid-column: 1 / -1; }
  button { margin-top: 14px; width: 100%; font: inherit; font-size: 17px; font-weight: bold; cursor: pointer;
    background: #b3391f; color: #fff3da; border: 3px solid #6e2f16; border-radius: 22px 6px 22px 6px; padding: 10px; }
  button:hover { background: #c94524; }
  .resultado { margin-top: 16px; background: #fff7e8; border: 3px solid #6e2f16; border-radius: 8px 20px 10px 16px; padding: 14px 20px; }
  .resultado h2 { margin: 0 0 6px; font-size: 19px; color: #6e2f16; }
  .resultado ol { margin: 6px 0 0; padding-left: 20px; line-height: 1.55; font-size: 15px; }
  .desfecho { font-weight: bold; color: #b3391f; }
  footer { padding: 0 28px 24px; font-size: 13px; color: #8a5a2b; }
  @keyframes girar { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  .bumerangue-gira { animation: girar 1.6s linear infinite; transform-origin: center; transform-box: fill-box; }
</style>
</head>
<body>
<header>
  <h1>ARA 677 · Retry Inteligente</h1>
  <p class="slogan">Falhas temporárias vencidas com tentativas espertas — o bumerangue sempre volta.</p>
</header>
<main>
  <section>
    <div class="ceu" aria-label="Bumerangue voltando em arco sobre terra vermelha, com marcos numerados das tentativas">
      <svg viewBox="0 0 970 560" role="img">
        <rect x="0" y="0" width="970" height="120" fill="#f7c873"/>
        <rect x="0" y="120" width="970" height="110" fill="#f2a65a"/>
        <rect x="0" y="230" width="970" height="110" fill="#e07b39"/>
        <rect x="0" y="340" width="970" height="130" fill="#c85a2e"/>
        <circle cx="800" cy="330" r="62" fill="#ffe3a3"/>
        <circle cx="800" cy="330" r="62" fill="none" stroke="#f7c873" stroke-width="10"/>
        <path d="M0 470 Q 240 430 485 462 T 970 455 L970 560 L0 560 Z" fill="#a63d1f"/>
        <path d="M0 505 Q 300 478 600 500 T 970 498 L970 560 L0 560 Z" fill="#8c2f16"/>
        <g fill="#6e2f16" opacity=".55">
          <circle cx="120" cy="520" r="5"/><circle cx="330" cy="536" r="4"/><circle cx="560" cy="522" r="5"/>
          <circle cx="760" cy="538" r="4"/><circle cx="905" cy="518" r="5"/><circle cx="205" cy="544" r="3"/>
        </g>
        <g stroke="#5d3418" stroke-width="4" fill="none" stroke-linecap="round">
          <path d="M60 478 v-34 M60 458 l-16 -14 M60 452 l15 -16"/>
          <path d="M918 472 v-28 M918 456 l-13 -12 M918 450 l12 -13"/>
        </g>
        <path id="arco-voo" d="M ${ARCO.x0} ${ARCO.y0} Q ${ARCO.cx} ${ARCO.cy} ${ARCO.x1} ${ARCO.y1}"
          fill="none" stroke="#fff3da" stroke-width="3.5" stroke-dasharray="10 9" stroke-linecap="round"/>
        <g id="marcos">${marcosSvg(sim)}</g>
        <g>
          <animateMotion dur="7s" repeatCount="indefinite" path="M ${ARCO.x0} ${ARCO.y0} Q ${ARCO.cx} ${ARCO.cy} ${ARCO.x1} ${ARCO.y1}"/>
          <g class="bumerangue-gira">
            <path d="M -40 26 Q -52 -28 4 -46 Q -8 -14 8 6 Q 26 26 40 34 Q 8 30 -16 34 Q -32 36 -40 26 Z" fill="#8a5a2b" stroke="#5d3418" stroke-width="3"/>
            <path d="M -32 16 Q -38 -16 -6 -34" fill="none" stroke="#e8b06a" stroke-width="4" stroke-linecap="round"/>
            <circle cx="-30" cy="10" r="3.5" fill="#fff3da"/><circle cx="-28" cy="-14" r="3.5" fill="#b3391f"/>
            <circle cx="22" cy="24" r="3.5" fill="#fff3da"/>
          </g>
        </g>
        <text x="90" y="512" text-anchor="middle" font-size="14" font-weight="bold" fill="#ffe9c4">lançamento</text>
        <text x="880" y="512" text-anchor="middle" font-size="14" font-weight="bold" fill="#ffe9c4">volta</text>
      </svg>
    </div>
    <div class="resultado" aria-live="polite">
      <h2 id="titulo-resultado">${escaparHtml(sim.nome)}</h2>
      <p class="desfecho" id="desfecho">${escaparHtml(sim.resumo)}</p>
      <ol id="linha-do-tempo">${linhaDoTempo(sim)}</ol>
    </div>
  </section>
  <form class="tabua" id="formulario">
    <h2>Política pintada na tábua</h2>
    <div class="grade">
      <label><span>Máx. tentativas</span><input name="maxTentativas" type="number" min="1" max="50" value="${p.maxTentativas}"></label>
      <label><span>Espera base (ms)</span><input name="esperaBaseMs" type="number" min="0" value="${p.esperaBaseMs}"></label>
      <label><span>Multiplicador</span><input name="multiplicador" type="number" min="1" step="0.1" value="${p.multiplicador}"></label>
      <label><span>Teto (ms)</span><input name="tetoMs" type="number" min="0" value="${p.tetoMs}"></label>
      <label><span>Jitter (%)</span><input name="jitter" type="number" min="0" max="100" value="${Math.round(p.jitterFracao * 100)}"></label>
      <label><span>Semente do jitter</span><input name="seed" type="number" min="0" value="${p.seed}"></label>
      <label><span>Breaker: falhas p/ abrir</span><input name="limiarFalhas" type="number" min="1" value="${p.breaker.limiarFalhas}"></label>
      <label><span>Breaker: cooldown (ms)</span><input name="cooldownMs" type="number" min="0" value="${p.breaker.cooldownMs}"></label>
      <label class="inteira"><span>Resultados, um por linha (503, 429, ECONNRESET, 422, sucesso…)</span>
        <textarea name="resultados">503
503
429
sucesso</textarea></label>
    </div>
    <button type="submit">Lançar o bumerangue</button>
  </form>
</main>
<footer>Simulação 100% local em 127.0.0.1 — nenhuma chamada de rede de verdade é feita; desenhe a política aqui antes de colocá-la no código. Demo de ${demo.dataReferencia}.</footer>
<script>
  const ARCO = { x0: ${ARCO.x0}, y0: ${ARCO.y0}, cx: ${ARCO.cx}, cy: ${ARCO.cy}, x1: ${ARCO.x1}, y1: ${ARCO.y1} };
  function pontoArco(t) {
    const u = 1 - t;
    return { x: u*u*ARCO.x0 + 2*u*t*ARCO.cx + t*t*ARCO.x1,
             y: u*u*ARCO.y0 + 2*u*t*ARCO.cy + t*t*ARCO.y1 };
  }
  function formatarMs(ms) {
    if (ms < 1000) return ms + " ms";
    return (ms / 1000).toFixed(2).replace(".", ",") + " s";
  }
  document.getElementById("formulario").addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const dados = new FormData(evento.target);
    const resultados = String(dados.get("resultados")).split("\\n")
      .map((linha) => linha.trim()).filter(Boolean)
      .map((linha) => linha === "sucesso"
        ? { resultado: "sucesso", codigo: 200 }
        : { resultado: "falha", codigo: /^\\d+$/.test(linha) ? Number(linha) : linha });
    const cenario = {
      nome: "cenário da tábua",
      politica: {
        maxTentativas: Number(dados.get("maxTentativas")),
        esperaBaseMs: Number(dados.get("esperaBaseMs")),
        multiplicador: Number(dados.get("multiplicador")),
        tetoMs: Number(dados.get("tetoMs")),
        jitterFracao: Number(dados.get("jitter")) / 100,
        seed: Number(dados.get("seed")),
        breaker: {
          limiarFalhas: Number(dados.get("limiarFalhas")),
          cooldownMs: Number(dados.get("cooldownMs")),
        },
      },
      resultados,
    };
    const resposta = await fetch("/api/simular", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(cenario),
    });
    const sim = await resposta.json();
    const titulo = document.getElementById("titulo-resultado");
    const desfecho = document.getElementById("desfecho");
    const lista = document.getElementById("linha-do-tempo");
    const marcos = document.getElementById("marcos");
    if (!resposta.ok) {
      titulo.textContent = "A tábua recusou o lançamento";
      desfecho.textContent = sim.erro || "erro desconhecido";
      lista.innerHTML = "";
      marcos.innerHTML = "";
      return;
    }
    titulo.textContent = sim.nome;
    desfecho.textContent = sim.resumo;
    lista.innerHTML = sim.tentativas.map((t) =>
      "<li><strong>#" + t.numero + "</strong> t=" + formatarMs(t.inicioMs) +
      (t.breakerAntes === "meio-aberto" ? " · sonda" : "") + " — " + t.resultado +
      (t.codigo === null ? "" : " [" + t.codigo + "]") +
      (t.classe ? " " + t.classe : "") +
      " · breaker " + t.breakerAntes + " → " + t.breakerDepois +
      (t.esperaAposMs === null ? "" : " → espera " + formatarMs(t.esperaAposMs) +
        (t.esperaPorCooldown ? " (cooldown)" : "")) + "</li>").join("");
    const total = sim.tentativas.length;
    marcos.innerHTML = sim.tentativas.map((t, i) => {
      const pos = pontoArco(total === 1 ? 0.5 : 0.06 + 0.88 * i / (total - 1 || 1));
      const cor = t.resultado === "sucesso" ? "#3f7a3a"
        : t.classe === "permanente" ? "#4a3220" : "#b3391f";
      const rotulo = t.resultado === "sucesso" ? "✓" : (t.codigo === null ? "!" : String(t.codigo));
      return '<g><circle cx="' + pos.x.toFixed(1) + '" cy="' + pos.y.toFixed(1) +
        '" r="17" fill="' + cor + '" stroke="#fff3da" stroke-width="3"/>' +
        '<text x="' + pos.x.toFixed(1) + '" y="' + (pos.y + 5).toFixed(1) +
        '" text-anchor="middle" font-size="13" font-weight="bold" fill="#fff3da">' + t.numero + "</text>" +
        '<text x="' + pos.x.toFixed(1) + '" y="' + (pos.y + 36).toFixed(1) +
        '" text-anchor="middle" font-size="12" font-weight="bold" fill="#5d3a1a">' + rotulo + "</text></g>";
    }).join("");
  });
</script>
</body>
</html>
`;
}
