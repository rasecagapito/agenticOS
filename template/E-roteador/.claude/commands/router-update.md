Atualiza o roteador de modelos a partir da versão instalada do plugin Agentic OS.

Rode `node .claude/router/update.mjs $ARGUMENTS` e mostre a saída ao usuário (preserva config.json e log locais).
Opcional: passe `--aplicar-recomendados` para atualizar `config.json` com os critérios, perguntas paralelas (`extra_questions`), regras, `state_command`, `effort` e `retries` recomendados, e `--claude-max` (ou `--sem-claude-max`) para ativar/desativar o 4º tier superior `arquiteto` (Fable 5.2).

(Lógica em `.claude/router/update.mjs` → `scripts/install-router.mjs` do plugin.)
