# Changelog

## 1.0.0 — 2026-12-15

- Lançamento do ARA 677 Retry Inteligente: falhas temporárias
  vencidas com tentativas espertas, em TypeScript (Node 22+, só
  stdlib, zero dependências), 100% local e privado.
- Políticas de retry reais e testáveis: backoff exponencial com
  jitter determinístico de semente fixa (LCG próprio, sem
  Math.random), teto de espera, circuit breaker
  fechado/aberto/meio-aberto com limiar e cooldown, e
  classificação de erro temporário (timeout, 408, 429, 5xx,
  ECONNRESET…) × permanente (demais 4xx, validação).
- Simulação de cenários: sequência de resultados vira linha do
  tempo de tentativas, esperas, estados do breaker e desfecho
  (sucesso, esgotado, permanente, inconclusivo). Integrações só
  simuladas localmente — nenhuma rede externa é tocada e segredos
  em mensagens são mascarados na saída.
- Interface-objeto: bumerangue de madeira pintado voltando em arco
  tracejado sobre terra vermelha no fim de tarde, marcos numerados
  das tentativas ao longo do voo e política numa tábua de pintura
  rupestre estilizada. Servidor só em `127.0.0.1:6770`, com API
  JSON (`/api/health`, `/api/demo`, `POST /api/simular`).
- CLI com `demo` determinística offline, `simular` com arquivo de
  cenário JSON, `grafico`, `serve`, `--version` e `--help`.
