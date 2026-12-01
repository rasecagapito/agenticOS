# Procedimento: /cartao (Governança GitHub)

Fonte única do fluxo do cartão. Siga também `automation/procedures/git-pr-merge.md`.
Ficha: `.agentic-os/governanca.json`. Script: `node .agentic-os/bin/github-setup.mjs`.
O script devolve JSON; `ok:false` traz `erro.codigo` e `erro.como_resolver` — mostre ao usuário e pare.

## Fluxo padrão (Modo Chat — `modo_aprovacao: "chat"`)

> Novas funcionalidades entram em **`Backlog`**. Quando o usuário move para **`A Fazer`** (ou aciona `/cartao <ID>` / `/cartao tocar <IDs>`), o agente conduz todo o fluxo até abrir o PR, mover para **`Em validação`** e informar **`merge pendente`**. Com a frase literal de aprovação do usuário no chat, o próprio agente registra a aprovação, faz o merge na principal e conclui o cartão.

1. **Iniciar (`/cartao <ID>`):** `node .agentic-os/bin/github-setup.mjs card-start <ID> --tipo feature|fix --desc "<desc>"` → cria branch, TASK e move para `Em andamento`.
2. **Desenvolver:** implemente com commits pequenos (arquivo por arquivo, sem `git add .`, sem `--amend` pós-revisão, sem `--no-verify`) e rode os testes locais (+ `/paridade` se houver).
3. **Abrir PR + Gate Local (`/cartao pr <ID>`):**
   - `node .agentic-os/bin/github-setup.mjs card-pr <ID> [--atribuicao "Co-Authored-By: ..."]`
   - No modo `chat` (padrão com `supervisor_obrigatorio: false`), o script **não bloqueia** exigindo Supervisor Opus: ele roda o **gate objetivo local** (testes + segredos + paridade), dá push na branch, abre o PR no formato padrão (escopo entra/fora, como foi testado, pendências), comenta na issue e — se não houver `deploy_hom` — já move para `Em validação`.
   - Informe ao usuário o link do PR, os testes rodados e **`merge pendente`** (nunca pergunte `"posso integrar?"`).
4. **Aprovação no chat e Merge (`/cartao merge <ID>`):**
   - Quando o usuário escrever sua aprovação no chat por iniciativa própria, rode:
     `node .agentic-os/bin/github-setup.mjs card-merge <ID> --frase "<frase literal do usuário>"`
   - O script confere os 3 pontos (frase literal, `HEAD === headRefOid` do PR e gate/checks/conflitos verdes), grava `## Assinatura` no corpo do PR com a aprovação do usuário, faz squash com `--match-head-commit`, apaga a branch remota, comenta na issue, atualiza a branch principal local e — se não houver `deploy_prd` configurado — **já move para `Concluído` e fecha a issue**.

---

## `/cartao <ID>` — detalhes do início

1. `node .agentic-os/bin/github-setup.mjs card-start <ID> --dry-run` → confirme cartão em "A Fazer".
2. No fluxo interativo (`/cartao <ID>`), confirme `feature`/`fix` + slug e crie `changes/<ID>-<desc>/` (`proposal.md` com `## Cartão: #<ID>` e `## Critérios de aceite`). No fluxo autônomo (`/cartao tocar`), avance sem pausas intermediárias.
3. `node .agentic-os/bin/github-setup.mjs card-start <ID> --tipo <tipo> --desc "<desc>"` e commite o plano na branch.

## `/cartao revisar <ID>` — Supervisor Opus (sob demanda ou quando `supervisor_obrigatorio: true`)

Opcional no modo `chat` padrão; obrigatório apenas se `supervisor_obrigatorio: true` ou `modo_aprovacao: "github_review"`.
Custo: cada revisão chama o Opus (até 3 por rodada).

1. `node .agentic-os/bin/github-setup.mjs review-check <ID>` → B1–B5 medidos e critérios G/E/C.
2. Chame o subagente `supervisor` (Opus fixo, sem edição) e salve só o JSON em `parecer_em`.
3. `node .agentic-os/bin/github-setup.mjs review-record <ID> --parecer <parecer_em>` → `nota`, `proximo`.
4. Abaixo de 10 na 3ª tentativa → o usuário decide (`review-decide <ID> --seguir|--nova-rodada --motivo "..."`).

## `/cartao hom <ID>` — publicar no HOM (só quando `deploy_hom` está configurado)

Use apenas em projetos que configuraram `deploy_hom` na ficha. Sem `deploy_hom`, pule direto para aprovação no chat + `/cartao merge`.

1. `node .agentic-os/bin/github-setup.mjs card-hom <ID> --dry-run` (`HOM_OCUPADO`, `MIGRACAO_NAO_AUTORIZADA`, `COMANDO_SUSPEITO_PRD` exigem autorização explícita).
2. `node .agentic-os/bin/github-setup.mjs card-hom <ID> [flags autorizadas]` (ou `--publicado-manual` se `deploy_hom` vazio no modo corporativo).

## `/cartao assinatura <ID>` — modo corporativo (`github_review`) ou leitura explícita de review

No modo `chat`, a aprovação vai direto em `/cartao merge <ID> --frase "..."` (não precisa rodar `card-sign` antes).
Em projetos no modo corporativo (`modo_aprovacao: "github_review"`):

1. `node .agentic-os/bin/github-setup.mjs card-sign <ID>` → lê a última review do analista no PR (`aprovado` / `reprovado` / `aguardando_analista` / `IDENTIDADE_IGUAL_ANALISTA`).
2. Se `aprovacao_pelo_chat: true` na ficha corporativa: `card-sign <ID> --pelo-chat --resultado aprovado|reprovado --frase "<frase literal>"`.

## `/cartao merge <ID>` — integrar na branch principal

- **Modo `chat` (padrão):** `node .agentic-os/bin/github-setup.mjs card-merge <ID> --frase "<frase literal do usuário>"`. Integra via squash com registro da aprovação, apaga branch do cartão, atualiza a principal local e (se `!deploy_prd`) conclui o cartão no Project e fecha a issue.
- **Modo `github_review` (corporativo):** `node .agentic-os/bin/github-setup.mjs card-merge <ID> [--confirmo-merge-chat]`. Confere review do analista (ou `--confirmo-merge-chat` se chat), integra via squash e mantém cartão até `/cartao prd`.

## `/cartao prd <ID>` — publicar em PRD (só quando `deploy_prd` está configurado)

Se a ficha **não** tem `deploy_prd`, `/cartao merge` já concluiu o cartão e fechou a issue.
Com `deploy_prd` preenchido:
1. `node .agentic-os/bin/github-setup.mjs card-prd <ID> --dry-run`.
2. Só após o `"sim"` explícito do usuário: `node .agentic-os/bin/github-setup.mjs card-prd <ID> --confirmo-prd` (+ `--migracao-autorizada` / `--publicado-manual`). Move para `Concluído` e fecha a issue.

## `/cartao tocar <ID1> [ID2 ...]` — execução autônoma em lote

Executa 1 ou mais cartões em `A Fazer` **sem interromper o usuário** a cada passo intermediário, parando uma única vez ao final em **`merge pendente`** para validação e aprovação no chat:

1. `node .agentic-os/bin/github-setup.mjs card-queue <ID1,ID2,...>` (valida `A Fazer`, `Tamanho < 8`, 1 `Camada`).
2. Para cada cartão (sequencialmente, na sua própria branch):
   a. Criar `changes/<ID>-<desc>/` (`proposal.md` + `tasks.md`) e rodar `card-start`.
   b. Implementar completo via `/worker` (commits focados, arquivo por arquivo, nunca `git add .`), rodar testes e `/paridade`.
   c. Se `supervisor_obrigatorio: true`, rodar `/cartao revisar <ID>`; no modo `chat` padrão, seguir direto para `card-pr <ID>` (que roda o gate objetivo local, abre PR e move para `Em validação`).
   d. Se `deploy_hom` automático existir no 1º elegível, rodar `card-hom <ID>`.
   e. **Resiliência:** se travar, rodar `card-block <ID> --motivo "<motivo>"` (comenta `BLOQUEIO:`) e seguir para o próximo cartão.
3. Apresentar um único relatório consolidado (links dos PRs, testes rodados, branches e **`merge pendente`**), aguardando aprovação explícita do usuário no chat para rodar `/cartao merge <ID> --frase "..."`.

## `/cartao` sem argumento

Liste os cartões em "A Fazer" e "Em andamento":
`gh project item-list <project.number> --owner <project.owner> --format json` (valores da ficha).
