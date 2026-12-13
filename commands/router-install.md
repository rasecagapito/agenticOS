---
description: Instala ou atualiza o Roteador de Modelos (Jev + /orquestrar + /spec + /router-stats + --claude-max opcional) no projeto atual. Uso: /agentic-os:router-install [--dry-run] [--aplicar-recomendados] [--claude-max | --sem-claude-max]
---
Execute na raiz do projeto atual:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/install-router.mjs" . $ARGUMENTS
```

Mostre a saída completa ao usuário (incluindo o status da chave `TYPESAFE_API_KEY`).
Se a instalação ou atualização gravou novos arquivos (`.claude/router/`, `.claude/commands/`, `.claude/agents/`), lembre o usuário de **reiniciar o Claude Code** neste projeto para carregar o hook, os comandos e a statusline.
