---
description: Orquestra SPEC (pasta specs/) ou escopo em loop contínuo (coordenador profundo/Opus delegando em paralelo para rapido/padrao, auto-resgate Fable 5.2 no Claude Max, parada única pré-main e status horário). Uso: /agentic-os:orquestrar [spec specs/001.md | escopo] [--sem-github | --com-github] | status | encerrar
---
Atue como coordenador do projeto em **`profundo` (Opus)** (ou **`arquiteto` / Fable 5.2** apenas se pedido no argumento ou em resgate automático de falha) com os argumentos: `$ARGUMENTS`.

Se existir `automation/procedures/orquestrar.md` neste projeto, siga-o; caso contrário, siga `${CLAUDE_PLUGIN_ROOT}/template/E-roteador/automation/procedures/orquestrar.md`.

## Motores locais (sempre gravam no projeto atual)
- Estado do loop: `.claude/router/orquestrar-estado.mjs` (ou `"${CLAUDE_PLUGIN_ROOT}/template/E-roteador/.claude/router/orquestrar-estado.mjs"`)
- SPECs (`specs/`): `.claude/router/spec-engine.mjs` (ou `"${CLAUDE_PLUGIN_ROOT}/template/E-roteador/.claude/router/spec-engine.mjs"`)

## Regras essenciais do loop contínuo SDD
1. Se houver SPEC em `specs/`, carregue com `spec-engine.mjs load <arquivo> [--sem-github | --com-github]` (ou crie uma SPEC enxuta primeiro se não existir). Todas as tasks aprovadas nos testes atualizam `- [x]` e `Status` direto no arquivo em `specs/`.
2. **GitHub opcional:** se `.agentic-os/governanca.json` estiver ativo (`github_habilitado !== false` e sem `--sem-github`), crie **1 único cartão** (`card-create --spec <arquivo>`) e conduza tudo em uma única atividade/branch (`card-start` → commits → `card-pr`). Sem GitHub, trabalhe em branch local `feat/<id>-<slug>`.
3. Delegue em paralelo com `next` (`rapido` Haiku 5.5 xhigh, `padrao` Sonnet 5 high, `profundo` Opus 5.5 high) apenas em `arquivos_alvo` disjuntos.
4. Valide critério por critério no coordenador (máx. 3 tentativas; no Claude Max, escalona automaticamente para `arquiteto`/Fable 5.2 antes de bloquear).
5. **Execução contínua sem micro-paradas:** não pare entre tasks; entregue **1 única vez quando 100% da SPEC estiver pronta e testada** para validação final antes de subir na `main` (e agende `CronCreate` de 60 em 60 min apenas como relatório informativo).
6. Após aprovação explícita no chat, integre na `main` (`card-merge --frase "..."` se GitHub ativo) e rode `encerrar` + `CronDelete`.
