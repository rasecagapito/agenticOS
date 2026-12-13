---
description: Gerencia e executa SPECs enxutas (Spec-Driven Development) na pasta specs/ em loop contínuo até validação pré-main. Uso: /spec nova <titulo> | lista | status | rodar <specs/arquivo.md> [--sem-github | --com-github]
---
Gerencie a pasta dedicada `specs/` usando `node .claude/router/spec-engine.mjs` com os argumentos: `$ARGUMENTS`.

- `nova <título>`: `node .claude/router/spec-engine.mjs new "<título>"` e completar objetivo/critérios/tasks.
- `lista` | `status`: `node .claude/router/spec-engine.mjs list`.
- `rodar <arquivo>`: `node .claude/router/spec-engine.mjs load <arquivo> [--sem-github | --com-github]` e executar 100% em loop contínuo seguindo `automation/procedures/orquestrar.md` até a validação final pré-`main`.
