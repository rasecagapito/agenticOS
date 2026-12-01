# Wizard de configuração do Agentic OS

Roteiro obrigatório para configurar (ou reconfigurar) um projeto. Substitui a "Fase de descoberta".

## Regras

- **Uma pergunta por tela.** 2–4 opções; a recomendada primeiro, com "(recomendado)". Toda tela aceita
  **Voltar**; etapas opcionais aceitam **Pular**.
- **Claude Code:** use `AskUserQuestion` (1 pergunta por chamada). **Codex/Gemini/outros:** lista numerada
  no texto; aceite o número como resposta.
- **Detectar antes de perguntar.** Se a detecção for certa, só peça confirmação ("Encontrei X. Correto?").
- **Nada é criado antes da etapa 16.** Exceções: (1) `.agentic-os/wizard-estado.json` (respostas até agora,
  sem segredo — nunca grave a chave do Jev nem token), gravado a cada etapa; ao iniciar, se ele existir,
  ofereça "Retomar de onde parou"; (2) `git init` (etapa 7), `gh repo create` (etapa 8) e `gh project create`
  (etapa 9), que as etapas seguintes precisam que existam: mostre o comando e pergunte "Executar agora?" antes.
- **Idempotente.** Projeto já configurado: mostre o que está igual e pergunte só o que falta/mudou.
- **Toda ação no GitHub é mostrada com o comando** antes de rodar.
- Fale como para um leigo: analogia curta antes do termo técnico.
- `<plugin>` = pasta do plugin Agentic OS (onde está este arquivo, dois níveis acima).

## Etapas

| # | Etapa | Faça |
|---|---|---|
| 1 | Início | Pasta vazia → Modo B; com código → Modo A. Pergunte só se ambíguo. |
| 2 | Avisos de custo | Mostre já, antes de configurar: (a) Roteador sem chave do Jev → **todos os pedidos vão para o Opus**; (b) Governança em repo **privado no plano gratuito** do GitHub: a trava da `main` (PR + aprovação do analista) e a aprovação do ambiente `prd` **não funcionam** — o GitHub bloqueia ambos. Saídas: tornar o repo público, assinar plano pago, ou seguir com proteção parcial (sem trava na `main`; a disciplina fica só nas regras do agente); (c) Governança: o **Supervisor** usa o Opus em cada revisão de cartão (até 3 por rodada), mesmo com o roteador Jev. Pergunte "Entendi, seguir?". |
| 3 | Projeto | Tipo (SaaS / n8n / conteúdo / consultoria / outro), stack (detecte por `package.json`, `requirements.txt`, `pom.xml`… e confirme), usuários, objetivo do agente. Uma pergunta por tela. |
| 4 | Camadas | Múltipla escolha: Roteador de Modelos · Multi-provedor · Governança GitHub. Marque "(já tem)" nas instaladas. |
| 5 | Roteador | Só se escolhido. Pergunta e aviso da seção "Roteador de Modelos" do SKILL.md (chave agora / `fallback_sem_chave` Sonnet / sem roteador). |
| 6 | Multi-provedor | Só se escolhido. Quais IAs (múltipla); humano como orquestrador final (Orquestração) sim/não. |
| 7 | Git | Rode `node <plugin>/scripts/github-setup.mjs detect`. Aviso `NAO_E_GIT` → ofereça `git init`. Confirme a branch principal. |
| 8 | Repo GitHub | `repo` do detect → confirme. Aviso `SEM_REMOTO` → opções: criar privado (`gh repo create <dono>/<nome> --private --source . --push`) / colar nome existente. |
| 9 | Project | Liste `projects` do detect (título + URL). Opções: escolher um / criar novo (`gh project create --owner <dono> --title "<nome>"`) / colar URL. Depois rode `detect --project <N>`. |
| 10 | Colunas | Compare `status_project.opcoes` com o padrão escolhido: **5 colunas Scrum** (`Backlog`, `A Fazer`, `Em andamento`, `Em validação`, `Concluído` — recomendado com Sprints) ou **7 colunas** (+ `Aprovado`, `Bloqueado`). Confira também campos de Sprint (`Funcionalidade`, `Camada`, `Tamanho`, `Iteração`) se usar `/sprint`. Mostre as faltantes; pergunte se cria (feito no `apply`). |
| 11 | Modo de aprovação & Analista | Pergunte o **modo de aprovação**: **(1) Pelo chat — recomendado** (`modo_aprovacao: "chat"`, `aprovacao_pelo_chat: true`, `supervisor_obrigatorio: false`: toda aprovação é feita no chat; o agente cria PR, registra sua aprovação literal e faz o merge sem exigir 2ª conta no GitHub) ou **(2) Review de 2ª conta no GitHub — corporativo** (`modo_aprovacao: "github_review"`). Pergunte o(s) login(s) e rode `detect --project <N> --analista <login>`. Em modo `chat`, `analista === login_gh_local` é permitido normalmente; em `github_review`, `ANALISTA_IGUAL_AGENTE` → siga para a etapa 12. |
| 12 | Identidade do agente | **Pular automaticamente se `modo_aprovacao === "chat"`**. Só em `github_review`: opções **GitHub App** (recomendado em org) · **conta-robô** · **nenhuma**. App: peça `app_id` e **nome** da variável com caminho da `.pem` (padrão `AGENTIC_OS_APP_KEY_PATH`). Conta-robô: token em variável (padrão `AGENTIC_OS_GH_TOKEN`). Nunca peça token ou chave no chat. |
| 13 | Ambientes e Testes | Pergunte o **comando de testes** (`comando_testes`: detecte `package.json`, `pyproject.toml`, `Makefile`, `pom.xml`). Em modo `chat`, ambientes `hom`/`prd` são **opcionais** (só configurados se você informar comandos de deploy na etapa 14); sem `deploy_prd`, `/cartao merge` já conclui o cartão e fecha a issue. |
| 14 | HOM e PRD (opcional) | Pergunte se deseja configurar deploy automático de **HOM** (`deploy_hom`, `migracao_hom`, `testes_hom`, `url_hom`) e **PRD** (`deploy_prd`, `migracao_prd`, `testes_prd`, `url_prd`) + **comando/alvo de paridade**. No modo `chat`, se não houver HOM/PRD separados, pode **Pular**. Credenciais nunca vão na ficha. |
| 15 | Proteção e Ficha | Monte a ficha completa (`modo_aprovacao`, `aprovacao_pelo_chat`, `supervisor_obrigatorio`, `repo`, `project`, `colunas`, `analistas`, `ambientes`, `comando_testes`, `deploy_hom`/`prd`, `identidade_agente`, `sprint`, `versoes`, `comando_paridade`, `prefixos_branch`, `branch_principal`) em `.agentic-os/wizard-estado.json` e rode `node <plugin>/scripts/github-setup.mjs apply --ficha .agentic-os/wizard-estado.json --dry-run`. No modo `chat`, `apply` **não** exige review de 2ª conta nem trava em `PLANO_SEM_PROTECAO`. |
| 16 | Resumo | Liste tudo que será criado/alterado: arquivos do Agentic OS, camadas, ações do `apply --dry-run`. Pergunte "Criar?". |
| 17 | Execução | Sem perguntas: crie a estrutura (Modo A/B), instale camadas escolhidas (`install-router.mjs`; `install-governanca.mjs <projeto> --ficha-json .agentic-os/wizard-estado.json`), rode `node .agentic-os/bin/github-setup.mjs apply`, depois o loop de conformidade A/B até PASS (máx. 3 ciclos). |
| 18 | Fim | Relatório: o que foi feito, links (repo, Project), avisos (ex.: proteção parcial), próximo passo: `/sprint` (planejar campos) → `/cartao <ID>` ou `/cartao tocar <IDs>` → `/cartao assinatura <ID>` → `/cartao merge <ID>` → `/cartao prd <ID>` → `/versao publicar`. Os arquivos de governança criados devem entrar na principal por PR (`chore/agentic-os-governanca`) — a proteção já está ativa. Apague `.agentic-os/wizard-estado.json` (o instalador já o pôs no `.gitignore`). Proteção parcial → diga claramente que a `main` **não** está travada. |

Etapas 5–15 só aparecem se a camada correspondente foi escolhida na etapa 4 (7–15 = Governança).

## Erros do script

Toda saída `ok:false` traz `erro.codigo` e `erro.como_resolver`: mostre os dois, ofereça "Tentar de novo"
ou "Pular a Governança" e não avance sem resposta. Nunca contorne uma trava.
