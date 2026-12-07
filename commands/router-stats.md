---
description: Mostra diagnóstico de qualidade, taxas de override/escalonamento/borderline e latência do roteador Jev a partir de .claude/router/decisions.jsonl. Uso: /agentic-os:router-stats [--json]
---
Execute na raiz do projeto atual:
- Se `.claude/router/stats.mjs` existir no projeto: `node .claude/router/stats.mjs $ARGUMENTS`
- Caso contrário, rode direto pelo plugin apontando para o log do projeto:
  `node "${CLAUDE_PLUGIN_ROOT}/template/E-roteador/.claude/router/stats.mjs" .claude/router/decisions.jsonl $ARGUMENTS`

Apresente os indicadores e recomendações de calibração ao usuário.
