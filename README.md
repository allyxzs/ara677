# ARA 677 · Retry Inteligente

![Demonstração do ARA 677: bumerangue percorrendo o arco das tentativas](assets/demo.gif)

<img src="assets/logo.svg" alt="Logo do ARA 677: bumerangue de madeira em arco sobre terra vermelha" width="120" align="right">

**Falhas temporárias vencidas com tentativas espertas — o bumerangue sempre volta.**

Família ARA 6xx (Automação & Integrações). O 677 desenha e simula
políticas de nova tentativa (*retry*) 100% na sua máquina: backoff
exponencial com jitter determinístico, teto de espera, circuit
breaker e classificação de erro temporário × permanente. Você
descreve um cenário — a sequência de respostas que o serviço daria —
e ele devolve a linha do tempo das tentativas, das esperas e do
breaker, antes de você levar a política para o código de verdade.

Nenhuma chamada de rede de verdade é feita: as integrações são só
simuladas localmente, sem CDN, sem telemetria, sem dependências.

## O que ele faz

- **Backoff exponencial com jitter de semente fixa** — a espera
  antes de cada retry é `base × multiplicador^(retry−1)`, com
  jitter igual (*equal jitter*) de ±fração/2 sorteado por um LCG
  próprio semeado (nada de `Math.random`): a mesma política gera
  sempre a mesma sequência, em qualquer máquina, o que torna demo,
  gráfico e testes reproduzíveis byte a byte.
- **Teto de espera** aplicado depois do jitter: nenhuma espera
  passa do teto, por maior que seja o expoente.
- **Circuit breaker** fechado → aberto → meio-aberto: após o
  limiar de falhas temporárias consecutivas o circuito abre, a
  espera passa a ser o cooldown, e a tentativa seguinte é a sonda
  — sucesso fecha o circuito, falha reabre na hora. Erro
  permanente não conta para o limiar (erro do cliente não é
  doença do serviço).
- **Classificação de erro**: temporário (repete) para timeout,
  408, 429, qualquer 5xx, `ECONNRESET`, `ETIMEDOUT`,
  `ECONNREFUSED`, `EAI_AGAIN` e afins; permanente (para na hora)
  para os demais 4xx e erros de validação/permissão.
- **Simulação de cenários**: uma lista de resultados
  (sucesso/falha com código, mensagem e duração) vira tentativas
  numeradas com instante, classe do erro, estado do breaker antes
  e depois, espera seguinte e desfecho — `sucesso`, `esgotado`
  (bateu no máximo de tentativas), `permanente` ou
  `inconclusivo` (cenário curto demais).
- **Segredos mascarados** em toda saída: `token=...`,
  `Bearer ...`, `senha=...`, chaves de API etc. nunca aparecem.

## Exemplo conferido (demo)

Saída real de `./bin/ara677 demo` (cenários fictícios fixos, data
de referência 2026-12-15):

```text
ARA 677 · Retry Inteligente — demonstração offline
Data de referência: 2026-12-15 · cenários fictícios, jitter de semente fixa
O bumerangue volta: cada falha temporária ganha outra tentativa,
com espera crescente, teto e circuit breaker de guarda.

--- Cenário 1 de 3 ---
Cenário: API de pagamentos instável (503, 503, 429 e volta)
Política: até 6 tentativas · base 200 ms ×2 · teto 5000 ms · jitter 40% (seed 677) · breaker abre com 4 falhas, cooldown 4000 ms
  #1 t=0 ms falha [503] temporario — 503 erro do servidor, pode passar · "upstream fora do ar" · breaker fechado → fechado
      espera 200 ms (backoff com jitter)
  #2 t=380 ms falha [503] temporario — 503 erro do servidor, pode passar · "upstream fora do ar" · breaker fechado → fechado
      espera 430 ms (backoff com jitter)
  #3 t=980 ms falha [429] temporario — 429 limite de requisições (rate limit) · "rate limit da conta" · breaker fechado → fechado
      espera 757 ms (backoff com jitter)
  #4 t=1,83 s sucesso [200] — resposta de sucesso · "pagamento confirmado" · breaker fechado → fechado
Desfecho: SUCESSO — sucesso na tentativa 4 após 2,07 s (breaker nunca abriu)

--- Cenário 2 de 3 ---
Cenário: Pedido inválido (422 não se repete)
Política: até 6 tentativas · base 200 ms ×2 · teto 5000 ms · jitter 40% (seed 677) · breaker abre com 3 falhas, cooldown 4000 ms
  #1 t=0 ms falha [422] permanente — 422 erro do cliente, repetir não conserta · "validação: campo valor obrigatório (token=***)" · breaker fechado → fechado
Desfecho: PERMANENTE — não repete — parou na tentativa 1: erro permanente, sem novas tentativas (60 ms)

--- Cenário 3 de 3 ---
Cenário: Serviço caído: breaker abre, sonda acerta a volta
Política: até 8 tentativas · base 200 ms ×2 · teto 5000 ms · jitter 40% (seed 42) · breaker abre com 3 falhas, cooldown 4000 ms
  #1 t=0 ms falha [ECONNRESET] temporario — ECONNRESET falha transitória de rede/tempo · "conexão resetada" · breaker fechado → fechado
      espera 180 ms (backoff com jitter)
  #2 t=310 ms falha [502] temporario — 502 erro do servidor, pode passar · "gateway sem resposta" · breaker fechado → fechado
      espera 334 ms (backoff com jitter)
  #3 t=794 ms falha [ETIMEDOUT] temporario — ETIMEDOUT falha transitória de rede/tempo · "timeout de leitura" · breaker fechado → aberto
      espera 4,00 s (cooldown do breaker manda)
  #4 t=6,79 s (sonda do breaker) sucesso [200] — resposta de sucesso · "serviço de volta" · breaker meio-aberto → fechado
Desfecho: SUCESSO — sucesso na tentativa 4 após 7,00 s (breaker abriu 1 vez)

Resumo: 3 cenários · 2 com sucesso · 9 tentativas no total · nenhuma rede externa tocada.
```

## A interface: o bumerangue

![Print da interface: bumerangue voltando em arco tracejado sobre terra vermelha, marcos numerados das tentativas e tábua da política](assets/print.png)

Céu de fim de tarde em faixas chapadas, sol baixo e terra
vermelha. O bumerangue de madeira pintado voa em arco tracejado e
cada tentativa é um marco numerado ao longo do voo (vermelho para
falha temporária, verde para o sucesso, marrom para o erro
permanente). A política mora numa tábua de pintura rupestre
estilizada: ajuste tentativas, base, multiplicador, teto, jitter,
semente e breaker, liste os resultados (um por linha: `503`,
`429`, `ECONNRESET`, `422`, `sucesso`…) e lance — o formulário
chama `POST /api/simular` e redesenha os marcos no arco.

## Gráfico das esperas

![Gráfico da curva de esperas por retry até o teto](assets/grafico.svg)

Gerado pelo próprio código (`./bin/ara677 grafico`), determinístico
byte a byte: a curva sobe exponencial com o jitter da seed 677 e
encosta no teto de 5 s. O `make check` confere com `diff`.

## Como rodar

Pré-requisito: Node.js 22 ou mais novo (type stripping nativo;
zero dependências, nada para instalar).

```sh
./bin/ara677 demo                          # demonstração offline
./bin/ara677 demo --json                   # a mesma demo em JSON
./bin/ara677 simular exemplo/cenario.json  # simula o cenário de exemplo
./bin/ara677 simular cenario.json --json   # simulação em JSON
./bin/ara677 grafico                       # imprime o SVG das esperas
./bin/ara677 serve                         # UI em http://127.0.0.1:6770/
./bin/ara677 --help                        # ajuda completa
make test                                  # suíte de testes
make check                                 # testes + gráfico (diff) + demo + exemplo
```

### Formato do cenário

```json
{
  "nome": "Webhook de cobrança instável",
  "politica": {
    "maxTentativas": 6,
    "esperaBaseMs": 250,
    "multiplicador": 2,
    "tetoMs": 4000,
    "jitterFracao": 0.4,
    "seed": 677,
    "breaker": { "limiarFalhas": 3, "cooldownMs": 3000 }
  },
  "resultados": [
    { "resultado": "falha", "codigo": 503, "mensagem": "gateway fora do ar", "duracaoMs": 160 },
    { "resultado": "falha", "codigo": "ECONNRESET", "duracaoMs": 110 },
    { "resultado": "sucesso", "codigo": 200, "duracaoMs": 190 }
  ]
}
```

Campos da política são opcionais (valem os padrões: 6 tentativas,
base 200 ms ×2, teto 5 s, jitter 40% seed 677, breaker com limiar
3 e cooldown 4 s). Resultados também aceitam textos soltos:
`"503"`, `"ECONNRESET"`, `"sucesso"`.

## API local

Servidor só em `127.0.0.1:6770` (nenhuma rota toca a rede externa):

| Rota | Descrição |
| --- | --- |
| `GET /` | a UI do bumerangue |
| `GET /api/health` | `{"ok":true,"agente":"ara677","porta":6770}` |
| `GET /api/demo` | os três cenários da demo, já simulados |
| `POST /api/simular` | corpo = cenário JSON; devolve a simulação completa (tentativas, esperas, breaker, desfecho) |

Cenário inválido responde `400` com `{"ok":false,"erro":"..."}`.

## Testes

```sh
make test        # ou: node --test tests/*.test.ts
```

33 testes cobrindo o núcleo (backoff exponencial puro, faixa e
determinismo do jitter, teto, classificação temporário/permanente,
transições do circuit breaker incluindo a sonda que reabre,
simulações de sucesso/esgotamento/permanente/inconclusivo,
máscara de segredos e validação), a demo e o gráfico
determinísticos (incluindo o `diff` com `assets/grafico.svg`), o
servidor (health no contrato exato, demo, POST válido e inválido,
página sem recursos externos, 404/405) e a CLI (versão, ajuda,
demo idêntica entre execuções, exemplo, JSON, erros).

## Privacidade

Tudo roda na sua máquina: o servidor escuta só em `127.0.0.1`,
nenhuma chamada externa é feita, não há telemetria nem
dependências para baixar. Os cenários são dados que você fornece;
segredos que aparecerem em nomes ou mensagens são mascarados na
saída. A simulação é um modelo para desenhar a política — ela não
executa as tentativas de verdade nem garante o comportamento do
serviço real.

## Estrutura

```text
bin/ara677            lançador executável
src/retry.ts          núcleo: backoff/jitter, classificação, breaker, simulação
src/demo.ts           cenários fictícios determinísticos da demo
src/grafico.ts        SVG da curva de esperas (determinístico)
src/pagina.ts         UI do bumerangue (HTML/CSS/SVG, sem CDN)
src/servidor.ts       HTTP local + API JSON
src/main.ts           CLI
exemplo/cenario.json  cenário de exemplo do comando principal
tests/                testes de núcleo, demo/gráfico, servidor e CLI
tools/gerar_assets.py gera logo.svg, print.png e demo.gif com PIL
assets/               logo, print, demo.gif e grafico.svg
```

## Licença

MIT © 2026 allyxzs — veja [LICENSE](LICENSE).
