# Agentic OS v2.3.7 (painel 1.3.2)

- **O que estava errado:** na 2.3.6, o gancho do roteador forçava o encerramento logo depois de ler a resposta do classificador. No Windows com Node 25.2.0, isso abortava o processo (falha de asserção do Node, código 3221226505): 40 vezes em 40 execuções. O JSON com o bloco `ROTEADOR` saía inteiro antes disso. Se o Claude Code descarta a resposta de um gancho que termina com esse código não foi medido. Com Node 22.24.0 e 24.24.0 a falha não apareceu.
- **O que mudou:**
  - O gancho termina sozinho depois de responder. Um timer de 200 ms encerra só se algo pendente o mantiver vivo, como uma conexão que não completa. Na mesma versão do Node, foram 0 abortos em 60 execuções.
  - Os testes do roteador agora conferem o código de saída e a saída de erro do gancho.
- **O que não mudou:** o prazo de 7,5 s, a escolha do executor e o `config.json`.
- **Quem precisa agir:**
  - **Quem instalou o roteador da 2.3.6:** atualize o plugin (`claude plugin marketplace update agentic-os` e `claude plugin update agentic-os@agentic-os`) e rode `/router-update` em cada projeto. O `config.json` é preservado.
  - **Quem ainda está em versão anterior:** atualize direto para a 2.3.7 e leia também as notas da 2.3.6.

# Agentic OS v2.3.6 (painel 1.3.2)

- **O que estava errado:** o gancho do roteador tem 10 s para responder, mas os tempos de `state_command` (1,5 s), do encerramento dele no Windows e do classificador (5 s) eram contados em separado. Com a máquina carregada, a soma podia passar do limite: o Claude Code cancelava o gancho e a mensagem seguia sem o bloco `ROTEADOR` e sem linha no log. Um cancelamento assim foi visto em uso real, aos 11,3 s; qual das etapas o causou não foi confirmado.
- **O que mudou:**
  - O gancho tem um prazo único de **7,5 s**, contado do início do processo e dividido entre `state_command` e classificador. Esgotado o prazo, o pedido vai para o `fallback_tier` (padrão: `profundo`) e o log registra `prazo do gancho`.
  - Encerrar um `state_command` travado não segura mais a resposta, e o gancho termina logo depois de responder.
  - A chave opcional `prazo_gancho_ms`, no `config.json`, muda o prazo.
  - O instalador avisa quando o limite do gancho no `settings.json` é curto para o prazo (menos de 2 s de folga). Ele não altera esse limite.
- **O que continua fora do alcance:** o tempo antes de o Node iniciar e uma chamada do sistema que trave o processo. Nesses casos o gancho ainda pode ser cancelado.
- **Quem precisa agir:**
  - **Todos que usam o roteador:** atualize o plugin (`claude plugin marketplace update agentic-os` e `claude plugin update agentic-os@agentic-os`) e rode `/router-update` em cada projeto. O `config.json` é preservado.
  - **Quem aumentou `classifier.timeout_ms` acima de 5 s:** o classificador agora é interrompido pelo prazo total. Para dar mais tempo, aumente `prazo_gancho_ms` e mantenha o limite do gancho no `settings.json` pelo menos 2 s acima dele.
  - **Quem usa limite de gancho menor que 9,5 s** (por exemplo, em um gancho global próprio): aumente o limite ou reduza `prazo_gancho_ms`.

# Agentic OS v2.3.5 (painel 1.3.2)

- **O que estava errado:**
  - **Rótulo do modelo:** os rótulos traziam número de versão ("Sonnet 5", "Opus 5.5"), que ficava desatualizado. E, se você trocava o modelo de um agente, `--aplicar-recomendados` mantinha o modelo, mas devolvia o rótulo antigo: o agente rodava um modelo e o log mostrava outro.
  - **Modelo do arquiteto:** em projetos com o perfil Claude Max, `--claude-max` e `--aplicar-recomendados` desfaziam a troca de modelo e de esforço do arquiteto.
  - **Escalonamento:** com duas conversas abertas no mesmo projeto, `log-escalation.mjs` podia contar o escalonamento na conversa errada e bloqueá-lo por um limite que era da outra.
- **O que mudou:**
  - Os rótulos são só a família: Haiku, Sonnet, Opus e Fable. Ao atualizar, o instalador corrige os rótulos que o próprio plugin publicou, conforme o modelo em uso. Rótulo personalizado e modelo com ID completo ficam como estão.
  - `--claude-max` e `--aplicar-recomendados` preservam modelo, rótulo e esforço do arquiteto. Para voltar ao padrão, use `--sem-claude-max` e depois `--claude-max`.
  - O escalonamento usa a sessão atual do Claude Code (`CLAUDE_CODE_SESSION_ID`). A última linha do log só é usada quando nenhuma sessão é informada.
- **Quem precisa agir:**
  - **Todos que usam o roteador:** atualize o plugin (`claude plugin marketplace update agentic-os` e `claude plugin update agentic-os@agentic-os`) e rode `/router-update` em cada projeto. O `config.json` é preservado; só os rótulos publicados pelo plugin mudam.
  - **Quem trocou o modelo de um agente e depois usou `--aplicar-recomendados` ou `--claude-max`:** confira `model` em `.claude/router/config.json`, principalmente o do arquiteto, e também o `effort` dele. A atualização corrige o rótulo, mas não restaura uma troca que já tenha sido desfeita. Se precisar ajustar, edite o arquivo e rode `/router-update` de novo.

# Agentic OS v2.3.4 (painel 1.3.2)

- **O que estava errado (`install-router.mjs`):** quando o destino do instalador do roteador era a própria pasta do usuário, o `settings.json` "do projeto" e o global eram o mesmo arquivo. O instalador removia o gancho global do roteador como se fosse duplicado, o que desligava o roteador nos projetos que dependem dele, e gravava o modelo da recepção (Haiku por padrão) como `model` de todas as sessões. O `/router-update` instalado em `~/.claude` caía nesse caso.
- **O que mudou:** nesse destino, `settings.json` e `settings.local.json` não são mais alterados (`model`, ganchos e `statusLine` ficam como estão) e o instalador avisa na saída, inclusive quando não encontra o gancho global do roteador. O restante da instalação continua sendo atualizado, e em projetos comuns nada muda.
- **Quem precisa agir:** quem já instalou ou atualizou o roteador na pasta do usuário com uma versão anterior deve conferir, em `~/.claude/settings.json`, o `model` e o gancho `UserPromptSubmit` que chama `${CLAUDE_PROJECT_DIR}/.claude/router/route.mjs`. A correção não restaura o que já foi alterado; o ajuste é manual. Quem só usa o roteador dentro de projetos não precisa fazer nada além da atualização normal.
- **Antes de rodar `/router-update` na pasta do usuário:** atualize o plugin para a 2.3.4 (`claude plugin marketplace update agentic-os` e `claude plugin update agentic-os@agentic-os`), porque o comando usa o instalador da versão do plugin que está na máquina.

# Agentic OS v2.3.3 (painel 1.3.2) — Validada em uso real

- **Status de validação (2026-12-13):** validada em operação real no Windows/Cursor com override natural registrando `manual → arquiteto (Fable 5.2)` e contabilizando `arquiteto` corretamente no painel `1.3.2`, mantendo a recepção em `Haiku 5.5 Extra high`.
- **Override direto no meio da frase sem `"agente"` (`decide.mjs`):** `parseOverride` agora também reconhece menções diretas inequívocas no meio da frase mesmo quando a palavra `agente` é omitida (ex.: `"realiza uma carga com o arquiteto, verificar falhas..."`, `"pelo arquiteto"`, `"rode no fable"`, `"com o profundo"`), sem causar falso positivo em prosa comum (`"com padrao de cores"`, `"com profundo cuidado"`).
- **Eliminação de `timeout 800ms` no `state_command` no Windows (`state-situacao.mjs` + `config.json`):** `collectSituacao` lê `.git/HEAD` diretamente (incluindo worktrees) sem abrir subprocesso `git rev-parse`, aumenta o timeout interno do `git status` para `800ms` e eleva `state_command.timeout_ms` para `1500ms`.

# Agentic OS v2.3.2 (painel 1.3.2)

- **Override natural com `"agente|subagente|modelo <tier>"` (`decide.mjs`):** `parseOverride` passa a reconhecer pedidos no início, meio ou fim da frase citando `agente`, `subagente` ou `modelo` (ex.: `"analise com o agente arquiteto..."`, `"usar o agente arquiteto"`, `"use o modelo fable"`), registrando diretamente o subagente correto no painel/log sem cair no Jev nem marcar em `profundo`.
- **`route.md`:** documenta o 4º tier opcional `supremo` (`arquiteto` / Fable 5.2) e os formatos de override.

# Agentic OS v2.3.1 (painel 1.3.2) — Validada em uso real

- **Status de validação (2026-12-13):** validada em produção real no Windows/Cursor com Jev consultando corretamente a API via fallback automático no registro de usuário, recepção em `Haiku 5.5` e os 4 tiers (`rapido`, `padrao`, `profundo`, `arquiteto`) operacionais no painel.
- **Leitura automática de `TYPESAFE_API_KEY` no Windows (`readEnvKey`):** quando o usuário define a chave via `setx` e o editor (Cursor/VS Code) ainda mantém o ambiente antigo do `explorer.exe`, `route.mjs`, `install-router.mjs` e `eval-jev.mjs` consultam `HKCU\Environment` / `HKLM` automaticamente (sem ler `.env` e respeitando overrides explícitos em `process.env`).
- **Painel `1.3.2`:** leitura dinâmica dos `tiers` de `.claude/router/config.json`, exibindo `arquiteto` (Fable 5.2) e qualquer tier extra nas decisões do dia sem lista fixa.

# Agentic OS v2.3.0 (painel 1.3.1)

- **4 tiers com `effort` + perfil opt-in Claude Max (`--claude-max`):** tiers padrão com `effort` no frontmatter dos agentes (`rapido`: Haiku 5.5 `xhigh`, `padrao`: Sonnet 5 `high`, `profundo`: Opus 5.5 `high`) e 4º tier superior **`arquiteto`** (`id: "supremo"`, Fable 5.2 `high`, alias `fable`) com proteção de cota (`fallback_tier` continua em `profundo`, coordenação padrão de `/orquestrar` permanece no Opus, piso `P ≥ 0.60`, `noul` `fronteira_critica > 0.75` e auto-resgate após falha do `profundo`).
- **Spec-Driven Development (SDD) contínuo em pasta dedicada `specs/`:** novo motor `spec-engine.mjs` + comandos `/agentic-os:spec` / `/spec` (`nova | lista | status | rodar`). O `/orquestrar` executa 100% da SPEC sem micro-paradas, sincroniza `- [x]` e `Status` direto no arquivo em `specs/`, publica status horário informativo e para 1 única vez antes de subir na `main`.
- **GitHub opcional (`github_habilitado`) + 1 cartão por SPEC (`card-create --spec`):** projetos sem GitHub (ou com `"github_habilitado": false`) operam em branch local; com GitHub ativo, cria 1 único cartão idempotente por SPEC conduzido em uma única atividade até `Em validação` / `merge pendente`.
- **Painel `1.3.1`:** preço atualizado do `fable-5-2` (`$8/$40`, cacheRead `$0.20`) e exibição da origem `orquestrar`.

# Agentic OS v2.2.1

- **Comandos globais na raiz do plugin (`commands/`):** `/agentic-os:orquestrar`, `/agentic-os:router-install` e `/agentic-os:router-stats` descobertos automaticamente pelo Claude Code em qualquer projeto após `claude plugin update`; `decide.mjs` reconhece `/agentic-os:orquestrar` e `orquestrar-estado.mjs` grava sempre no projeto atual (`process.cwd()`).

# Agentic OS v2.2.0

- **Comando `/orquestrar` (loop contínuo):** coordenador em `profundo` (Opus), delegação paralela segura para `rapido`/`padrao` com `arquivos_alvo` disjuntos, validação por critérios de aceite (máx. 3 tentativas), estado em `.agentic-os/orquestracao.json` e relatório de hora em hora.
- **7 melhorias no roteador Jev (28/28 — 100% no Golden Set online):** critérios corrigidos para pedidos somente leitura, 3 `noul` paralelos (`analise_arquitetura`, `risco_critico`, `multiarquivo_integracao`), `state.projeto` enxuto (`1200` chars com `stripBoilerplate` + `domain_summary` automático), `state-situacao.mjs` (git branch/dirty/change/loop ativo), override natural e `continuacao` ampliada, retry rápido em erros transitórios (`429`/`5xx`) e observabilidade via `/router-stats` (`stats.mjs`) + `eval-jev.mjs`.

# Agentic OS v2.1.0 (painel 1.3.0)

- **Governança Chat-First destravada (`modo_aprovacao: "chat"` como padrão):** elimina o deadlock onde o próprio dono do repo não conseguia aprovar PRs nem fazer merge via agente no GitHub. Toda aprovação passa a ser feita pelo chat, e o agente executa todo o ciclo registrando a aprovação literal do usuário (`Aprovado por <login> via chat em <data/hora> — "<frase>"`) no corpo do PR, no squash commit e na issue.
- **Fluxo limpo (`Backlog` → `A Fazer` → `merge pendente` → Chat → `Concluído`):** novas funcionalidades entram em `Backlog`; ao mover para `A Fazer`, o agente conduz branch, commits limpos, gate objetivo local (`rodarGateLocal`: testes + segredos + paridade), PR no padrão estruturado e move para `Em validação` reportando **`merge pendente`**. Com a frase literal de aprovação do usuário no chat, `card-merge --frase "..."` confere os 3 pontos (frase literal, commit atual e gate verde), faz squash na `main`, apaga a branch e — quando não há `deploy_prd` separado — move para `Concluído` e fecha a issue.
- **Etapas pesadas 100% opt-in:** Supervisor Opus (`supervisor_obrigatorio: false`), fila HOM (`deploy_hom`), PRD separado (`deploy_prd`) e review formal de 2ª conta (`modo_aprovacao: "github_review"`) só travam quando configurados na ficha.
- **Cartão como Atividade Macro + SPECs + Subatividades (execução silenciosa):** `card-inspect` e `card-start` leem automaticamente o corpo da issue e quaisquer SPECs vinculadas (`SPEC: ...`), extraem subatividades (`- [ ]`), inferem `feature`/`fix` sem perguntar e geram `TASK-<ID>` + `changes/<ID>-<desc>/{proposal,tasks}.md`. O agente executa todas as subatividades de todas as SPECs em sequência sem pausar, e `card-pr` bloqueia com `SUBATIVIDADES_PENDENTES` enquanto restar qualquer `[ ]` aberto em `tasks.md`, só retornando ao usuário ao concluir 100% (ou em `BLOQUEIO:` real).
- **Novo procedimento canônico `automation/procedures/git-pr-merge.md`:** incorpora regras de commits focados (sem `git add .`, sem `--amend` pós-revisão, sem `--no-verify`, `Co-Authored-By` real), template de PR, checagem dos 3 pontos no merge, `"merge pendente"` e Matriz de Autorizações completa.
- **Destravamento imediato em projetos existentes:** `/governanca-update --modo-chat --aplicar` migra a ficha para modo chat e atualiza a proteção da branch principal (`protecaoModoChat`) removendo exigência de review de 2ª conta e `enforce_admins`, preservando bloqueio de force-push/exclusão.

# Agentic OS v2.0.0 (painel 1.3.0)

- **Governança PRD (Parte 4b — `/cartao prd <ID>`):** fecha o ciclo pós-merge na `main`: exige `--confirmo-prd` (e `--migracao-autorizada` se houver `migracao_prd`), cria GitHub Deployment `prd`, grava log local fora do git em `.agentic-os/prd/<ID>.log`, move o cartão para `Concluído` e fecha a issue explicitamente (removido `Closes #ID` do squash de `card-merge`, substituído por `Ref #ID`).
- **Controle de Versões no GitHub (`#6` — `/versao verificar` e `/versao publicar`):** fecha `v1.0.0` somente quando todos os cartões do escopo estão em `Concluído` (`Backlog` ignorado por padrão) e sugere/publica novas versões SemVer (`fix/` → patch, `feature/` → minor, `--major`) com tag anotada e GitHub Release na principal após confirmação explícita.
- **Motor de Paridade (`#7` — `/paridade` e critério objetivo `B5`):** `scripts/paridade.mjs` + templates Node e Python (`template/paridade/`) para comparação oráculo (`casos.csv` + `config.json` → `diff.json` agrupado por tipo); regra emitida `paridade` para Cursor/Copilot/Claude e verificação automática `B5` no Supervisor.
- **Controle de Sprints no Project (`#8` — `/sprint`):** valida e preenche `Funcionalidade` (`"A definir"` + sugestões), `Camada` (5 valores fixos, bloqueia multi-camada sem quebra), `Tamanho` (`1/2/3/5/8`, bloqueia `8` na sprint e exige `Estimativa: X pontos, porque ...` no corpo da issue), `Iteração` (~30 pts/sprint, `Concluído` só recebe `Funcionalidade` + `Camada`), sempre exibindo tabela para aprovação (`--confirmo-sprint`). Suporte nativo a **5 colunas Scrum** ou **7 colunas**.
- **Execução autônoma em lote (`#9` — `/cartao tocar <ID1> [ID2 ...]`):** `card-queue` e `card-block` tocam 1 ou mais cartões do início ao fim até PR + Supervisor 10/10 (+ HOM automático no 1º elegível), registrando `BLOQUEIO:` em falhas sem travar os próximos cartões, parando uma vez só no final para validação e merge.
- **Comando `/governanca-update`:** atualiza `.agentic-os/bin/` e procedimentos da camada F preservando a ficha local.
- **Segurança, robustez e Painel `1.3.0`:**
  - JWT do GitHub App trocado via `fetch` + stdin (`scripts/governanca/http-sync.mjs`), nunca exposto em `argv`.
  - Escalonamento do roteador isolado por sessão (`--sessao`), rotação automática de `decisions.jsonl` acima de 2 MiB, `parseOverride` seguro contra regex/NFD e `runStateCommand` com limpeza síncrona de árvore de processos no timeout.
  - Compatibilidade Multi-Provedor + Roteador mantendo `CLAUDE.md` como ponteiro fino (`@.claude/router/CLAUDE.router.md`).
  - Painel `1.3.0`: cache de transcripts por `agent_id`, economia com Jev da sessão atual, `usd()` para negativos pequenos, bloco de Governança e alerta visual quando a chave do Jev falha.
- **Portabilidade Windows, CI e perfis extras:** `emit-rules.mjs`, `check-rules-sync.mjs`, `build-skill.mjs`, `check-skill-sync.mjs`, `check-versions.mjs`, `package.json` zero-deps, perfis `node-api` e `python-fastapi`, matriz Windows + Linux no CI e remoção do PDF grande do `main`.

# Agentic OS v1.12.0

- **Merge exigindo a assinatura (Parte 4a da governança):** `/cartao merge <ID>` integra o PR na principal só
  com a assinatura válida do commit atual. Relê as reviews no GitHub na hora (não confia no estado local),
  confere cartão em "Aprovado", PR aberto, último commit = commit assinado, checks e conflito.
- Squash com `--match-head-commit` e o bloco da assinatura na mensagem do commit (o TASK não muda: um commit
  novo descartaria a aprovação). Tipo chat exige um "sim" novo do usuário (`--confirmo-merge-chat`).
- Branch remota do cartão apagada (nunca a principal), issue fechada pelo `Closes #ID`, comentário na issue,
  cópia local volta à principal se limpa. O cartão fica em "Aprovado" (PRD vem na 4b). Efeitos idempotentes.
- Trava reescrita: `gh pr merge` só pelo `card-merge`. Guardrail 14. Conformidade F11. 7 erros novos
  (`CARTAO_FORA_DE_APROVADO`, `SEM_ASSINATURA`, `ASSINATURA_REPROVADA`, `CHECKS_PENDENTES`, `PR_CONFLITO`,
  `MERGE_RECUSADO`, `CONFIRMACAO_CHAT`).
- Limites: merge manual pela interface do GitHub continua possível em repo privado no plano gratuito; o merge
  após review real ainda não foi verificado no GitHub real (só GitHub simulado).

# Agentic OS v1.11.0

- **HOM e assinatura (Parte 3 da governança):** `/cartao hom <ID>` publica o commit revisado pelo Supervisor
  no HOM com os comandos da ficha (`deploy_hom`, `migracao_hom` só com o "sim", `testes_hom`, `url_hom`),
  um cartão por vez (fila por GitHub Deployments, furar só com "sim" + motivo), log local fora do git, cartão
  em "Em validação" e instruções ao analista no PR. `/cartao assinatura <ID>` **lê** a review do analista
  (Approve/Request changes, última por analista, do commit publicado, depois do deploy; conta do agente não
  vale): aprovado → assinatura no corpo do PR e cartão em "Aprovado"; reprovado → motivo no TASK e cartão em
  "Em andamento". Nada é commitado depois do deploy (não descarta a aprovação).
- Trava fixa: o plugin nunca escreve em reviews nem faz `pr review|merge|close`. Guardrail 12. Conformidade F9.
- Wizard: etapa HOM. Limite: em repo privado no plano gratuito o GitHub não obriga o merge a esperar a assinatura.
- **Identidade do agente:** `identidade_agente` na ficha — `token` (conta-robô, token em variável de ambiente) ou
  `app` (GitHub App; o plugin gera o token de 1 h com a chave privada, sem dependências). PRs e pushes saem como o
  agente, e o dono do projeto pode ser o analista. Token só em memória; nunca em ficha, log ou `.git/config`.
- Sem identidade separada, `card-hom` e `card-sign` param com `IDENTIDADE_IGUAL_ANALISTA`. Opt-in
  `aprovacao_pelo_chat`: `card-sign <ID> --pelo-chat` registra a declaração do usuário como "chat, sem prova do
  GitHub" (review no PR vence: `JA_HA_REVIEW`). Guardrail 13. Conformidade F10. `detect` mostra agente × analistas.
- Atualizando de 1.10: ficha antiga = `modo: nenhuma`; nada muda até configurar.
- Limite: a identidade do agente tem só testes automáticos (GitHub simulado); ainda não foi verificada contra o GitHub real.

# Agentic OS v1.10.0

- **Supervisor (Parte 2 da governança):** `/cartao revisar <ID>` — subagente `supervisor` independente
  (Opus fixo, sem edição) julga os critérios do cartão com prova; o script mede testes, segredos, branch e
  TASK e calcula a nota ⌊10 × atendidos ÷ total⌋ (sem prova = não atendido). Até 2 correções automáticas;
  na 3ª nota abaixo de 10 o usuário decide: seguir (⚠️ no PR) ou nova análise. Nota presa ao commit:
  `/cartao pr` só abre PR com nota 10 ou liberação gravada. Subcomandos `review-check|record|decide`.
  PR já aberto tem o corpo atualizado (`gh pr edit`); o corpo vai por arquivo (`--body-file`).
- `review-check` recusa árvore suja ou arquivo não rastreado e não ignorado (artefatos de teste vão no
  `.gitignore`). Limite do detector de segredos: senha sem aspas só com letras não é detectada.
- Wizard: comando de testes na ficha (`comando_testes`) e aviso de custo do Supervisor.
- Conformidade: F7–F8. Guardrail 11.

# Agentic OS v1.9.0

- **Wizard de configuração:** `/agentic-os` configura tudo em etapas (uma pergunta por tela, opções com
  recomendação, Voltar/Pular, retomada após queda). Avisos de custo na etapa 2. Ver `skills/agentic-os/wizard.md`.
- **Camada F — Governança GitHub (opt-in):** ficha `.agentic-os/governanca.json`; `/cartao <ID>` cria a
  branch `feature|fix/{ID}-{desc}` e `docs/tasks/TASK-{ID}-{desc}.md`; `/cartao pr <ID>` abre PR ligado;
  `main` protegida com revisão obrigatória do analista (CODEOWNERS), Environments `hom`/`prd`.
  Script `scripts/github-setup.mjs` (detect/apply/card-start/card-pr, `--dry-run`, JSON) e instalador
  `scripts/install-governanca.mjs`. Travas fixas: sem push/merge na principal, sem aprovar PR, proteção
  só endurece. CI `governanca-check`. Docs: `docs/GOVERNANCA.md`.
- Conformidade: itens F1–F6.

# Agentic OS v1.8.7 (painel 1.2.1)

**Painel igual em todos os projetos.** Antes, num projeto sem o roteador o painel mostrava só o consumo e os
botões. Agora mostra sempre as mesmas seções, como no projeto com roteador:

- Consumo desta sessão, Economia nesta sessão, Decisões de hoje e os botões `/status`, `/wrapup` e `/handoff`.
- Sem o roteador, Decisões de hoje mostra 0 e avisa "Roteador de modelos não instalado neste projeto".
- A economia conta qualquer subagente que terminar, com ou sem roteador.
- `/handoff` aparece em todo projeto (usa a skill quando o projeto não tem o comando).

Atualizar: `claude plugin marketplace update agentic-os` e `claude plugin update agentic-os-painel@agentic-os`.

---

# Agentic OS v1.8.6 (painel 1.2.0)

**Correção do painel: a economia não aparecia.** Os subagentes rodam em segundo plano, e o resultado da
ferramenta Agent volta `async_launched`, sem consumo. A seção "Economia nesta sessão" ficava em "Nenhum
subagente concluído".

- O painel agora guarda o registro de cada subagente no evento `classic.SubagentStop` e soma o consumo real
  ao desenhar, cobrindo primeiro e segundo plano.
- A soma não é feita no próprio evento, porque ali a última resposta ainda não foi gravada por inteiro.
- Cada resposta conta uma vez: o registro repete a mesma resposta em várias linhas com o mesmo `id`.
- Registro ilegível (ausente ou acima de 4 MiB) fica fora da conta e o painel avisa, sem inventar valor.
- Testado com subagente real em segundo plano: o valor do painel bateu com uma conta independente em 3/3 rodadas.

Atualizar: `claude plugin marketplace update agentic-os` e `claude plugin update agentic-os-painel@agentic-os`.

---

# Agentic OS v1.8.5

**Correção: pedidos do humano tratados como aviso interno.** Com a extensão do Chrome conectada ou com lembretes
do sistema, o Claude Code coloca blocos `<browser_instruction>` e `<system-reminder>` antes do texto da pessoa,
na mesma mensagem. O filtro de envelopes olhava só o início e descartava o pedido: o Jev não era chamado e
valia o nível da tarefa anterior.

- Novo `extractPedido()` em `decide.mjs`: remove os blocos fechados do início e analisa o que sobra. Sobrou
  texto = pedido da pessoa (Jev, override `nivel:` e `/comandos` valem normalmente). Não sobrou nada = envelope.
- O registro e o Jev recebem só o texto da pessoa, sem o bloco.
- Testado com 333 mensagens reais (18 pedidos recuperados, nenhum aviso virou pedido) e com o Jev real pelo
  gancho global.

Atualizar: `claude plugin marketplace update agentic-os`, `claude plugin update agentic-os@agentic-os` e
`/router-update` nos projetos com roteador.

---

# Agentic OS v1.8.4

**Correção: roteador rodando duas vezes por mensagem.** Em máquinas com um gancho global de usuário que já
executa o `route.mjs` do projeto, o gancho do instalador
somava uma segunda execução: cada decisão ia duas vezes para o registro e o painel, e o Jev seria chamado em dobro.

- `scripts/install-router.mjs` procura esse gancho em `~/.claude/settings.json` e `settings.local.json`. Se
  existir, não adiciona o do projeto e, se ele já estiver lá, remove (preservando ganchos alheios).
- Sem gancho global, nada muda: o projeto recebe o próprio gancho, como antes.
- Testes isolados dos settings reais do usuário (`~/.claude`).

Atualizar: `claude plugin marketplace update agentic-os`, `claude plugin update agentic-os@agentic-os` e
`/router-update` nos projetos com roteador.

---

# Agentic OS v1.8.3

**Correção de versionamento.** As releases v1.8.1 e v1.8.2 mudaram só o painel, e o manifesto do plugin
`agentic-os` continuou em `1.8.0`. Como `claude plugin update` compara a versão do manifesto, e não a tag do
GitHub, os projetos diziam "já está na última versão" e mostravam 1.8.0. Agora a tag da release e os
manifestos (`.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.codex-plugin/plugin.json`)
batem: **agentic-os 1.8.3**, painel 1.1.0. Sem mudança de funcionalidade em relação à v1.8.2.

Atualizar: `claude plugin marketplace update agentic-os` e `claude plugin update agentic-os@agentic-os`
(com `--scope project` nos projetos que têm instalação própria).

---

# Agentic OS v1.8.2 (painel 1.1.0)

**Consumo da sessão sempre visível no painel.** Antes, sem o roteador instalado, o painel mostrava só os
botões. Agora a primeira seção, **Consumo desta sessão**, aparece em qualquer projeto:

- **US$ gastos**: o mesmo total do `/cost` (`$.session.usage().cost.usd`).
- **Contexto usado**: % da janela de contexto em uso.
- Atualiza sozinho pelo evento `session.measure`, sem polling. A economia por subagente continua
  aparecendo quando o roteador está ativo.

Atualizar: `claude plugin marketplace update agentic-os` e `claude plugin update agentic-os-painel@agentic-os`.

---

# Agentic OS v1.8.1 (painel 1.0.1)

**Correção do painel:** ao iniciar uma sessão no VS Code ou no Desktop, a tela pode ainda não estar
conectada, e o painel registrava `ui.open: no-surface` no chat. Agora ele só abre quando há tela
conectada e, se ainda não houver, abre no evento `session.attach`. O núcleo `agentic-os` não mudou (1.8.0).

Atualizar: `claude plugin marketplace update agentic-os` e `claude plugin update agentic-os-painel@agentic-os`.

---

# Agentic OS v1.8.0

**Painel na tela (plugin opcional `agentic-os-painel` 1.0.0).** Um painel fixo ao lado do chat do
Claude Code mostra quanto o roteador está economizando e dá atalhos para os comandos do dia a dia.

- **Economia nesta sessão** — cada subagente informa ao terminar `usage` + modelo; o painel calcula o gasto
  real e o "se tudo fosse Opus" (Opus 5.5) e mostra a diferença em US$ e %, menos o custo estimado do Jev.
- **Decisões de hoje** — contagem por subagente e a última decisão, lidas de `.claude/router/decisions.jsonl`
  (envelopes do harness não contam).
- **Botões `/status`, `/wrapup`, `/handoff`** — usam o comando próprio do projeto ou, se não houver, a skill do
  plugin (`/agentic-os:agentic-os /status`); `/handoff` só em projetos multi-provedor.
- Seguro: falha do painel nunca bloqueia o subagente (`.catch` no hook). Funciona no VS Code, Desktop e
  terminal largo. Testes: `claude plugin test plugins/agentic-os-painel` (4/4).
- Marketplace passa a listar dois plugins: `agentic-os` (núcleo) e `agentic-os-painel` (opcional).

**Instalar o painel:** `claude plugin install agentic-os-painel@agentic-os` e reiniciar o Claude Code (`/painel` reabre).
Estimativa de custo com preços de tabela (`PRICES` no plugin); custo da recepção (Haiku) não incluído.

---

# Agentic OS v1.7.3

**Aviso logo no início: sem a chave do Jev, tudo vai para o Opus.** O usuário passa a saber disso
**antes** de configurar, e não só depois que o custo aparece.

- **Skill**: a Fase de descoberta ganha a pergunta 5 ("Quer o Roteador de Modelos?"), que vem com o
  aviso obrigatório "sem a chave, todos os pedidos vão para o Opus" e três opções: configurar a chave
  agora, instalar com `fallback_sem_chave: "intermediario"` (Sonnet) ou não instalar. O aviso também
  aparece na confirmação do Modo A e na seção do roteador.
- **Instalador**: sem a chave no ambiente, a **primeira coisa** impressa, antes de alterar qualquer
  arquivo e também no `--dry-run`, é um quadro de ATENÇÃO dizendo para onde os pedidos vão, com o link
  da chave e a alternativa do Sonnet.
- **Docs**: aviso em destaque no topo do `ROUTER.md`, no passo de instalação do guia completo e no README.

---

# Agentic OS v1.7.2

**Cada pessoa usa a própria chave do Jev, e fica sabendo quando ela falta.** O plugin nunca trouxe
chave; agora quem instala é guiado a configurar a sua e não paga Opus em silêncio por esquecer.

- **Aviso na conversa** — chave ausente ou recusada (HTTP 401/403): uma vez por sessão aparece
  "⚠️ Roteador de modelos: … não definida / recusada — os pedidos estão indo para profundo (Opus)",
  com o link https://console.typesafe.ai/keys e o comando `setx`/`export`. Falha passageira
  (timeout, 429/529, 5xx) não gera aviso. O log marca `aviso_chave`.
- **Instalador testa a chave** com uma chamada mínima ao Jev: `OK`, `RECUSADA` ou "não definida",
  com o passo a passo e o link. `--no-key-check` desliga o teste.
- **`fallback_sem_chave`** (opcional, ex.: `"intermediario"`) — destino só para problema de chave;
  falha passageira continua no `fallback_tier`. Sem a chave definida = comportamento anterior (Opus).
- Docs: seção "Chave do Jev" no `ROUTER.md`, guia completo e `SKILL.md` com o link de onde obter a chave.

**Atualizar:** `/router-update` traz o aviso e o teste; nada muda para quem já tem chave válida.

---

# Agentic OS v1.7.1

**Ajuste de calibração do Roteador** a partir do primeiro teste com o Jev real (11 pedidos de um
projeto Next.js de barbearia, ~300–490 ms por chamada).

- `agent_criteria.rapido` passa a cobrir **perguntas só de leitura** (explicar, localizar, resumir),
  mesmo quando o assunto é autenticação, dados ou segurança. Antes, "o que faz o middleware.ts?"
  ia para o `profundo` (Opus); agora vai para o `rapido` (Haiku).
- Exclusões explícitas: `rapido` não faz **alteração** em dados/autenticação nem investigação de bug;
  `profundo` não recebe perguntas só de leitura.
- Resultado no teste real: 11/11 no subagente esperado (leitura → rapido; tela/campo novo → padrao;
  concorrência, migração de auth e correção de login → profundo; "sim, pode seguir" → continuação).

**Atualizar:** projetos existentes **não** recebem o critério novo automaticamente, porque o
`/router-update` preserva o `agent_criteria` local. Para aplicar, copie o bloco `agent_criteria.rapido`
e `profundo.exclusoes` do template para o `.claude/router/config.json` do projeto.

---

# Agentic OS v1.7.0

**Jev mais barato e previsível, no padrão TypeSafe.** O Roteador de Modelos ganha instrução, política e
montagem de estado **configuráveis**: pergunta neutra, decisão por `probabilities` no código, regras antes
do Jev e `state` enxuto e estruturado. Base: análise do piloto (23 decisões, 61% no Opus, nenhuma no Haiku)
e as boas práticas da skill oficial TypeSafe.

## Novidades (todas opcionais — sem as chaves, comportamento = v1.6.0)

- **`instructions_choice`** (string | objeto | array) — default para projetos novos: "Qual é o **menor**
  executor que faz bem o `pedido`?", sem "na dúvida, prefira o mais capaz".
- **`agent_criteria`** aceita, por agente, string **ou** `{definicao, exemplos[], exclusoes[]}` (vai como objeto).
- **`policy`** — `{"type":"confianca"}` (legado) ou `{"type":"probabilidades","subir_se_prob_acima":{"padrao":0.5,"profundo":0.35}}`:
  argmax das probabilidades; sobe só se P(tier + acima) ≥ limiar. Dúvida rapido×padrao vai para padrao, não para o Opus.
- **`rules`** `[{nome, match, tier}]` — regex no pedido **antes** do Jev (sem chamada HTTP; origem `regra:<nome>`).
- **`continuacao`** `{match, max_chars}` — "sim", "pode seguir", "opção 2" herdam o tier anterior sem chamar o Jev.
- **`extra_questions`** + **`escalate_on`** — perguntas Noul/Choice/Score do domínio na mesma chamada;
  Noul acima do limiar eleva o piso (`tier_minimo`). **`risk_question: false`** remove a pergunta `risco`.
- **State estruturado** — `{pedido, anterior, dominio, projeto, situacao}`: `domain_summary`,
  `state_project_summary_max_chars` (0 = não envia o resumo) e `state_command` `{cmd, timeout_ms}` (stdout
  JSON → `situacao`; falha/timeout nunca bloqueia, vai para `state_command_falhou`).
- **`bypass_patterns`** (ligado por padrão, seguro) — envelopes do harness (`<agent-message`,
  `<task-notification`, `<system-reminder`, `[SYSTEM NOTIFICATION`…) não chamam o Jev: mantêm o tier da
  tarefa da sessão e logam `origem: envelope`. No piloto eram 9 de 23 decisões (3 no Opus).
- Log ganha `politica`, `probabilidades`, `extras`; statusline mostra `regra:<nome>`, `continua` e `envelope`.
- Testes: retrocompatibilidade com config v1.6, política por probabilidades, rules, continuação,
  escalate_on, state_command (ok/timeout/JSON inválido) e critérios objeto.

## Atualizar

`/router-update` **não muda o comportamento** para pedidos do humano (só `bypass_patterns` vale por padrão, e
apenas para envelopes do harness): o `config.json` local é preservado e as chaves da v1.7 não
são acrescentadas (o instalador só lista as disponíveis). Ative-as uma a uma no `config.json` — ver
`docs/ROUTER.md` → "Configuração v1.7.0". Projetos novos já nascem com os defaults da v1.7.

---

# Agentic OS v1.6.0

**O Jev escolhe o subagente.** No Roteador de Modelos, o Jev deixa de só classificar e passa a
**decidir quem executa** (`rapido` / `padrao` / `profundo`), pesando complexidade e risco juntos.

## Novidades

- **`decision_mode: "jev"` (novo padrão)** — pergunta única ao Jev: "qual executor deve fazer o
  pedido?", com a descrição de cada subagente em `agent_criteria` (editável no `config.json`).
- **Rede de segurança mantida** — confiança < 0,60 sobe um nível; Jev indisponível → `profundo`.
- **Contexto da conversa** (`context_previous: true`) — o Jev recebe o início do pedido anterior da
  sessão e o subagente usado. Respostas curtas ("sim", "pode seguir") continuam no nível da tarefa.
- Statusline: `roteador: jev 0.92 → profundo (Opus)` / `roteador: jev rapido 0.55 ↑ padrao (Sonnet)`.
- **Modo antigo preservado**: `decision_mode: "regras"` (classe + limiares de risco/confiança).

## Atualizar

Projetos com o roteador: atualizar o plugin e rodar `/router-update`. O `config.json` local é
preservado e ganha as chaves novas — **o modo passa a `jev`**. Para manter o comportamento da v1.5.0,
defina `"decision_mode": "regras"`.

---

# Agentic OS v1.5.0

**Roteador de Modelos (opt-in, Claude Code).** Cada pedido é classificado pelo **Jev** (TypeSafe)
antes de o modelo lê-lo e vai para o subagente do tamanho certo; a sessão principal (Haiku) vira
recepção que só delega e resume. Compatível com v1.4.0 — nada muda em projetos que não instalarem.

## Novidades

- **`template/E-roteador/`** — hook `UserPromptSubmit` (`route.mjs`) faz 1 chamada ao Jev com 2
  perguntas (nível `choice` + risco `noul`); **a decisão fica no código** (`decide.mjs`):
  simples→`rapido` (Haiku), rotina→`padrao` (Sonnet), difícil→`profundo` (Opus); risco > 0,70 e
  confiança < 0,60 sobem um nível cada (teto: avançado). Falha do Jev → `profundo`.
- **3 subagentes de uma só fonte** — `agent-body.md` + `tiers` do `config.json` →
  `emit-agents.mjs`; gate `scripts/check-agents-sync.sh` + workflow `router-check` (D5).
- **Controle do usuário** — `nivel:basico|intermediario|avancado <pedido>` força o tier;
  `!` (modo bash) e `/comandos` passam sem roteamento.
- **Escalonamento com limite** — subagente devolve `status: escalar`; `log-escalation.mjs` devolve o
  próximo tier ou `LIMITE` (`max_escalations`, padrão 1).
- **Registro e visibilidade** — `.claude/router/decisions.jsonl` (horário, prévia + hash, classe,
  confiança, risco, tier, justificativa, tempo do Jev, erro) e statusline
  `roteador: dificil, 0.91, profundo (Opus)` encadeada com a statusline global.
- **Instalador idempotente** — `scripts/install-router.mjs <projeto> [--dry-run]`: merge de settings
  sem apagar hooks/permissões, preserva `config.json` e log locais, bloco no `CLAUDE.md` entre
  marcadores. Atualização nos projetos: `/router-update`.
- **Agnóstico de projeto** — o contexto enviado ao Jev vem do cérebro do próprio projeto
  (AGENTS.md / CLAUDE.md / context/), nunca do código do roteador.
- Docs: `docs/ROUTER.md`; seção nova no `SKILL.md`; testes em `scripts/tests/router.test.mjs`.

## Atualizar projetos que usam o plugin

```bash
claude plugin marketplace update agentic-os
claude plugin update agentic-os@agentic-os
# só em projetos com o roteador instalado:
/router-update
```

---

# Agentic OS v1.4.0

**Hardening do handoff multi-agente + Orquestração com fronteira de aprovação.** O handoff deixa de
ser só convenção narrativa e ganha regras anti-drift verificáveis, orçamentos rígidos de tokens e
um **humano como orquestrador final**. Compatível com v1.3.2.

## Novidades

- **Orquestração (fronteira de aprovação)** — o humano é o orquestrador final: uma IA de
  coordenação propõe **lotes de 3–5 tarefas**; executores só trabalham até o `Limite aprovado`;
  o limite **só avança com aprovação humana registrada no handoff**. Revisão de lote via
  `git diff <âncora>..HEAD`. Ativa quando o handoff traz a secção `## Orquestração`
  (template D já a inclui; sem a secção = modo livre, comportamento anterior).
- **Estado dinâmico único (D6)** — sessão/cursor/próximo passo vivem **só** em `memory/handoff.md`;
  o cérebro guarda apenas estado estático (fase). Zero dupla escrita, zero dupla leitura.
- **Âncora git** — cada tarefa fechada grava `commit <sha>` no handoff; "o que aconteceu" deriva do
  git, não de prosa. Narrativa encolhe e a retoma fica exata.
- **Orçamentos rígidos** — concisão vira gate de auditoria: handoff **≤ 20 linhas**, cérebro
  canônico **≤ 150**, wrappers **≤ 6**. Narrativa = 1 linha por campo, substituir nunca acumular.
- **Validação no arranque** — o próprio header do handoff instrui a IA que chega a validar
  coerência com `tasks.md` (e com o `Limite aprovado`); conflito → parar e perguntar.
  Custo zero no cérebro (instrução co-localizada com o dado).
- **Novas regras verificáveis** — anti-drift **D6** (estado dinâmico único) e **D7** (fronteira só
  com gate humano); item **M8** (Orquestração bem formada); **M5** reforçado (teto + header de
  validação). Auditoria A/B passa a exigir `D1–D7` e orçamentos.
- **Verificação de ponteiros (CI)** — `scripts/check-pointers.sh` + workflow `pointer-check`:
  todo ponteiro (`CLAUDE.md`/`GEMINI.md`) importa o canônico e o canônico nunca está vazio
  (fecha o risco de ponteiro falhar silenciosamente). `providers/registry.md` ganha estado
  "verificado" por provedor.
- **Correção: colisão de mesma hora** — Stop hook e `/wrapup` passam a usar `HHMM` no nome do
  arquivo de sessão (duas sessões na mesma hora já não se sobrescrevem). Aplicado aos 4 templates
  e às variantes `sh`/PowerShell do skill.
- **README** — tabela de comandos atualizada (`/conform`, `/handoff`, `/structure` faltavam).

## Impacto em tokens (por sessão)

| Peça | Antes | Agora |
|------|-------|-------|
| Cérebro (template D) | estado dinâmico duplicado | só estático + ponteiro para handoff |
| Handoff | narrativa livre acumulável | ≤ 20 linhas, schema fixo, substitui |
| Revisão de lotes | releitura de contexto | `git diff` desde a âncora |

Nenhuma melhoria aumenta o custo por sessão; P1 (estado único) e P4 (âncora) reduzem.

---

# Agentic OS v1.3.2

Release de **feature**: introduz o **Motor de Estrutura da Aplicação** — o Agentic OS deixa de
organizar só o cérebro do agente e passa a definir, montar e **auditar a estrutura do código-fonte**,
de forma multi-stack e multi-agent, com a mesma disciplina verificável (spec + loop A/B) já usada no
resto do sistema. Compatível com v1.3.1.

## Novidades

- **Motor de Estrutura + `/structure`** — monta (projeto novo) e audita (existente) a estrutura da
  aplicação. Procedimento provider-neutro em `automation/procedures/structure.md`; comando em todos os
  templates.
- **Perfis de estrutura** (`structure-profiles/`) — `next-app` (App Router, colocação híbrida C:
  `_components/_actions/_data-access` por rota + compartilhado promovido) e `generico` (fallback por
  feature). Cada perfil: `blueprint.md` + `rules/` como fonte única provider-neutra.
- **Regra única → todos os agentes** — `scripts/emit-rules.sh` transpila as regras com escopo por glob
  para o formato nativo de cada agente: Cursor (`.cursor/rules/*.mdc`) e Copilot
  (`.github/instructions/*.instructions.md`). Cérebro sempre-ativo no `AGENTS.md` (lido nativamente por
  Cursor, Copilot, Codex/ChatGPT e Gemini). Zero duplicação.
- **Estrutura verificável** — `docs/STRUCTURE-SPEC.md` define regras checáveis S1–S7 + anti-drift
  DS1–DS2, integradas ao loop A/B. S5 (server-first) é WARN, não bloqueia.
- **Brownfield seguro** — `docs/STRUCTURE-MIGRATION.md` define a escada de 4 tiers. Projeto implantado =
  **Tier 0** por padrão (só convenções + `AGENTS.md`, código intocado). Migração real é opt-in, por
  módulo, reference-safe, com **gate de build** (rollback se build/testes falharem).
- **Anti-drift das regras** — `scripts/check-rules-sync.sh` + CI (`.github/workflows/rules-sync.yml`)
  garantem que o emitido nunca divirja da fonte (DS1).

## Alvos multi-agent
Cursor · VSCode-Copilot · Copilot CLI · Claude Code · ChatGPT/Codex · Gemini — todos sobre `AGENTS.md`
como cérebro comum.

---

# Agentic OS v1.3.1

Release de **manutenção/consistência**: fecha lacunas entre o que a documentação promete e o que os
templates entregam, e torna o hook de sessão cross-platform. Sem mudança de comportamento do núcleo —
compatível com v1.3.0.

## Correções

- **`/conform` em todos os templates** — o comando `/conform` e o procedimento provider-neutro
  `automation/procedures/conform.md` passam a existir também em `A-generico`, `B-saas-n8n` e
  `C-claude-integrado` (antes só em `D-multi-provedor`). Agora qualquer projeto scaffoldado roda o
  loop de conformidade A/B como a doc descreve, inclusive no caminho role-switch de Codex/Gemini.
  A skill também cria `/conform` em projetos novos (MODO B) e ao adaptar existentes (MODO A).
- **Stop hook cross-platform** — o hook de fim de sessão deixa de ser PowerShell hardcoded. Padrão
  agora é um comando POSIX `sh` portátil (macOS, Linux e Windows via Git Bash), usando
  `$CLAUDE_PROJECT_DIR`. A variante PowerShell nativa continua documentada no `SKILL.md` para Windows
  sem shell POSIX. Aplicado aos 4 templates.
- **`agentic-os.skill` sincronizado** — o artefato empacotado para Codex estava com o `SKILL.md`
  antigo (drift, ironicamente contra a própria regra D5). Agora é regenerado a partir da fonte única
  `skills/agentic-os/SKILL.md` via `scripts/build-skill.sh`, e um `scripts/check-skill-sync.sh` +
  workflow CI (`.github/workflows/skill-sync.yml`) impedem que volte a divergir.

---

# Agentic OS v1.3.0

Loop de **Conformidade auto-corretivo (Agente A/B)** — o skill deixa de só descrever o padrão e
passa a **verificar e corrigir** até o projeto ficar exatamente no padrão desenhado, sendo
**exigente sobretudo em projetos novos**.

## Novidades

- **Loop A/B** — Agente A audita (read-only) → gate humano → Agente B aplica só o aprovado → A
  re-audita, até PASS (máx. 3 ciclos, depois escala). Spec: [`docs/CONFORMANCE-LOOP.md`](docs/CONFORMANCE-LOOP.md).
- **`docs/CONFORMANCE-SPEC.md`** — o "padrão desenhado" tornado **verificável**: camadas base
  (B1–B6), multi-provedor (M1–M7) e **regras anti-drift invioláveis** (D1–D5), incl. proibir
  `commands/` na raiz duplicando `.claude/commands/` + `procedures/`.
- **Gate duro no MODO B** — o skill não declara sucesso sem re-auditoria `PASS` completa.
- **Híbrido/portável** — no Claude Code, A e B são subagentes reais (Task/Agent); em Codex/Gemini,
  um só agente faz role-switch A→B→A seguindo `automation/procedures/conform.md`.
- **Novo comando `/conform`** — wrapper fino sobre o procedimento provider-neutro (sem argumento =
  só auditar/dry-run).
- **`evaluation.json`** — novo gate `agentic_os_conformance` + schema `conformance_audit`.

Compatível com v1.2.0 — a estrutura e o workflow multi-provedor mantêm-se; isto acrescenta a
camada de verificação.

---

# Agentic OS v1.2.0

Camada opt-in **Multi-Provedor** — várias IAs (Claude, Codex, Gemini, GLM, DeepSeek…)
trabalham sincronizadas sobre o mesmo cérebro. Quando uma para, a próxima continua exatamente
do mesmo ponto, **sem drift** ("sem delírio").

## Novidades

- **Fonte única + ponteiros** — um só arquivo cérebro é canônico (`AGENTS.md` em projetos novos); `CLAUDE.md`/`GEMINI.md` são ponteiros `@import`. Zero duplicação = zero drift.
- **Handoff** (`memory/handoff.md`) — estado vivo que a próxima IA lê para retomar. O cursor (próxima tarefa) é derivado da primeira `[ ]` em `tasks.md`; gravado incremental ao fechar cada tarefa (à prova de crash, sobrevive a sessão morta sem `/wrapup`).
- **Procedimentos provider-neutros** — `automation/procedures/{propose,worker,wrapup,status,handoff}.md` são a fonte única da lógica; `.claude/commands/` são wrappers finos. Codex/Gemini pedem em linguagem natural e leem o procedimento.
- **`providers/registry.md`** — que arquivo cada IA lê + suporte a import + limitações; isola fatos por provedor.
- **Novo template `D-multi-provedor/`** — exemplo completo pronto a copiar.
- **Skill atualizada** — detecta o cérebro em projetos existentes (regra de precedência), cria ponteiros em falta e adiciona a camada **sem tocar** nos comandos existentes.
- **Novo comando `/handoff`** — ler/gravar o estado vivo.

Tudo opt-in. Projetos single-IA (templates A/B/C) ficam inalterados.

Detalhes: [`docs/MULTI-PROVIDER.md`](docs/MULTI-PROVIDER.md).

---

# Agentic OS v1.1.0

Suporte opcional a **módulos / domínios** — organize o conhecimento por módulo de código
em projetos grandes, sem quebrar o modo flat (projetos pequenos continuam simples).

## Novidades

- **`context/<modulo>/`** — uma subpasta por módulo (ex: `auth/`, `folha-pagamento/`, `bem-estar/`) + `_global.md` para o que é compartilhado.
- **Mudanças prefixadas** — `changes/<modulo>-<feature>/` com o campo `## Módulo: <nome>` na proposal.
- **`/propose` detecta projeto modular** — se `context/` tem subpastas, pergunta o módulo e prefixa o nome da mudança.
- **Delta por módulo no `/wrapup`** — as sugestões de atualização miram só `context/<modulo>/` do módulo da mudança (economiza tokens, isola conhecimento).
- **Detecção flat vs modular** — automática, pela presença de subpastas em `context/`. Sem subpastas = comportamento atual, inalterado.

Tudo opt-in. Migração de projeto flat → modular é feita com segurança via `/propose reorganize-context-modular` (nunca deleta, usa quarentena + MOVES.md para rollback).

Detalhes: [`docs/CHANGE-WORKFLOW.md`](docs/CHANGE-WORKFLOW.md) → seção "Módulos / Domínios".

---

# Agentic OS v1.0.0

Primeiro release do plugin **Agentic OS** para Claude Code — metodologia de organização
de arquivos que permite a um agente IA operar com autonomia entre sessões: elimina cold
start, otimiza tokens e constrói memória persistente.

## Instalação

```
/plugin marketplace add rasecagapito/agenticOS
/plugin install agentic-os@agentic-os
```

Reiniciar o Claude Code após instalar.

> Plugins do Claude Code instalam via `/plugin`, **não** via `npm install`.

## Inclui

- **Skill `agentic-os`** — monta (projeto novo) ou adapta (projeto existente) ao padrão Agentic OS
- **3 templates**:
  - `A-generico` — conteúdo/marketing (workers: roteirista, pesquisador, analista)
  - `B-saas-n8n` — SaaS + automações n8n (workers: developer, workflow-designer, arquiteto, qa)
  - `C-claude-integrado` — SaaS integrado com Claude Code Superpowers
- **As 5 camadas**: Identity (`CLAUDE.md`) · Knowledge (`context/`) · Memory (`memory/`) · Workers (`workers/`) · Automation (`automation/`)
- **Change workflow**: `/propose` → `/worker` → `/wrapup`
  - cada mudança = pasta `changes/<nome>/` com proposal + tasks + design
  - delta semi-automático em `context/` (`+` adicionar · `~` modificar · `-` remover), humano confirma
  - ponte brainstorming → artefatos
- **Reorganização brownfield segura** (`/propose reorganize-<alvo>`): scan read-only → plano → aprovação → mover. Nunca deleta (quarentena), verifica referências, dry-run por padrão.
- **Docs**: [`docs/CHANGE-WORKFLOW.md`](docs/CHANGE-WORKFLOW.md) — ciclo completo com exemplo `add-dark-mode`

## Comandos

| Comando | Ação |
|---------|------|
| `/propose <nome>` | Criar mudança estruturada |
| `/worker [nome]` | Ativar especialista (executa a mudança ativa) |
| `/wrapup` | Arquivar mudança + atualizar `context/` (delta) + memória |
| `/status` | Estado atual do projeto |
