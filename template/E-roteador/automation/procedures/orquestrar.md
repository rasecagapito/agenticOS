# Procedimento: orquestrar (loop contínuo Spec-Driven Development)

> Fonte única, provider-neutra. Conduz uma SPEC (pasta `specs/`) ou escopo completo do início ao fim
> combinando coordenação em **`profundo` (Opus 5.5)** — ou **`arquiteto` (Fable 5.2)** em última instância
> no perfil Claude Max — com execução paralela em **`rapido` (Haiku 5.5)** e **`padrao` (Sonnet 5)**.

## Regra de modelo, cota e papel
- O coordenador padrão é **`profundo` (Opus 5.5)** — nunca executar coordenação na recepção (Haiku) e nunca
  queimar cota do **`arquiteto` (Fable 5.2)** com coordenação rotineira, salvo pedido explícito (`/orquestrar arquiteto`)
  ou resgate automático quando uma task crítica exceder `max_tentativas` no perfil `--claude-max`.
- Estado persistido em `.agentic-os/orquestracao.json`, gerido via `node .claude/router/orquestrar-estado.mjs`
  (ou via `${CLAUDE_PLUGIN_ROOT}/template/E-roteador/.claude/router/orquestrar-estado.mjs`).
- Quando houver SPEC (`specs/<arquivo>.md`), toda task concluída ou encerrada **sincroniza `[x]` e metadados
  diretamente no arquivo da pasta `specs/`** automaticamente via `spec-engine.mjs`.

## Subcomandos
- `/orquestrar [spec <specs/arquivo.md> | escopo] [--sem-github | --com-github]` — inicia ou retoma o loop contínuo.
- `/orquestrar status` — roda `node .claude/router/orquestrar-estado.mjs relatorio` e exibe o progresso.
- `/orquestrar encerrar` — encerra `.agentic-os/orquestracao.json`, marca a SPEC como concluída e remove o cron horário.

## Ciclo contínuo em 6 passos (parada única pré-`main`)

1. **Carregar SPEC / Planejar o mínimo necessário + Preparar GitHub (se ativo)**
   - Se o usuário indicou uma SPEC em `specs/` (ex.: `specs/001-pagamentos.md`), rodar:
     `node .claude/router/spec-engine.mjs load <specs/arquivo.md> [--sem-github | --com-github]`
   - Caso não exista SPEC ainda para o pedido, criar uma SPEC enxuta via `spec-engine.mjs new` antes de começar.
   - **GitHub opcional (`github_habilitado`):**
     - Se `.agentic-os/governanca.json` existir com `github_habilitado !== false` (e `--sem-github` não tiver sido passado):
       criar **1 único cartão** para a SPEC (`node .agentic-os/bin/github-setup.mjs card-create --spec <arquivo>` se ainda não tiver `#ID`) e iniciar **1 única atividade/branch** (`card-start <ID>`) executando toda a SPEC sem sub-cartões.
     - Se `github_habilitado: false` ou sem governança GitHub: criar branch local `feat/<id>-<slug>` a partir da `main` e atualizar `Branch` na SPEC.

2. **Delegar em paralelo sem conflito**
   - Consultar `node .claude/router/orquestrar-estado.mjs next` para pegar apenas tasks com dependências satisfeitas e **`arquivos_alvo` disjuntos**.
   - Tasks simples/mecânicas → **`rapido`** (Haiku 5.5, effort `xhigh`).
   - Features, análises moderadas e integrações → **`padrao`** (Sonnet 5, effort `high`).
   - Bugs difíceis/arquitetura → **`profundo`** (Opus 5.5, effort `high`).
   - Marcar cada task disparada com `etapa: "em_execucao"`.

3. **Devolução pelo executor**
   - Ao concluir, o agente devolve ao coordenador `feito`, `verificacoes`, `pendencias`, **`como_testar`** e **`criterios_atendidos`**.

4. **Validação pelo coordenador e auto-resgate Fable 5.2**
   - Atualizar para `etapa: "em_teste"` e rodar os testes reais contra os critérios da SPEC.
   - **Falhou:** registrar `update <id> --json '{"falha":"<descrição objetiva>"}'`. Se atingir `max_tentativas` (3) em projeto com `--claude-max`, o motor **escalona automaticamente para `arquiteto` (Fable 5.2)** com +1 tentativa final de resgate antes de marcar `bloqueada`.
   - Passou: marcar `etapa: "aguardando_validacao"` (o motor já marca `- [x]` na SPEC em `specs/`). **Não parar para perguntar ao usuário entre tasks.**

5. **Execução contínua até 100% + Parada única pré-`main`**
   - Em modo `final_spec` (padrão SDD), **tocar todas as tasks até 100% da SPEC estar pronta e testada**, com suíte integrada e gate local verdes — sem interromper o usuário no meio, exceto bloqueio real intransponível.
   - Ao atingir **100%**:
     - Se `github_habilitado`: rodar `card-pr <ID>` (abre **1 único PR** com o resumo consolidado da SPEC e move para `Em validação`).
     - Entregar **1 única notificação consolidada** ao usuário com resumo da SPEC, checks rodados, como conferir e `merge pendente` (aguardando validação antes de subir na `main`).
   - Se o usuário pedir ajustes: reabrir as tasks necessárias (`etapa: "pendente"`), corrigir e revalidar.

6. **Aprovação no chat → `main` → Encerramento**
   - Quando o usuário aprovar explicitamente no chat:
     - Com GitHub: `card-merge <ID> --frase "<frase literal do usuário>"` (integra na `main`, apaga branch, fecha issue, move cartão para `Concluído`).
     - Sem GitHub: merge fast-forward/squash na `main`, apagar branch de trabalho e atualizar `specs/`.
   - Rodar `node .claude/router/orquestrar-estado.mjs encerrar` (marca `Status: concluida` na SPEC) e remover o cron horário (`CronDelete`).

## Relatório de hora em hora (60 minutos — apenas informativo)
- Ao iniciar o loop, agendar cron de sessão a cada **60 minutos** (`CronCreate`) rodando `node .claude/router/orquestrar-estado.mjs relatorio` e publicar na conversa mesmo se não houver avanço na última hora — sem esperar resposta do usuário para continuar executando.
