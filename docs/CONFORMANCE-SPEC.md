# Conformance Spec — o padrão desenhado (verificável)

> Fonte da verdade objetiva que o **Agente A (auditor)** usa para decidir PASS/FAIL.
> Um projeto está "no padrão" quando satisfaz esta spec para o seu modo (NOVO ou EXISTENTE).
> Loop que consome esta spec: [`CONFORMANCE-LOOP.md`](CONFORMANCE-LOOP.md).

O auditor percorre cada item e marca **`CONFORME` | `FALTA` | `DRIFT`**.
`FALTA` = peça do padrão ausente. `DRIFT` = existe mas viola o padrão (pior que faltar).

---

## Camadas base (sempre exigidas)

| # | Camada | Item exigido | Verificação |
|---|--------|--------------|-------------|
| B1 | Identity | Orquestrador existe (`CLAUDE.md` ou cérebro canônico) com Identidade + Módulos + Workers + Regras + Estado | Arquivo presente, seções presentes |
| B2 | Knowledge | `context/` com ≥1 módulo `.md` real (não placeholder genérico) | Pasta + conteúdo específico do projeto |
| B3 | Memory | `memory/history/` **e** `memory/learnings/` existem | Ambas as pastas presentes |
| B4 | Workers | `workers/` com ≥1 worker no formato: Papel · Função · Contexto a Carregar · Schema de Saída · Restrições | Cada worker tem as 5 seções |
| B5 | Automation | `automation/evaluation.json` **e** `automation/guardrails.md` | Ambos presentes; guardrails lista ações que exigem confirmação humana |
| B6 | Referência | `AGENTIC-OS.md` na raiz (tabela de estrutura + comandos + ciclo) | Presente |

## Camada Multi-Provedor (exigida só quando opt-in ativo)

Ativa quando o projeto declara multi-IA (existe `AGENTS.md` canônico + ponteiros, ou o usuário pediu).

| # | Item exigido | Verificação |
|---|--------------|-------------|
| M1 | **Um** cérebro canônico (default `AGENTS.md`) com Protocolo de Arranque de Sessão | Arquivo único marcado canônico |
| M2 | Ponteiros finos (`CLAUDE.md`, `GEMINI.md`) que fazem `@import` do canônico | Ponteiro tem `@<canônico>` e **não** duplica conteúdo |
| M3 | `automation/procedures/{propose,worker,wrapup,status,handoff}.md` — fonte única da lógica | 5 procedimentos presentes |
| M4 | `.claude/commands/*` são **wrappers finos** que apontam para `procedures/` | Cada wrapper ≤ ~6 linhas, referencia o procedimento |
| M5 | `memory/handoff.md` — estado vivo; cursor **derivado** da 1ª `[ ]` em `changes/<ativa>/tasks.md`; **≤ 20 linhas**; narrativa 1 linha/campo; header com instrução de validação | Presente; handoff **não** copia lista de tarefas; teto respeitado |
| M6 | `providers/registry.md` — arquivo de entrada + import + limitações por IA | Presente |
| M7 | `changes/` + `changes/archive/` | Ambas presentes |
| M8 | **(Se Orquestração ativa)** secção `## Orquestração` bem formada: orquestrador humano como gate final, `Limite aprovado` (índice em `tasks.md`), executor, âncora `commit <sha>` | Secção presente e coerente com `tasks.md` |

---

## Camada Governança GitHub (exigida só quando opt-in ativo)

Ativa quando `.agentic-os/governanca.json` existe.

| # | Item exigido | Verificação |
|---|--------------|-------------|
| F1 | `.agentic-os/governanca.json` válido e **sem segredo** | JSON lê; `repo`, `project.owner/number`, colunas, ≥1 analista, ambientes, prefixos, `modo_aprovacao`; nenhuma chave com token/secret/senha/password/api_key |
| F2 | `automation/procedures/{cartao,git-pr-merge}.md` + `.agentic-os/bin/github-setup.mjs` | Presentes |
| F3 | `.claude/commands/cartao.md` é wrapper fino | ≤ 6 linhas, aponta para o procedimento |
| F4 | Bloco `agentic-os:governanca` em `automation/guardrails.md` | Contém as 18 proibições e referência a `git-pr-merge.md` |
| F5 | `docs/tasks/` existe | Pasta presente |
| F6 | *(Se `modo_aprovacao === "github_review"`)* `.github/CODEOWNERS` com bloco `agentic-os:governanca` | Logins iguais aos da ficha (omitido no modo `chat`) |
| F7 | `.claude/agents/supervisor.md` presente, `model: opus`, sem `Edit`/`Write` nas ferramentas | Frontmatter lido |
| F8 | `.gitignore` com `.agentic-os/supervisor/` e `automation/procedures/cartao.md` com `/cartao revisar` | Ambos presentes |
| F9 | `.gitignore` com `.agentic-os/hom/` e procedimento com `/cartao hom` e `/cartao assinatura` | Ambos presentes |
| F10 | Ficha com `identidade_agente` válido ou ausente e nenhum segredo nela (só nomes de variáveis) | `validarFicha` sem erros |
| F11 | Procedimento `cartao.md` com a seção `/cartao merge` | seção presente |
| F12 | Controle de versões (`/versao`), PRD (`/cartao prd`), Sprints (`/sprint`) e Paridade (`/paridade` + B5) | `automation/procedures/{versao,sprint,paridade}.md` e `.claude/commands/` presentes; guardrails 15–18 |

## Camada Roteador de Modelos (exigida só quando opt-in ativo)

Ativa quando `.claude/router/config.json` existe.

| # | Item exigido | Verificação |
|---|---|---|
| E1 | `.claude/router/{config.json,route.mjs,decide.mjs,lib.mjs,emit-agents.mjs,log-escalation.mjs}` presentes | Arquivos presentes |
| E2 | Agentes `.claude/agents/{rapido,padrao,profundo}.md` sincronizados com `agent-body.md` + `config.json` | `emit-agents.mjs --check` |
| E3 | `automation/procedures/route.md` + bloco `agentic-os:router` em `CLAUDE.md` (em multi-provedor, `@.claude/router/CLAUDE.router.md` preservando ponteiro fino D2) | Ambos presentes sem violar D2 |
| E4 | `.gitignore` inclui `.claude/router/decisions.jsonl` | Linha presente |

---

## Regras anti-drift invioláveis (qualquer uma → FAIL)

- **D1 — Sem `commands/` na raiz** duplicando `.claude/commands/` + `automation/procedures/`.
  Três fontes da mesma lógica = drift garantido. (Erro real observado em projeto piloto.)
- **D2 — Ponteiro nunca duplica o cérebro.** `CLAUDE.md`/`GEMINI.md` só apontam; conteúdo vive no canônico.
- **D3 — Handoff nunca copia a lista de tarefas.** O cursor é derivado; `tasks.md` é a única verdade do progresso.
- **D4 — `evaluation.json` reflete os provedores reais**, não só um (ex.: `platform: "Codex"` sozinho num projeto multi-IA = drift).
- **D5 — Uma só fonte por lógica de comando.** Se existe `procedures/x.md`, o wrapper não reimplementa a lógica.
- **D6 — Estado dinâmico único.** Com handoff presente, estado de sessão (último provedor, cursor,
  próximo passo) vive **só** em `memory/handoff.md`. Cérebro e outros arquivos podem ter estado
  **estático** (fase do projeto), mas não sessão/progresso. (Single-IA sem handoff: estado pode viver
  no orquestrador, como antes.)
- **D7 — Fronteira de aprovação.** Com Orquestração ativa, tarefa `[x]` **além do `Limite aprovado`**
  sem aprovação humana registada no handoff = DRIFT. Limite só avança com gate humano.

---

## Orçamentos (custo por sessão, verificável)

O cérebro e o handoff são lidos em **toda sessão de toda IA** — crescimento aí é custo recorrente.
Concisão é gate, não conselho:

| Artefato | Teto | Estouro |
|----------|------|---------|
| Cérebro canônico (`AGENTS.md`) | ≤ 150 linhas | DRIFT — extrair para `context/` |
| `memory/handoff.md` | ≤ 20 linhas | DRIFT — substituir narrativa, nunca acumular |
| `.claude/commands/*` (wrappers) | ≤ 6 linhas | DRIFT (ver M4/D5) — lógica vive em `procedures/` |

---

## Critério de sucesso por modo

### NOVO (MODO B) — estrito
- **100%** dos itens base (B1–B6) + Multi-Provedor (M1–M8 se opt-in) = `CONFORME`.
- **Zero** violações D1–D7. Orçamentos respeitados.
- Estrutura criada do zero, limpa; conteúdo real (não placeholder).
- O skill **não declara sucesso** sem re-auditoria `PASS` completa.

### EXISTENTE (MODO A) — necessário + integridade
- Todos os itens de conformidade **necessários** aplicados (o que faltava foi criado/ponteirado).
- **Zero** arquivos pré-existentes movidos / renomeados / apagados **sem aprovação** explícita.
- Integridade do projeto intacta: código da app inalterado, app continua a correr, git limpo salvo o aprovado.
- Poder do plugin presente: memory + context + workers + (handoff/procedures se multi-IA).
- Violações D1–D7 **só** são corrigidas dentro de uma mudança aprovada (nunca silenciosamente).

---

## Saída do auditor (schema)

```json
{
  "mode": "NOVO | EXISTENTE",
  "multi_provider": true,
  "resultado": "PASS | FAIL",
  "divergencias": [
    { "id": "M4", "estado": "DRIFT", "detalhe": "commands/ na raiz duplica procedures", "necessario": true }
  ],
  "instrucoes_para_B": ["remover commands/ raiz após confirmar wrappers em .claude/commands/", "..."],
  "requires_user_approval": true
}
```
