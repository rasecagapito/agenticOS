---
description: Gerencia e executa SPECs enxutas (Spec-Driven Development) na pasta specs/ em loop contínuo até validação pré-main. Uso: /agentic-os:spec nova <titulo> | lista | status | rodar <specs/arquivo.md> [--sem-github | --com-github]
---
Gerencie a pasta dedicada `specs/` usando o motor SDD do Agentic OS com os argumentos: `$ARGUMENTS`.

## Motor (`spec-engine.mjs`)
- Se existir `.claude/router/spec-engine.mjs` no projeto: `node .claude/router/spec-engine.mjs ...`
- Caso contrário, use o do plugin: `node "${CLAUDE_PLUGIN_ROOT}/template/E-roteador/.claude/router/spec-engine.mjs" ...`

## Ações
- **`nova <título>`**: crie `specs/<id>-<slug>.md` com `new "<título>"` e preencha Objetivo, Escopo, Critérios de aceite e Tasks (`- [ ] T1 [rapido|padrao|profundo] ...`).
- **`lista` / `status`**: rode `list` e mostre tabela com arquivo, status, cartão GitHub/branch, progresso e percentual.
- **`rodar <arquivo>`** *(ou sem subcomando apontando para `specs/<arquivo>.md`)*:
  1. Carregue a SPEC no orquestrador: `load <arquivo> [--sem-github | --com-github]`.
  2. Siga `automation/procedures/orquestrar.md` (ou `${CLAUDE_PLUGIN_ROOT}/template/E-roteador/automation/procedures/orquestrar.md`) executando **100% da SPEC continuamente**, atualizando `[x]` no arquivo em `specs/`, e **parando 1 única vez no final antes de subir para `main`** para validação do usuário.
