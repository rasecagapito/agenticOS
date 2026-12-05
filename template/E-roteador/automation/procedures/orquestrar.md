# Procedimento: orquestrar (loop coordenado do projeto)

> Fonte única, provider-neutra. Conduz o projeto do início à aprovação final combinando planejamento
> e validação em **`profundo` (Opus)** com execução paralela em **`rapido` (Haiku)** e **`padrao` (Sonnet)**.

## Regra de modelo e papel
- O coordenador é **sempre `profundo` (Opus)** — nunca executar coordenação ou validação na recepção (Haiku).
- No Claude Code, se a recepção receber `/orquestrar` (ou `/loop profundo`), ela delega imediatamente ao
  `subagent_type="profundo"`, ou atua em dupla com ele: `profundo` planeja, testa e emite relatórios enquanto
  os executores `rapido` e `padrao` rodam tarefas independentes em paralelo via ferramenta `Agent`
  (usando subagentes aninhados quando disponíveis ou devolvendo o lote para a recepção disparar em paralelo).
- Estado persistido em `.agentic-os/orquestracao.json`, gerido via `node .claude/router/orquestrar-estado.mjs`.

## Subcomandos
- `/orquestrar [escopo/instruções]` — inicia ou retoma o loop de coordenação.
- `/orquestrar status` — roda `node .claude/router/orquestrar-estado.mjs relatorio` e exibe o progresso.
- `/orquestrar encerrar` — encerra `.agentic-os/orquestracao.json` e remove o cron horário.

## Ciclo em 6 passos

1. **Planejar e registrar o mínimo necessário (`profundo`)**
   - Revisar o escopo, cartões/SPECs existentes e `.agentic-os/orquestracao.json`. Criar apenas as tasks que faltam.
   - Inicializar com `node .claude/router/orquestrar-estado.mjs init --objetivo "<escopo>"` (se ainda não ativo).
   - Registrar cada task com `add --json '{...}'` incluindo obrigatoriamente: `id`, `titulo`, `responsavel`
     (`rapido` | `padrao` | `profundo`), `resultado_esperado`, `dependencias`, `criterios`, `arquivos_alvo`.

2. **Delegar em paralelo**
   - Tasks simples e localizadas → **`rapido`** (Haiku).
   - Tasks que exigem análise, integração ou testes moderados → **`padrao`** (Sonnet).
   - Consultar `node .claude/router/orquestrar-estado.mjs next` para obter apenas tasks com dependências
     satisfeitas e **`arquivos_alvo` disjuntos** (se tocarem os mesmos arquivos, serializar ou isolar em `worktree`).
   - Marcar cada task disparada com `etapa: "em_execucao"`.

3. **Devolução pelo executor**
   - Ao concluir, o agente responsável devolve ao coordenador o JSON padrão com `feito`, `verificacoes`,
     `pendencias`, **`como_testar`** (instruções objetivas) e **`criterios_atendidos`**.

4. **Validação pelo coordenador (`profundo`) e guarda de retrabalho**
   - Atualizar task para `etapa: "em_teste"` e verificar **cada critério de aceite** rodando os testes reais.
   - **Falhou:** chamar `update <id> --json '{"falha":"<descrição objetiva do erro>"}'`, devolver ao agente
     responsável com o problema exato e retestar após a correção.
   - **Limite:** máx. **3 tentativas** (`max_tentativas: 3`). Atingindo o limite, o `profundo` assume a correção
     direto ou registra o bloqueio com motivo claro em `bloqueio`.

5. **Entrega ao usuário e avanço contínuo**
   - Assim que passar nos testes do `profundo`, atualizar para `etapa: "aguardando_validacao"` com
     `resumo_entrega` e `como_testar`, e **notificar o usuário imediatamente** com o resumo e como conferir.
   - Em projetos com cartões macro e SPECs vinculadas, consolidar a validação pela entrega completa do cartão
     (sem interromper entre subatividades internas), salvo bloqueio.
   - Se o usuário pedir ajustes, reabrir (`etapa: "pendente"`), ajustar e repetir o ciclo.
   - Enquanto aguarda retorno do usuário, avançar nas demais tasks independentes.

6. **Encerramento**
   - Encerrar o loop somente quando todo o escopo estiver entregue (`aprovadas_usuario === total`), os testes
     integrados tiverem passado e o usuário der a **aprovação final no chat**.
   - Rodar `node .claude/router/orquestrar-estado.mjs encerrar` e cancelar o cron horário com `CronDelete`.

## Relatório de hora em hora (60 minutos)
- Ao iniciar o loop, agendar um cron de sessão a cada **60 minutos** (via `CronCreate`, ex.: minuto exato do início)
  para executar `node .claude/router/orquestrar-estado.mjs relatorio` e publicar o resultado nesta conversa.
- Publicar o relatório **mesmo quando não houver avanço na última hora**.
- Formato obrigatório (calculado automaticamente por `orquestrar-estado.mjs`):
  - **Progresso geral:** `X de Y tasks testadas e validadas (Z%).`
  - **Progresso por atividade:** para cada task em andamento, responsável, etapa atual e `A de B critérios atendidos (C%)`.
  - **Pendências:** tasks bloqueadas e motivo, entregas aguardando validação do usuário e quantas já foram aprovadas.
