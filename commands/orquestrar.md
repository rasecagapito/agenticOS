---
description: Orquestra o projeto em loop contínuo (coordenador profundo/Opus delegando em paralelo para rapido/padrao, testando critérios de aceite e publicando status de hora em hora). Uso: /agentic-os:orquestrar [escopo/instruções] | status | encerrar
---
Atue como coordenador do projeto em **`profundo` (Opus)** com os argumentos: `$ARGUMENTS`.

Se existir `automation/procedures/orquestrar.md` neste projeto, siga-o; caso contrário, siga `${CLAUDE_PLUGIN_ROOT}/template/E-roteador/automation/procedures/orquestrar.md`.

## Motor de estado (sempre grava no projeto atual)
- Se existir `.claude/router/orquestrar-estado.mjs` no projeto, use-o: `node .claude/router/orquestrar-estado.mjs ...`
- Caso contrário, use diretamente o do plugin (grava em `.agentic-os/orquestracao.json` do diretório atual):
  `node "${CLAUDE_PLUGIN_ROOT}/template/E-roteador/.claude/router/orquestrar-estado.mjs" ...`

## Ciclo resumido (6 passos + status de hora em hora)
1. **Revisar escopo e criar só o que falta:** inicializar estado (`init --objetivo "..."`) e cadastrar apenas as tasks pendentes (`add --json '{...}'`) com `id`, `titulo`, `responsavel` (`rapido`|`padrao`|`profundo`), `resultado_esperado`, `dependencias`, `criterios` e `arquivos_alvo`.
2. **Delegar em paralelo:** tasks simples para **`rapido`** (Haiku) e análise/integração para **`padrao`** (Sonnet), usando `next` para rodar em paralelo apenas tasks com dependências satisfeitas e `arquivos_alvo` disjuntos.
3. **Retorno com instruções de teste:** o agente responsável devolve o resultado junto com `como_testar` e `criterios_atendidos`.
4. **Validação pelo `profundo`:** testar contra cada critério de aceite; em falha, devolver com descrição objetiva (`update <id> --json '{"falha":"..."}'`, máx. 3 tentativas — no limite, assumir direto ou bloquear).
5. **Entrega ao usuário sem travar o restante:** assim que passar nos testes, notificar imediatamente com resumo + como conferir (`aguardando_validacao`). Se pedir ajustes, reabrir e repetir. Enquanto aguarda retorno, avançar nas tasks independentes.
6. **Encerramento:** encerrar (`encerrar` + `CronDelete`) só quando 100% estiver entregue, os testes integrados passarem e o usuário der aprovação final.
- **Relatório a cada 60 min (`CronCreate`):** rodar `relatorio` e publicar na conversa (progresso geral `X de Y (%)`, progresso por atividade com `%` de critérios, bloqueios, entregas aguardando validação e total aprovado) **mesmo sem avanço na última hora**.
