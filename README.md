# Agentic OS

Metodologia de organização de arquivos que permite a um agente IA operar com
autonomia entre sessões: elimina cold start, otimiza tokens e constrói memória persistente.

## Instalação

O repositório distribui o mesmo núcleo do Agentic OS para Codex e Claude Code. A instalação é
feita uma vez no perfil da ferramenta; depois, a skill pode ser usada em qualquer projeto.

### Claude Code

```text
/plugin marketplace add rasecagapito/agenticOS
/plugin install agentic-os@agentic-os
```

Reiniciar o Claude Code após instalar.

### Codex

Adicionar o repositório como marketplace:

```powershell
codex plugin marketplace add rasecagapito/agenticOS
```

Depois, abrir **Plugins** no Codex, selecionar **Agentic OS**, instalar o plugin e iniciar uma nova
tarefa para carregar a skill. Não é necessário instalar novamente ao trocar de projeto usando o
mesmo perfil do Codex.

### Gemini e outros provedores

Gemini e as demais IAs continuam suportados pela camada multi-provedor criada dentro de cada
projeto: `AGENTS.md`, `GEMINI.md`, `providers/registry.md`, `memory/handoff.md` e
`automation/procedures/`. Eles não dependem de um manifesto nativo neste repositório.

Depois da instalação, pedir para montar ou adaptar um projeto ao padrão Agentic OS ativa a skill
`agentic-os` automaticamente. A configuração é um wizard: uma pergunta por vez, com opções.

## Estrutura do repositório

- `.codex-plugin/plugin.json` — manifesto oficial do plugin para Codex
- `.agents/plugins/marketplace.json` — catálogo Git do plugin para Codex
- `.claude-plugin/` — manifesto e marketplace do plugin para Claude Code
- `skills/agentic-os/SKILL.md` — skill compartilhada e provider-neutra
- `template/A-generico/` — template para conteúdo/marketing
- `template/B-saas-n8n/` — template para SaaS + automações n8n
- `template/C-claude-integrado/` — template SaaS integrado com Claude Code Superpowers
- `template/D-multi-provedor/` — cérebro compartilhado entre várias IAs (Claude, Codex, Gemini…)
- `template/E-roteador/` — roteador de modelos opt-in (Jev classifica → subagente Haiku/Sonnet/Opus); instalar com `scripts/install-router.mjs`. ⚠️ Exige a **sua** chave do Jev ([console.typesafe.ai/keys](https://console.typesafe.ai/keys)): **sem ela, todos os pedidos vão para o Opus**
- **Governança GitHub (v2.1, opt-in):** aprovação 100% pelo chat por padrão (`modo_aprovacao: "chat"`): novas ideias vão em `Backlog` → usuário move para `A Fazer` → agente lê as SPECs vinculadas e executa todas as subatividades do cartão sem perguntas intermediárias (só para em `BLOQUEIO:` se houver problema), roda gate local + `subatividadesPendentes === 0`, abre PR e informa `merge pendente` → usuário aprova no chat → próprio agente registra a aprovação literal, faz merge na `main` e conclui o cartão (sem exigir 2ª conta no GitHub). Supervisor Opus, HOM e PRD viram etapas opcionais (`supervisor_obrigatorio: false`). Suporta `/cartao tocar <IDs>`, `/sprint`, `/paridade`, `/versao` e `/governanca-update --modo-chat --aplicar`. Ver [docs/GOVERNANCA.md](docs/GOVERNANCA.md).
- `docs/ROUTER.md` — **[Roteador de Modelos](docs/ROUTER.md)**: fluxo, regra de decisão, instalação e atualização
- `plugins/agentic-os-painel/` — **[Painel](plugins/agentic-os-painel/README.md)** (plugin opcional `v1.3.0`): economia do Jev por sessão, decisões do dia, resumo de governança, alerta de chave e botões `/status` `/wrapup` `/handoff` `/cartao`. Instalar: `claude plugin install agentic-os-painel@agentic-os`
- `scripts/paridade.mjs` + `template/paridade/` — **[Motor de Paridade](template/F-governanca/automation/procedures/paridade.md)**: oracle testing (`casos.csv` + comparadores Node/Python → `diff.json` zerado) e gate automático B5 no Supervisor.
- `docs/USAGE.md` — **[Guia de Uso Completo](docs/USAGE.md)**: instalação, todos os comandos com exemplos e capítulo de handoff/orquestração
- `docs/guia-completo.html` — **[Guia Completo](docs/guia-completo.html)**: como o plugin funciona, todas as funcionalidades (incl. roteador com Jev), instalar e atualizar — didático, abrir no navegador
- `docs/guia-visual.html` — **[Manual Visual](docs/guia-visual.html)**: guia interativo (abrir no navegador) — didático, com fluxos e diagramas
- `docs/CHANGE-WORKFLOW.md` — **[Change Workflow](docs/CHANGE-WORKFLOW.md)**: ciclo de mudança estruturada
- `docs/MULTI-PROVIDER.md` — **[Multi-Provedor](docs/MULTI-PROVIDER.md)**: cérebro compartilhado + handoff entre IAs
- `docs/superpowers/` — specs e planos de desenvolvimento do próprio plugin

## As 5 camadas

| Camada | Pasta | Função |
|--------|-------|--------|
| Identity | `CLAUDE.md` | Orquestrador central |
| Knowledge | `context/` | Conhecimento modular do projeto |
| Memory | `memory/` | Persistência: learnings + history |
| Workers | `workers/` | Especialistas com role/função/schema |
| Automation | `automation/` | Gates de qualidade + guardrails |

## Multi-Provedor (opt-in)

Várias IAs (Claude, Codex, Gemini, GLM, DeepSeek…) sobre o **mesmo cérebro**. Quando uma para,
a próxima continua exatamente do mesmo ponto — **sem drift**. Duas peças: **fonte única + ponteiros**
(um `AGENTS.md` canônico; `CLAUDE.md`/`GEMINI.md` são `@import`) e **handoff** (`memory/handoff.md`,
estado vivo que a próxima IA lê). Template: `template/D-multi-provedor/`. Detalhes em
**[docs/MULTI-PROVIDER.md](docs/MULTI-PROVIDER.md)**.

## Ciclo de mudança

```
/propose <nome>  → cria changes/<nome>/ com proposal + tasks
/worker [nome]   → executa as tarefas da mudança
/wrapup          → arquiva + atualiza context/ (delta) + memória
```

Detalhes em **[docs/CHANGE-WORKFLOW.md](docs/CHANGE-WORKFLOW.md)**.

## Comandos

| Comando | Ação |
|---------|------|
| `/propose <nome>` | Criar uma nova mudança estruturada |
| `/worker [nome]` | Ativar especialista (executa a mudança ativa) |
| `/wrapup` | Consolidar sessão: arquivar mudança + memória + deltas |
| `/status` | Estado atual do projeto |
| `/conform` | Auditar/corrigir conformidade via loop Agente A/B |
| `/handoff` | Ler/gravar o estado vivo multi-provedor |
| `/structure` | Montar/auditar a estrutura da aplicação (Motor de Estrutura) |
| `/cartao` | Fluxo completo de cartão (`revisar`, `pr`, `hom`, `assinatura`, `merge`, `prd`, `tocar`) |
| `/versao` | Fechar e publicar releases SemVer quando todos os cartões concluírem |
| `/sprint` | Planejar e preencher campos de sprint no GitHub Project (com aprovação) |
| `/paridade` | Rodar comparação oráculo (`casos.csv` → `diff.json` zerado) |

Em projetos multi-provedor com **Orquestração** ativa, o humano é o gate final: executores só
trabalham até ao `Limite aprovado` do handoff (lotes de 3–5 tarefas). Detalhes em
**[docs/MULTI-PROVIDER.md](docs/MULTI-PROVIDER.md)**.
