# Confirmação dos modelos no início da conversa (design)

Data: 2026-12-22. Status: desenho aprovado, implementação não iniciada.
Versões alvo: **2.3.5** (correções da seção 8) e **2.4.0** (a função). Linhas citadas conforme a v2.3.4.

## 1. Resumo

**O que muda para o usuário**

1. Na primeira mensagem de cada conversa, antes de começar o trabalho, aparece uma única pergunta com os quatro agentes e o modelo de cada um: manter, trocar só nesta conversa, ou trocar e salvar.
2. **Manter** segue na hora com o pedido original. Nenhum comando roda e não há outra pergunta.
3. **Trocar** abre uma segunda tela, com uma pergunta por agente (Haiku, Sonnet, Opus, Fable). Depois o pedido original continua, sem precisar repetir.
4. A qualquer momento: comando `/router-modelos` ou frases como "trocar o profundo para sonnet".
5. O arquiteto aparece sempre. Sem o perfil Claude Max, aparece como "desligado".

**Como funciona por dentro**

O gancho que já existe (`route.mjs`, em `UserPromptSubmit`) percebe a primeira mensagem humana da conversa e acrescenta o pedido de confirmação ao bloco ROTEADOR. Ele guarda a escolha em um arquivo por conversa e, nas mensagens seguintes, manda o modelo trocado na delegação. **Não há gancho novo nem mudança em settings**, então funciona também com gancho global e com instalação na pasta do usuário.

**Limite principal**

O gancho pede; quem mostra a pergunta e passa o modelo é a sessão principal (Haiku). O roteador já tem hoje a mesma dependência para delegar (`docs/ROUTER.md:232-233`). Precisa ser validado em uso real antes da release.

**Decisões principais** (seção 9): "salvar" vale para o projeto; a pergunta vem ligada em instalações novas e desligada nas existentes, até ser ligada em cada projeto ou de uma vez com uma variável de ambiente.

## 2. A pergunta, exatamente

### Tela 1 (sempre)

Título: `Modelos`

> Modelos dos agentes nesta conversa: Rápido = Haiku · Padrão = Sonnet · Profundo = Opus · Arquiteto = desligado. Quer manter?

| Opção | Descrição |
|---|---|
| **Manter (recomendado)** | Começa agora com os modelos acima. |
| **Trocar só nesta conversa** | Você escolhe o modelo de cada agente. O padrão do projeto não muda. |
| **Trocar e salvar como padrão** | Você escolhe, e a escolha passa a valer para as próximas conversas deste projeto. |

Com o perfil Claude Max ligado, o trecho final vira `Arquiteto = Fable`.

### Tela 2 (só se for trocar)

Uma chamada, uma pergunta por agente ligado. O modelo atual vem primeiro, com "(atual)"; escolher o atual não muda nada.

| Título | Pergunta |
|---|---|
| `Rápido` | Qual modelo para o Rápido (tarefas pequenas)? |
| `Padrão` | Qual modelo para o Padrão (trabalho comum)? |
| `Profundo` | Qual modelo para o Profundo (problemas difíceis)? |
| `Arquiteto` | Qual modelo para o Arquiteto (casos críticos)? |

Opções de cada uma:

- **Haiku**: o mais rápido e barato.
- **Sonnet**: equilíbrio entre custo e capacidade.
- **Opus**: mais capaz, custa mais.
- **Fable**: o mais capaz e o mais caro; conforme o plano, usa créditos extras.

Se o arquiteto estiver desligado e o usuário escolheu **Trocar e salvar**, a quarta pergunta é outra:

> O Arquiteto está desligado neste projeto. Quer ligar?
> - **Deixar desligado (recomendado)**
> - **Ligar com Fable**: grava no projeto o perfil Claude Max. É o modelo mais caro e, conforme o plano, usa créditos extras.

Em **Trocar só nesta conversa** com o arquiteto desligado, a tela tem três perguntas. Quem quiser o Fable só naquela conversa pode escolhê-lo no Profundo.

A tela 2 cabe exatamente no limite da ferramenta: 4 perguntas com 4 opções [D5].

### Depois da resposta

Uma linha de confirmação e o pedido original segue no mesmo turno:

> Modelos desta conversa: Rápido = Haiku · Padrão = Sonnet · Profundo = Sonnet. Continuando com o seu pedido.

O pedido não se perde: a pergunta é uma chamada de ferramenta no mesmo turno, e o bloco ROTEADOR da mensagem já traz o agente escolhido. O classificador roda como hoje.

### Texto que o gancho injeta (rascunho)

Vem **antes** da ordem de delegar, porque o texto atual manda delegar de imediato (`route.mjs:183-187`):

```
CONFIRMAR MODELOS (uma vez por conversa, antes de delegar): chame AskUserQuestion com a pergunta e as
opções abaixo, sem alterar o texto. [pergunta e 3 opções da tela 1]
- Manter, sem resposta ou dispensada: siga direto para a delegação abaixo.
- Trocar: chame AskUserQuestion com uma pergunta por agente [agentes, opções, atual]; depois use o comando
  router-modelos com as trocas (acrescente --salvar se escolheu salvar) e delegue com os modelos devolvidos.
- Se AskUserQuestion não estiver disponível ou for negada: não pergunte em texto; siga com os padrões.
ROTEADOR: ... → delegar a subagent_type="profundo" ...
```

## 3. Abordagens

| | A. `route.mjs` na primeira mensagem **(escolhida)** | B. Gancho `SessionStart` | C. Só um aviso, sem pergunta |
|---|---|---|---|
| Como | O gancho atual detecta, pede a confirmação e guarda a escolha | Gancho novo injeta o pedido na abertura | `systemMessage`: "Modelos: ... Para trocar: /router-modelos" |
| A favor | Nenhuma mudança em settings; filtra mensagens do sistema; o pedido já está classificado | Recebe `source` (startup, resume, clear, compact, fork) [D3] | Determinístico; não interrompe; o código já usa `systemMessage` (`route.mjs:309`) |
| Contra | Depende de a recepção obedecer | Exige gancho novo. No terminal só acrescenta contexto; abrir a conversa por conta própria (`initialUserMessage`) existe no VS Code, SDK, nuvem e `-p`, mas não no terminal, e dispararia também em `-p` [D3] | Não confirma nada |
| Resultado | Atende ao pedido | Descartada | Descartada como solução principal |

**Versão mais forte de B:** distribuir o `SessionStart` pelo próprio plugin, sem tocar em settings. Ainda assim: dispararia em projetos sem roteador, plugin e código instalado no projeto poderiam ter versões diferentes, e o `route.mjs` continuaria sendo necessário para aplicar a escolha. O ganho seria o `source`, que o arquivo por conversa já resolve.

**Evolução possível:** um mod pode definir o modelo no evento `agent.spawn`, e isso vence o parâmetro da chamada [D1]. O painel já é um mod e poderia aplicar a escolha sem depender da recepção. Fica fora da 2.4.0 porque exigiria o painel instalado.

## 4. Onde fica cada escolha

| Escolha | Onde grava | Como chega ao agente | Vale até |
|---|---|---|---|
| Só nesta conversa | `.claude/router/sessoes/<session_id>.json` | parâmetro `model` na delegação | fim da conversa, inclusive retomada |
| Salvar como padrão | `config.json` do projeto + `emit-agents.mjs`, e também o arquivo da conversa | cabeçalho do agente; na conversa atual, também o parâmetro `model` | próxima troca |

Gravar também na conversa atual evita depender da recarga dos agentes. A documentação diz que a edição é detectada em segundos, sem reinício [D2]; isso não foi testado aqui.

**Como o script sabe qual é a conversa:** o gancho injeta o `session_id` no bloco e o comando o repassa em `--sessao`, como `log-escalation.mjs:12-15` já aceita. A reserva é `CLAUDE_CODE_SESSION_ID` [D7].

**Precedência do modelo**, do mais forte ao mais fraco:

1. Fora do roteador: `CLAUDE_CODE_SUBAGENT_MODEL_FORCE`, mod com `agent.spawn` e `availableModels` [D1]
2. Escolha desta conversa
3. Padrão do projeto (`config.json` → cabeçalho do agente)

**`nivel:` não concorre com isso.** `nivel:avancado` escolhe **qual agente** trabalha; a troca define **qual modelo** ele usa. Exemplo: Profundo trocado para Sonnet + `nivel:avancado` = Profundo com Sonnet.

**Aplicação no código:** sobrepor a escolha a `cfg.tiers` logo depois de `loadConfig()` (`route.mjs:199`). Decisão, log, statusline e painel leem o rótulo do tier (`decide.mjs:304-306`) e passam a mostrar o modelo certo. Dois cuidados:

- O bloco leva o **mapa completo** das trocas, não só o do agente escolhido. O escalonamento devolve apenas o nome do agente (`log-escalation.mjs:59`), e o coordenador do `/orquestrar` delega por conta própria (`orquestrar.md:32-37`). Sem o mapa, a troca se perderia.
- `model` só é enviado quando houver troca. O parâmetro aceita apelido, não ID completo [D1], e um `config.json` pode ter ID completo.

## 5. Trocar a qualquer momento

**Comando `/router-modelos`** (mesma família de `/router-stats` e `/router-update`). O nome `/modelos` foi evitado porque se confunde com o `/model` nativo, que troca só a sessão principal.

| Uso | Efeito |
|---|---|
| `/router-modelos` | mostra a tabela atual e abre a tela 2 |
| `/router-modelos profundo=sonnet` | troca só nesta conversa |
| `/router-modelos profundo=sonnet --salvar` | troca e grava como padrão |
| `/router-modelos --limpar` | volta ao padrão do projeto nesta conversa |
| `/router-modelos --arquiteto on` ou `off` | liga ou desliga o perfil Claude Max |
| `/router-modelos --confirmar on` ou `off` | liga ou desliga a pergunta inicial |

Depois da tela 2, a recepção aciona este mesmo comando pela ferramenta Skill. O comando declara `allowed-tools` para o próprio script, o que evita o pedido de permissão enquanto ele estiver em uso; o modo automático ainda pode bloquear [D8].

**Frases** (a mensagem inteira precisa ser a troca):

- "trocar o profundo para sonnet", "use opus no padrão": valem só nesta conversa, gravadas pelo próprio gancho.
- "trocar modelos": abre a tela 2.
- "voltar aos modelos padrão": limpa a escolha da conversa.

Salvar como padrão nunca sai de uma frase sozinha: passa pela tela ou por `--salvar`.

**Colisão com os overrides atuais** (testado com `parseOverride` da v2.3.4):

| Frase | Hoje |
|---|---|
| "usar sonnet no profundo" | manda a frase como tarefa ao Profundo |
| "mudar o agente profundo para opus" | manda a frase como tarefa ao Profundo |
| "usar fable no profundo" (com Max) | manda "no profundo" como tarefa ao Arquiteto |
| "trocar o profundo para sonnet", "use opus no padrao" | nenhum override; vai ao classificador |
| "use o modelo fable para revisar a API" (com Max) | Arquiteto (correto, não muda) |
| "troque o modelo de dados do cliente" | nenhum override (correto, não muda) |

Por isso o reconhecimento da troca vem **antes** de `parseOverride` (`route.mjs:239`) e só casa com verbo + agente + modelo, na mensagem inteira. Se o Arquiteto tiver sido trocado, "use o modelo fable para X" envia `model="fable"` só naquele pedido.

## 6. Arquiteto

- Existe só com o perfil Claude Max. Sem ele, não há tier nem arquivo do agente (`claude-max.mjs:41-44`; `install-router.mjs:192-195`), e delegar a ele falharia.
- Ligar não é só trocar um modelo: muda critérios, política, perguntas ao classificador, `escalate_on` e limite de escalonamento do projeto (`claude-max.mjs:35-74`). Por isso só existe como escolha salva.
- Ligado no meio da conversa, vale a partir do **próximo pedido**: a mensagem atual já foi classificada sem ele.
- Custo: conforme o plano, o Fable cobra créditos de uso em vez do limite incluído. Em `claude -p`, cobra **sem perguntar** [D4].
- Proteção mantida: o fallback e o `/orquestrar` continuam no Profundo (`claude-max.mjs:38`; `decide.mjs:89-98`).

## 7. Casos de borda

| Caso | Comportamento |
|---|---|
| Retomada | Não pergunta de novo: o arquivo da conversa existe e guarda a escolha |
| Compactação | Não pergunta de novo, desde que o `session_id` se mantenha (não confirmado na documentação) |
| `/clear` | É conversa nova, com ID novo [D3]: pergunta |
| `/branch` ou `--fork-session` | ID próprio [D7]: pergunta, e a escolha da conversa original não é herdada |
| Atualização no meio de uma conversa | Sem arquivo, mas com decisão anterior no log: não pergunta |
| `claude -p` ou SDK sem quem responda | AskUserQuestion não é oferecida [D6]: segue com os padrões. Nunca pergunta em texto, porque encerraria a execução sem fazer o pedido |
| App do SDK que responde perguntas | A pergunta chega ao app. Para automações: `AGENTIC_OS_CONFIRMAR_MODELOS=0` |
| Modo `dontAsk` | A ferramenta seria negada [D6]; o gancho recebe `permission_mode` e nem pede |
| `/orquestrar` e `/loop profundo` | Não pergunta e marca a conversa como resolvida, para o relatório de hora em hora não disparar a pergunta. Uma escolha já feita na conversa é repassada |
| Conversa aberta com `/loop` ou `/schedule` | Não pergunta e marca a conversa como resolvida, porque as repetições chegam ao gancho como mensagem comum, sem ninguém para responder |
| Mensagem vinda de outra sessão | Também dispara o gancho [D3]. O formato não foi confirmado e o filtro atual pode não reconhecer: limite conhecido, a capturar antes de implementar |
| Usuário dispensa a pergunta | Segue com os padrões e não repete: a marca é gravada quando a pergunta é pedida |
| Usuário não responde | A pergunta fica aberta por padrão, a menos que `askUserQuestionTimeout` esteja definido [D6] |
| Primeira mensagem é `/comando` ou `!` | Não pergunta; pergunta na primeira mensagem comum seguinte |
| Primeira mensagem só com imagem | Pergunta do mesmo jeito. Hoje `route.mjs:207-208` sai sem bloco quando o texto vem vazio, então a confirmação roda antes dessa saída. Sem texto não há o que classificar: vai só o pedido de confirmação, sem ordem de delegar, e a marca da conversa é gravada |
| Retorno de subagente ou notificação | Já filtrado (`route.mjs:211-235`); nunca pergunta |
| Duas conversas no mesmo projeto | Um arquivo por conversa, sem interferência. **Salvar** muda o padrão também para a outra, na próxima delegação, se ela não tiver escolha própria |
| Dois ganchos ativos (global e do projeto) | Criação exclusiva do arquivo: só o primeiro pergunta |
| Falha ao gravar o arquivo | Não pergunta e segue com os padrões, para não repetir a cada mensagem |
| Projeto sem roteador ou sem `config.json` | Nada muda (`route.mjs:199-200`) |
| Codex e outros provedores | O gancho não roda; o plugin do Codex distribui só skills (`.codex-plugin/plugin.json`). Sem mudança |

## 8. Problemas atuais que esta função expõe

Sem as correções, a confirmação mostraria ou gravaria algo errado. Os itens 1, 3, 4 e 5 já são defeitos hoje e saem na 2.3.5. Os itens 2 e 6 entram na 2.4.0.

1. **Versões desatualizadas.** O config diz "Sonnet 5" e "Opus 5.5" (`config.json:133,141`), mas na API da Anthropic os apelidos já apontam para Sonnet 5.6 e Opus 5.6 [D4]. Correção: os rótulos do template passam a ser só a **família** (Haiku, Sonnet, Opus, Fable), que não envelhece. Em instalações existentes, o instalador só troca o rótulo que for idêntico a um já publicado no template (`Fable 5.2`, `Haiku`, `Haiku 5.5`, `Opus`, `Opus 5.5`, `Sonnet`, `Sonnet 5`), e o novo rótulo é a família do **modelo em uso**. Assim também conserta o rótulo errado deixado pelo item 3. Rótulo personalizado e modelo com ID completo ficam como estão.
2. **Salvar o Rápido mudaria a sessão principal.** O instalador copia o modelo do primeiro tier para o `model` da sessão (`install-router.mjs:219-223`). Salvar Rápido = Opus poria a recepção em Opus na próxima atualização. Correção: chave `modelo_recepcao`, com o comportamento atual quando ausente.
3. **`--aplicar-recomendados` desalinha o rótulo.** Mantém o modelo salvo, mas restaura o rótulo antigo (`install-router.mjs:143-149`): o agente rodaria Sonnet e o log mostraria Opus. Correção: só atualizar o rótulo se o modelo for o do template.
4. **`--aplicar-recomendados` apaga a troca do Arquiteto.** O perfil Max regrava o tier inteiro (`claude-max.mjs:42-44`; `install-router.mjs:155-156`). Correção: preservar o modelo escolhido.
5. **Escalonamento pode usar a conversa errada.** `log-escalation.mjs:28` lê `CLAUDE_SESSION_ID`, mas a variável documentada é `CLAUDE_CODE_SESSION_ID` [D7]. Sem ela, usa a última linha do log, que pode ser de outra conversa aberta.
6. **Esforço é do agente, não do modelo.** O Rápido usa `xhigh` (`config.json:120-127`). Trocá-lo para Opus roda Opus em `xhigh`, mais caro. Na 2.4.0: avisar na confirmação, sem mudar o esforço.

Risco vizinho: no VS Code, a mensagem pode trazer o arquivo aberto antes do texto [D3]. Os filtros atuais olham o início da mensagem (`decide.mjs:104-129`), então um `/comando` pode passar por mensagem comum e disparar a pergunta, e uma frase de troca pode não ser reconhecida. É preciso capturar o formato real antes de tratar.

## 9. Decisões

**1. "Salvar como padrão" vale para o projeto**, em `config.json`. É onde o roteador já lê o modelo e é preservado nas atualizações. O arquivo pode estar no git, e aí a troca vale para a equipe: a confirmação avisa. Alternativa descartada: um arquivo só desta máquina, com mais uma camada de precedência.

**2. A pergunta vem ligada em instalações novas e desligada nas existentes**, até o usuário ligar. Depois de atualizar o projeto, há três formas: `/router-modelos --confirmar on` (só ele), `/router-update --aplicar-recomendados` (liga junto com os outros recomendados) ou a variável `AGENTIC_OS_CONFIRMAR_MODELOS=1` (todos os projetos já atualizados, de uma vez). Segue a regra do repo para mudanças de comportamento (`install-router.mjs:104-118`). Alternativa descartada: ligar em todos na próxima atualização.

Chave: `"confirmar_modelos": true` no template; ausente = desligada. A variável `AGENTIC_OS_CONFIRMAR_MODELOS=0|1` vence a chave, para preferência pessoal e automações.

## 10. Implementação

| Arquivo | Mudança |
|---|---|
| `template/E-roteador/.claude/router/modelos.mjs` (novo) | estado por conversa, troca, salvar, limpar, ligar e desligar |
| `.../router/route.mjs` | primeira mensagem, frases de troca, `cfg.tiers` efetivo, bloco de confirmação, mapa de modelos |
| `.../router/decide.mjs` | reconhecimento puro das frases, antes do override |
| `.../router/lib.mjs` | ler e gravar estado: ID saneado, escrita atômica, limpeza após 30 dias |
| `.../router/log-escalation.mjs` | variável de sessão correta e modelo efetivo |
| `.../router/claude-max.mjs` | preservar o modelo do Arquiteto |
| `.../router/config.json` | `confirmar_modelos: true` |
| `.../CLAUDE.router.md`, `route.md`, `orquestrar.md` | passo 0 (confirmar) e repasse de `model`; texto curto, pois é carregado em toda conversa |
| `.claude/commands/router-modelos.md` no template e `commands/router-modelos.md` | comando do projeto e do plugin |
| `scripts/install-router.mjs` | copiar o comando, incluir a chave em `OPT_IN` e nos recomendados, `.gitignore` de `sessoes/`, itens 1 a 4 da seção 8 |
| `docs/ROUTER.md`, `docs/USAGE.md`, `docs/guia-completo.html`, `skills/agentic-os/SKILL.md` + `.skill`, `RELEASE-NOTES.md`, manifestos | documentação e versão |

A limpeza em 30 dias acompanha a retenção padrão das conversas do Claude Code [D7].

**Testes**

- Pergunta só na primeira mensagem humana; não em envelope, `/comando`, `!`, `/orquestrar`, `dontAsk`, `/loop`, conversa com decisão anterior ou chave desligada.
- Primeira mensagem só com imagem: pergunta, sem ordem de delegar.
- Duas conversas simultâneas, criação exclusiva, falha de gravação, ID malicioso.
- Troca na conversa aparece no bloco, no log, na statusline e no escalonamento; `model` ausente sem troca.
- Todas as frases da seção 5, com e sem Max, mais a regressão dos overrides atuais.
- Salvar atualiza config e agentes; `/router-update` e `--aplicar-recomendados` preservam modelo, rótulo e recepção.
- Instalação nova ligada; existente desligada; pasta do usuário sem mudança em settings.
- **O CI só roda `router.test.mjs`** (`.github/workflows/router-check.yml:30`). Testes em arquivo novo exigem ajustar o workflow.
- Validação manual: a recepção faz a pergunta e passa o `model`; conferir com `/tasks`. Também retomada, compactação, `claude -p` e VS Code.

**Critério para lançar a 2.4.0:** em 10 conversas novas reais, com a recepção em Haiku, a pergunta aparece nas 10 e, quando há troca, o modelo escolhido é o que roda na delegação (conferido em `/tasks`). Se falhar, a versão não sai: volta ao desenho, tendo o mod `agent.spawn` (seção 3) como alternativa.

**Versão:** 2.3.5 para os itens 1, 3, 4 e 5 da seção 8 (correções); 2.4.0 para a função, nova e compatível: sem a chave, nada muda.

**Processo:** `changes/` e `specs/` não existem na raiz do repo. A prática é `docs/superpowers/specs/<data>-<tema>-design.md` com o plano em `docs/superpowers/plans/`, prevista em `docs/CHANGE-WORKFLOW.md:85-89`. Este documento segue essa prática. Um PR para cada versão.

## 11. Fatos do código

- Origem do modelo: `tiers[].model` no `config.json:119-143` → `emit-agents.mjs:8-23` grava `model:` em `.claude/agents/<agente>.md`. O bloco ROTEADOR só cita o rótulo; hoje nada manda passar `model` (`route.mjs:165-188`; `route.md:28-31`).
- Trocar hoje: editar `config.json` e rodar `emit-agents.mjs` (`docs/ROUTER.md:220-221`).
- O gancho usa só `prompt` e `session_id` da entrada (`route.mjs:203-213`).
- Estado por conversa hoje: só o log. `previousDecision` lê os últimos 64 KB e `keyWarnedThisSession` os últimos 256 KB (`lib.mjs:113-146`), e o log é cortado acima de 2 MiB (`lib.mjs:75-87`). Serve de apoio, não de fonte da confirmação.
- Primeira mensagem sem gancho novo: **sim**, com arquivo por conversa.
- `!` e `/comando` saem sem bloco (`route.mjs:236-237`).
- Gancho global: o instalador remove o do projeto (`install-router.mjs:199-233`). Na pasta do usuário, não grava settings (`install-router.mjs:209-214`).
- Precedente de AskUserQuestion no repo: `skills/agentic-os/wizard.md:9`.

## 12. Fatos do Claude Code (documentação oficial)

- **[D1]** O `model` da chamada vence o cabeçalho do agente; depois vêm `CLAUDE_CODE_SUBAGENT_MODEL` e o modelo da conversa. Aceita apelido (`sonnet`, `opus`, `haiku`, `fable`), não ID completo nem `inherit`. Exceções: mod com `agent.spawn`, `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` e `availableModels`. https://code.claude.com/docs/en/sub-agents (Choose a model)
- **[D2]** Editar `.claude/agents/` vale na próxima delegação, em segundos, sem reinício. Exceções: pastas de `--add-dir` e sessões com `--disable-slash-commands`. Mesma página (Write subagent files)
- **[D3]** `SessionStart` tem `source` = startup, resume, clear, compact ou fork, e acrescenta contexto antes da primeira mensagem. Seu campo `initialUserMessage` vira a primeira mensagem em `-p`, Agent SDK, extensão do VS Code e sessões de nuvem. `UserPromptSubmit` recebe `prompt`, `session_id` e `permission_mode`, não recebe `source`, e também dispara em tarefa agendada, retorno de subagente em segundo plano e mensagem de outra sessão. No VS Code, `prompt` pode incluir o arquivo aberto ou a seleção antes do comando. Contexto limitado a 10.000 caracteres. https://code.claude.com/docs/en/hooks
- **[D4]** Apelidos na API da Anthropic: Opus 5.6, Sonnet 5.6, Haiku 5.5, Fable 5.2; outros provedores variam. Opus 5.6 e Sonnet 5.6 pedem Claude Code 2.1.354 ou mais novo. Fable pode usar créditos; em `-p`, cobra sem perguntar. https://code.claude.com/docs/en/model-config
- **[D5]** AskUserQuestion: 1 a 4 perguntas, 2 a 4 opções cada, título de até 12 caracteres, indisponível em subagentes. https://code.claude.com/docs/en/agent-sdk/user-input
- **[D6]** Em `claude -p`, só é oferecida se houver quem responda, como `canUseTool` (https://code.claude.com/docs/en/hooks, Tools that require user interaction). Em `dontAsk` é negada (https://code.claude.com/docs/en/permissions). Sem resposta, fica aberta por padrão (https://code.claude.com/docs/en/tools-reference)
- **[D7]** `CLAUDE_CODE_SESSION_ID` é igual ao `session_id` do gancho e muda no `/clear` (https://code.claude.com/docs/en/env-vars). `/branch` e `--fork-session` geram ID próprio (https://code.claude.com/docs/en/sessions). Conversas são guardadas por 30 dias por padrão (https://code.claude.com/docs/en/settings-reference)
- **[D8]** `allowed-tools` libera as ferramentas listadas durante o uso do comando; o modo automático ainda pode bloquear. https://code.claude.com/docs/en/skills

## 13. Não confirmado

- Se o `session_id` se mantém após a compactação (a documentação lida não afirma).
- Se a recepção em Haiku segue o pedido de confirmação com consistência. Só um teste real responde.
- Recarga dos agentes em segundos: documentada, não testada aqui.
- Formato exato do que o VS Code põe antes da mensagem, e o formato de mensagens de outras sessões.
- Se `prompt` chega vazio quando a mensagem só tem imagem: observado de forma indireta (mensagem sem bloco e sem linha no log), não capturado.
- Detecção direta de sessão não interativa: não há campo documentado para o gancho. O ambiente tem `CLAUDE_CODE_ENTRYPOINT`, ausente da página de variáveis; o desenho não depende dele.
- Comportamento de ganchos globais personalizados em projeto sem roteador, porque dependem do script de cada instalação.
