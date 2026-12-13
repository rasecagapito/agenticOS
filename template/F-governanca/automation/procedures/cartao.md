# Procedimento: /cartao (Governança GitHub)

Fonte única do fluxo do cartão. Siga também `automation/procedures/git-pr-merge.md`.
Ficha: `.agentic-os/governanca.json`. Script: `node .agentic-os/bin/github-setup.mjs`.
O script devolve JSON; `ok:false` traz `erro.codigo` e `erro.como_resolver` — mostre ao usuário e pare.

## Fluxo padrão (Modo Chat — `modo_aprovacao: "chat"`)

> Novas funcionalidades entram em **`Backlog`**. Quando o usuário move para **`A Fazer`** (ou aciona `/cartao <ID>` / `/cartao tocar <IDs>`), o agente conduz todo o fluxo **sem ficar perguntando entre uma etapa e outra**, até abrir o PR, mover para **`Em validação`** e informar **`merge pendente`**. Com a frase literal de aprovação do usuário no chat, o próprio agente registra a aprovação, faz o merge na principal e conclui o cartão.
>
> **Regra de ouro (Cartão = Atividade Macro + SPECs + Subatividades):** cada cartão representa uma entrega completa (ex.: *Documentação*) contendo **SPECs vinculadas e/ou subatividades (`- [ ]`)**. O agente executa **todas as SPECs e todas as subatividades em sequência** sem interromper o usuário, e **só retorna ao final quando 100% estiver concluído** — salvo problema real bloqueante (`BLOQUEIO:`).
>
> **GitHub opcional (`github_habilitado`) + SDD (`specs/`):** projetos sem GitHub (ou com `"github_habilitado": false` na ficha) executam a SPEC inteira em branch local via `/orquestrar` até a validação pré-`main`. Quando `github_habilitado: true`, use `node .agentic-os/bin/github-setup.mjs card-create --spec specs/<arquivo>.md` para criar **1 único cartão** por SPEC e concluir toda a SPEC em uma única atividade até `Em validação` / `merge pendente`.

1. **Inspecionar & Iniciar (`/cartao <ID>` — zero perguntas desnecessárias):**
   - `node .agentic-os/bin/github-setup.mjs card-start <ID>` (sem precisar perguntar `feature`/`fix` ou slug: o script infere do cartão, lê o corpo da issue + **todas as SPECs vinculadas**, extrai todas as subatividades `- [ ]`, gera `TASK-<ID>` + `changes/<ID>-<desc>/{proposal,tasks}.md`, cria a branch e move para `Em andamento`).
   - Opcional read-only antes de começar: `node .agentic-os/bin/github-setup.mjs card-inspect <ID>`.
2. **Executar todas as subatividades e SPECs em sequência (`/worker`):**
   - Execute **cada subatividade** de todas as SPECs vinculadas ao cartão do início ao fim, marcando `- [x]` em `changes/<ID>-<desc>/tasks.md` (e em `TASK-<ID>`) com commits pequenos arquivo por arquivo (`git-pr-merge.md`), rodando os testes locais (+ `/paridade` se houver).
   - **Não pare nem pergunte entre uma subatividade/SPEC e outra.** Se travar por erro bloqueante ou falta de informação crítica → registre `BLOQUEIO: <motivo>` (`card-block`) e reporte o impedimento.
3. **Abrir PR + Gate Local (`/cartao pr <ID>`):**
   - `node .agentic-os/bin/github-setup.mjs card-pr <ID> [--atribuicao "Co-Authored-By: ..."]`
   - No modo `chat`, `card-pr` valida **`subatividadesPendentes === 0`** (bloqueia com `SUBATIVIDADES_PENDENTES` se faltar qualquer `[ ]`), roda o **gate objetivo local** (testes + segredos + paridade), dá push na branch, abre o PR no formato padrão (escopo entra/fora, como foi testado, pendências), comenta na issue e — se não houver `deploy_hom` — já move para `Em validação`.
   - Só agora devolva ao usuário: resumo consolidado das SPECs/subatividades entregues, link do PR, testes rodados e **`merge pendente`** (nunca pergunte `"posso integrar?"`).
4. **Aprovação no chat e Merge (`/cartao merge <ID>`):**
   - Quando o usuário escrever sua aprovação no chat por iniciativa própria, rode:
     `node .agentic-os/bin/github-setup.mjs card-merge <ID> --frase "<frase literal do usuário>"`
   - O script confere os 3 pontos (frase literal, `HEAD === headRefOid` do PR e gate/checks/conflitos verdes), grava `## Assinatura` no corpo do PR com a aprovação do usuário, faz squash com `--match-head-commit`, apaga a branch remota, comenta na issue, atualiza a branch principal local e — se não houver `deploy_prd` configurado — **já move para `Concluído` e fecha a issue**.

---

## `/cartao <ID>` — detalhes do início

1. `node .agentic-os/bin/github-setup.mjs card-start <ID> --dry-run` → confirme cartão em "A Fazer" e confira `specs` e `subatividades` extraídas automaticamente.
2. **Zero perguntas intermediárias:** o script infere `feature`/`fix` e slug pelo título/labels, lê SPECs vinculadas e cria `changes/<ID>-<desc>/{proposal,tasks}.md` + `docs/tasks/TASK-<ID>-<desc>.md` já no `card-start` (se não existirem). Se não havia checklist na issue/SPEC, crie `changes/<ID>-<desc>/tasks.md` com as subatividades necessárias e execute tudo em seguida sem pausar.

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
