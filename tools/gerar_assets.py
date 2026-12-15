#!/usr/bin/env python3
"""Gera assets/logo.svg, assets/print.png e assets/demo.gif do ARA 677.

Desenho com PIL da mesma cena da UI: céu de fim de tarde em faixas
chapadas, sol baixo, terra vermelha, arco tracejado do voo e o
bumerangue de madeira pintado com marcos numerados das tentativas.
Determinístico: nenhuma aleatoriedade.
"""
import math
import os

from PIL import Image, ImageDraw, ImageFont

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(RAIZ, "assets")

CEU = [(247, 200, 115), (242, 166, 90), (224, 123, 57), (200, 90, 46)]
SOL = (255, 227, 163)
TERRA = (166, 61, 31)
TERRA_ESCURA = (140, 47, 22)
CREME = (255, 243, 218)
MADEIRA = (138, 90, 43)
CONTORNO = (93, 52, 24)
VERMELHO = (179, 57, 31)
VERDE = (63, 122, 58)
MARROM = (74, 50, 32)

FONTE_TITULO = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
FONTE_TEXTO = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONTE_TEXTO_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def fonte(caminho, tamanho):
    return ImageFont.truetype(caminho, tamanho)


def ponto_arco(t, largura, altura):
    x0, y0 = largura * 0.10, altura * 0.80
    cx, cy = largura * 0.50, altura * 0.08
    x1, y1 = largura * 0.90, altura * 0.80
    u = 1 - t
    return (u * u * x0 + 2 * u * t * cx + t * t * x1,
            u * u * y0 + 2 * u * t * cy + t * t * y1)


def desenhar_bumerangue(img, centro, angulo, escala=1.0):
    lado = int(130 * escala)
    camada = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    meio = lado / 2
    # bumerangue em V: duas asas grossas saindo do cotovelo
    asas = [(meio + x * escala, meio + y * escala)
            for x, y in [(-54, -30), (0, 18), (56, -22)]]
    d.line(asas, fill=CONTORNO + (255,), width=int(30 * escala), joint="curve")
    d.line(asas, fill=MADEIRA + (255,), width=int(21 * escala), joint="curve")
    for ponta in (asas[0], asas[2]):
        r = 13 * escala
        d.ellipse([ponta[0] - r, ponta[1] - r, ponta[0] + r, ponta[1] + r],
                  fill=MADEIRA + (255,), outline=CONTORNO + (255,), width=max(2, int(4 * escala)))
    faixa = [(meio + x * escala, meio + y * escala)
             for x, y in [(-38, -26), (-4, 12), (38, -18)]]
    d.line(faixa, fill=(232, 176, 106, 255), width=max(2, int(5 * escala)), joint="curve")
    for (x, y), cor in [((-34, -22), CREME), ((-12, 4), VERMELHO), ((16, -2), CREME), ((36, -16), VERMELHO)]:
        r = 4.5 * escala
        d.ellipse([meio + x * escala - r, meio + y * escala - r,
                   meio + x * escala + r, meio + y * escala + r], fill=cor + (255,))
    camada = camada.rotate(angulo, resample=Image.BICUBIC, expand=False)
    img.paste(camada, (int(centro[0] - meio), int(centro[1] - meio)), camada)


def desenhar_cena(largura, altura, marcos, pos_bumerangue, angulo):
    """marcos: lista de (rotulo_numero, rotulo_codigo, cor)."""
    img = Image.new("RGB", (largura, altura), CEU[0])
    d = ImageDraw.Draw(img)
    faixa = altura * 0.80 / len(CEU)
    for i, cor in enumerate(CEU):
        d.rectangle([0, i * faixa, largura, (i + 1) * faixa + 1], fill=cor)
    # sol baixo
    sx, sy, sr = largura * 0.83, altura * 0.62, altura * 0.11
    d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=SOL, outline=(247, 200, 115), width=8)
    # terra vermelha em duas ondulações
    horizonte = altura * 0.80
    d.rectangle([0, horizonte - 18, largura, altura], fill=TERRA)
    pontos = [(0, horizonte + 14)]
    for x in range(0, largura + 40, 40):
        pontos.append((x, horizonte + 12 * math.sin(x / largura * math.pi * 2.2)))
    pontos += [(largura, altura), (0, altura)]
    d.polygon(pontos, fill=TERRA)
    pontos2 = [(0, altura * 0.90)]
    for x in range(0, largura + 40, 40):
        pontos2.append((x, altura * 0.90 + 8 * math.sin(x / largura * math.pi * 1.7 + 1)))
    pontos2 += [(largura, altura), (0, altura)]
    d.polygon(pontos2, fill=TERRA_ESCURA)
    # pedrinhas e arbustos secos
    for x, y, r in [(0.13, 0.93, 5), (0.36, 0.96, 4), (0.58, 0.93, 5), (0.79, 0.96, 4), (0.93, 0.92, 5)]:
        d.ellipse([largura * x - r, altura * y - r, largura * x + r, altura * y + r], fill=(110, 47, 22))
    for bx in (0.06, 0.95):
        x, y = largura * bx, altura * 0.845
        d.line([x, y, x, y - altura * 0.06], fill=CONTORNO, width=4)
        d.line([x, y - altura * 0.035, x - 16, y - altura * 0.065], fill=CONTORNO, width=4)
        d.line([x, y - altura * 0.045, x + 15, y - altura * 0.075], fill=CONTORNO, width=4)
    # arco tracejado do voo
    passos = 90
    for i in range(passos):
        if i % 2 == 0:
            p1 = ponto_arco(i / passos, largura, altura)
            p2 = ponto_arco((i + 1) / passos, largura, altura)
            d.line([p1, p2], fill=CREME, width=4)
    # marcos numerados
    total = len(marcos)
    for i, (numero, codigo, cor) in enumerate(marcos):
        t = 0.5 if total == 1 else 0.06 + 0.88 * i / (total - 1)
        x, y = ponto_arco(t, largura, altura)
        r = max(15, altura * 0.032)
        d.ellipse([x - r, y - r, x + r, y + r], fill=cor, outline=CREME, width=3)
        f = fonte(FONTE_TEXTO_B, int(r * 0.95))
        d.text((x, y), numero, font=f, fill=CREME, anchor="mm")
        f2 = fonte(FONTE_TEXTO_B, int(r * 0.8))
        d.text((x, y + r + 13), codigo, font=f2, fill=MARROM, anchor="mm")
    desenhar_bumerangue(img, ponto_arco(pos_bumerangue, largura, altura),
                        angulo, escala=altura / 620)
    return img


def gerar_print():
    largura, altura = 1200, 750
    marcos = [("1", "503", VERMELHO), ("2", "503", VERMELHO),
              ("3", "429", VERMELHO), ("4", "✓", VERDE)]
    img = desenhar_cena(largura, altura, marcos, 0.46, -12)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, largura, 86], fill=(243, 226, 194))
    d.line([0, 86, largura, 86], fill=(110, 47, 22), width=4)
    d.text((36, 16), "ARA 677 · Retry Inteligente", font=fonte(FONTE_TITULO, 36), fill=(110, 47, 22))
    d.text((38, 56), "Falhas temporárias vencidas com tentativas espertas — o bumerangue sempre volta.",
           font=fonte(FONTE_TEXTO, 19), fill=(138, 90, 43))
    # tábua da política, canto inferior direito
    x0, y0, x1, y1 = 812, 578, 1168, 728
    d.rounded_rectangle([x0, y0, x1, y1], radius=42, fill=(124, 74, 38), outline=CONTORNO, width=4)
    d.text(((x0 + x1) / 2, y0 + 18), "· · · ◉ · · ·", font=fonte(FONTE_TEXTO, 18),
           fill=(232, 176, 106), anchor="mm")
    d.text(((x0 + x1) / 2, y0 + 46), "Política pintada na tábua",
           font=fonte(FONTE_TITULO, 23), fill=(255, 217, 143), anchor="mm")
    linhas = ["até 6 tentativas · base 200 ms ×2", "teto 5 s · jitter 40% (seed 677)",
              "breaker: 4 falhas · cooldown 4 s", "sucesso na tentativa 4 · 2,07 s"]
    for i, linha in enumerate(linhas):
        cor = (255, 233, 196) if i < 3 else (255, 217, 143)
        d.text(((x0 + x1) / 2, y0 + 74 + i * 21), linha,
               font=fonte(FONTE_TEXTO_B if i == 3 else FONTE_TEXTO, 19), fill=cor, anchor="mm")
    img.save(os.path.join(ASSETS, "print.png"))


def gerar_gif():
    largura, altura = 800, 500
    todos = [("1", "503", VERMELHO), ("2", "503", VERMELHO),
             ("3", "429", VERMELHO), ("4", "✓", VERDE)]
    quadros = []
    total_quadros = 28
    for q in range(total_quadros):
        t = q / (total_quadros - 1)
        # marcos aparecem conforme o bumerangue passa por eles
        visiveis = [m for i, m in enumerate(todos)
                    if t >= 0.06 + 0.88 * i / (len(todos) - 1) - 0.02]
        img = desenhar_cena(largura, altura, visiveis, 0.04 + 0.92 * t, t * 720)
        d = ImageDraw.Draw(img)
        d.rectangle([0, altura - 44, largura, altura], fill=(110, 47, 22))
        if t < 0.96:
            texto = f"tentativa {min(len(visiveis) + 1, 4)} de 4 — espera crescente, com jitter…"
        else:
            texto = "sucesso na tentativa 4 — o bumerangue voltou"
        d.text((largura / 2, altura - 22), texto, font=fonte(FONTE_TEXTO_B, 20),
               fill=CREME, anchor="mm")
        quadros.append(img)
    quadros[0].save(os.path.join(ASSETS, "demo.gif"), save_all=True,
                    append_images=quadros[1:], duration=110, loop=0)


def gerar_logo():
    svg = """<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240" role="img" aria-label="ARA 677 Retry Inteligente: bumerangue em arco">
  <rect width="240" height="240" rx="34" fill="#f2a65a"/>
  <rect y="150" width="240" height="90" fill="#a63d1f"/>
  <circle cx="192" cy="140" r="26" fill="#ffe3a3"/>
  <path d="M 28 188 Q 120 18 212 188" fill="none" stroke="#fff3da" stroke-width="5" stroke-dasharray="11 9" stroke-linecap="round"/>
  <g transform="translate(120 78) rotate(-18)">
    <path d="M -52 34 Q -68 -36 6 -60 Q -10 -18 10 8 Q 34 34 52 44 Q 10 40 -22 44 Q -42 46 -52 34 Z" fill="#8a5a2b" stroke="#5d3418" stroke-width="5"/>
    <path d="M -42 20 Q -50 -20 -8 -44" fill="none" stroke="#e8b06a" stroke-width="6" stroke-linecap="round"/>
    <circle cx="-40" cy="14" r="5" fill="#fff3da"/><circle cx="-36" cy="-18" r="5" fill="#b3391f"/><circle cx="28" cy="30" r="5" fill="#fff3da"/>
  </g>
  <circle cx="28" cy="188" r="13" fill="#b3391f" stroke="#fff3da" stroke-width="3"/>
  <text x="28" y="193" text-anchor="middle" font-family="Georgia, serif" font-size="14" font-weight="bold" fill="#fff3da">1</text>
  <circle cx="212" cy="188" r="13" fill="#3f7a3a" stroke="#fff3da" stroke-width="3"/>
  <text x="212" y="193" text-anchor="middle" font-family="Georgia, serif" font-size="14" font-weight="bold" fill="#fff3da">✓</text>
</svg>
"""
    with open(os.path.join(ASSETS, "logo.svg"), "w", encoding="utf-8") as arq:
        arq.write(svg)


if __name__ == "__main__":
    os.makedirs(ASSETS, exist_ok=True)
    gerar_logo()
    gerar_print()
    gerar_gif()
    print("assets gerados: logo.svg, print.png, demo.gif")
