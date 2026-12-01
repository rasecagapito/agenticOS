// Testes da Governança Chat-First (v2.1.0): aprovação pelo chat, gate local sem Supervisor obrigatório e merge com conclusão automática.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GOV = path.join(REPO, 'scripts', 'governanca');
const imp = (m) => import(pathToFileURL(path.join(GOV, m)).href);
const FAKE = path.join(REPO, 'scripts', 'tests', 'fixtures', 'fake-gh.mjs');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'chatgov-'));
Object.assign(process.env, {
  HOME: TMP, USERPROFILE: TMP, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_NOSYSTEM: '1',
});

function cenario(regras) {
  const dir = fs.mkdtempSync(path.join(TMP, 'gh-'));
  const arq = path.join(dir, 'cenario.json');
  const log = path.join(dir, 'chamadas.jsonl');
  fs.writeFileSync(arq, JSON.stringify(regras));
  Object.assign(process.env, { AGENTIC_OS_GH_FAKE: FAKE, AGENTIC_OS_GH_SCENARIO: arq, AGENTIC_OS_GH_LOG: log });
  delete process.env.AGENTIC_OS_GH_BIN;
  const chamadas = () =>
    fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { chamadas };
}
const ok = (re, json) => ({ re, stdout: typeof json === 'string' ? json : JSON.stringify(json) });
const falha = (re, stderr) => ({ re, code: 1, stderr });

function repoGit() {
  const dir = fs.mkdtempSync(path.join(TMP, 'git-'));
  const g = (...a) => {
    const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
    if (r.status) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), 'x\n');
  g('add', '.');
  g('commit', '-qm', 'init');
  g('remote', 'add', 'origin', 'https://github.com/dono/app.git');
  return { dir, g };
}

function repoComBare() {
  const bare = fs.mkdtempSync(path.join(TMP, 'bare-'));
  spawnSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const dir = fs.mkdtempSync(path.join(TMP, 'proj-'));
  const g = (...a) => {
    const r = spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
    if (r.status) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), 'x\n');
  fs.writeFileSync(path.join(dir, '.gitignore'), '.agentic-os/\n');
  g('add', '.');
  g('commit', '-qm', 'init');
  g('remote', 'add', 'origin', bare);
  g('push', '-q', 'origin', 'main');
  return { dir, bare, g };
}

test('modo chat: protecaoModoChat destrava 2ª conta e apply não exige HOM/PRD nem trava em plano gratuito', async () => {
  const { fichaPadrao } = await imp('ficha.mjs');
  const { protecaoModoChat, diffProtecaoChat } = await imp('protecao.mjs');
  const { aplicar } = await imp('apply.mjs');

  const atualTravada = {
    required_status_checks: { strict: true, checks: [{ context: 'ci', app_id: -1 }] },
    enforce_admins: { enabled: true },
    required_pull_request_reviews: { required_approving_review_count: 1 },
    allow_force_pushes: { enabled: false },
    allow_deletions: { enabled: false },
  };
  const nova = protecaoModoChat(atualTravada);
  assert.equal(nova.enforce_admins, false);
  assert.equal(nova.required_pull_request_reviews, null);
  assert.equal(nova.allow_force_pushes, false);
  assert.equal(nova.allow_deletions, false);
  const mudancas = diffProtecaoChat(atualTravada, nova);
  assert.ok(mudancas.some((l) => l.includes('Review externa obrigatória no GitHub: true → false')));
  assert.ok(mudancas.some((l) => l.includes('Trava para admins: true → false')));

  const { dir } = repoGit();
  const c = cenario([
    ok('^api user$', { login: 'dono' }),
    ok('^api users/dono$', { id: 1, login: 'dono' }),
    ok('^api repos/dono/app/collaborators/dono$', ''),
    ok('^api repos/dono/app$', { default_branch: 'main', private: true, owner: { type: 'User' } }),
    falha('^api repos/dono/app/branches/main/protection$', 'Upgrade to GitHub Pro or make this repository public (HTTP 403)'),
    ok('^api repos/dono/app/environments\\?per_page=100$', { total_count: 0, environments: [] }),
    ok('^project list', { projects: [{ number: 3, title: 'App', url: 'https://github.com/users/dono/projects/3', id: 'PVT_1' }] }),
    ok('^project field-list 3', { fields: [{ id: 'FLD_S', name: 'Status', type: 'ProjectV2SingleSelectField' }] }),
    ok('^api graphql -f query=query', {
      data: { node: { options: [{ id: 'o1', name: 'Backlog', color: 'GRAY', description: '' }, { id: 'o2', name: 'A Fazer', color: 'BLUE', description: '' }, { id: 'o3', name: 'Em andamento', color: 'YELLOW', description: '' }, { id: 'o4', name: 'Em validação', color: 'PURPLE', description: '' }, { id: 'o5', name: 'Concluído', color: 'GREEN', description: '' }] } },
    }),
  ]);
  const f = fichaPadrao({ repo: 'dono/app', modo_colunas: 'scrum', project: { owner: 'dono', number: 3, url: 'https://github.com/users/dono/projects/3', id: 'PVT_1', campo_status_id: 'FLD_S' }, analistas: ['dono'] });
  const res = aplicar(dir, f, { dryRun: true });
  assert.equal(res.ok, true);
  // Sem deploy_hom/deploy_prd, não planeja criação de environments
  assert.equal(res.acoes.some((a) => a.tipo === 'ambiente'), false);
  // Em modo chat, plano gratuito não lança PLANO_SEM_PROTECAO
  assert.equal(c.chamadas().some((x) => x.args.includes('PUT')), false);
});

test('modo chat: fluxo completo card-start -> commit -> card-pr (sem Supervisor obrigatório) -> card-merge --frase -> Concluído', async () => {
  const { fichaPadrao } = await imp('ficha.mjs');
  const { cardStart, cardPr } = await imp('cartao.mjs');
  const { cardMerge } = await imp('merge.mjs');
  const { dir, bare, g } = repoComBare();
  const bareRemote = {
    'refs/heads/feature/101-login-chat': () => spawnSync('git', ['rev-parse', 'feature/101-login-chat'], { cwd: bare, encoding: 'utf8' }).stdout.trim(),
  };

  const f = fichaPadrao({
    repo: 'dono/app',
    modo_colunas: 'scrum',
    project: { owner: 'dono', number: 3, url: 'https://github.com/users/dono/projects/3', id: 'PVT_1', campo_status_id: 'FLD_S' },
    colunas_ids: { backlog: 'o1', a_fazer: 'o2', em_andamento: 'o3', em_validacao: 'o4', concluido: 'o5' },
    analistas: ['dono'],
    comando_testes: 'node -e "process.exit(0)"',
  });

  // 1. card-start em A Fazer
  cenario([
    ok('^project item-list 3', { items: [{ id: 'ITEM_101', status: 'A Fazer', content: { number: 101, title: 'Login chat', repository: 'dono/app' } }] }),
    ok('^project item-edit', {}),
  ]);
  const s = cardStart(dir, f, 101, { tipo: 'feature', desc: 'login-chat' });
  assert.equal(s.ok, true);
  assert.equal(g('branch', '--show-current'), 'feature/101-login-chat');

  // 2. Trabalho na branch + proposal
  fs.mkdirSync(path.join(dir, 'changes', '101-login-chat'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'changes', '101-login-chat', 'proposal.md'), '## Cartão: #101\n\n## Porquê\nPermitir login rápido.\n\n## Critérios de aceite\n- Funciona\n');
  fs.writeFileSync(path.join(dir, 'app.js'), 'export const ok = true;\n');
  g('add', 'changes/101-login-chat/proposal.md', 'app.js');
  g('commit', '-qm', '[#101] Implementa login chat');

  // 3. card-pr no modo chat: NÃO exige Supervisor, roda gate local, abre PR e move para Em validação
  const cPr = cenario([
    ok('^project item-list 3', { items: [{ id: 'ITEM_101', status: 'Em andamento', content: { number: 101, title: 'Login chat', repository: 'dono/app' } }] }),
    ok('^pr list', []),
    ok('^pr create', 'https://github.com/dono/app/pull/15'),
    ok('^issue comment 101', ''),
    ok('^project item-edit', {}),
  ]);
  const prRes = cardPr(dir, f, 101, { atribuicao: 'Co-Authored-By: Claude <noreply@anthropic.com>' });
  assert.equal(prRes.ok, true);
  assert.equal(prRes.situacao, 'merge_pendente');
  assert.equal(prRes.pr, 'https://github.com/dono/app/pull/15');
  const prCreateCall = cPr.chamadas().find((x) => x.args[0] === 'pr' && x.args[1] === 'create');
  assert.match(prCreateCall.body_file, /## Escopo/);
  assert.match(prCreateCall.body_file, /## Como foi testado/);
  assert.match(prCreateCall.body_file, /merge pendente/);
  assert.match(prCreateCall.body_file, /Co-Authored-By: Claude/);
  // Moveu cartão para Em validação (o4)
  assert.ok(cPr.chamadas().some((x) => x.args[1] === 'item-edit' && x.args.includes('o4')));

  // Se teste falhar, card-pr bloqueia com GATE_FALHOU
  assert.throws(
    () => cardPr(dir, { ...f, comando_testes: 'node -e "process.exit(1)"' }, 101),
    (e) => e.codigo === 'GATE_FALHOU',
  );

  // 4. card-merge sem --frase → CONFIRMACAO_CHAT
  const headAtual = g('rev-parse', 'HEAD');
  cenario([
    ok('^project item-list 3', { items: [{ id: 'ITEM_101', status: 'Em validação', content: { number: 101, title: 'Login chat', repository: 'dono/app' } }] }),
  ]);
  assert.throws(() => cardMerge(dir, f, 101, {}), (e) => e.codigo === 'CONFIRMACAO_CHAT');

  // 5. card-merge com commit antigo diferente do HEAD → ASSINATURA_DE_OUTRO_COMMIT
  cenario([
    ok('^project item-list 3', { items: [{ id: 'ITEM_101', status: 'Em validação', content: { number: 101, title: 'Login chat', repository: 'dono/app' } }] }),
    ok('^pr list', [{ number: 15, url: 'https://github.com/dono/app/pull/15', title: '[#101] Login chat', state: 'OPEN', isDraft: false, baseRefName: 'main', headRefName: 'feature/101-login-chat', headRefOid: headAtual, mergeable: 'MERGEABLE', body: 'corpo' }]),
    ok('^pr view', { number: 15, url: 'https://github.com/dono/app/pull/15', title: '[#101] Login chat', state: 'OPEN', isDraft: false, baseRefName: 'main', headRefName: 'feature/101-login-chat', headRefOid: headAtual, mergeable: 'MERGEABLE', body: 'corpo' }),
  ]);
  assert.throws(
    () => cardMerge(dir, f, 101, { frase: 'aprovado, pode fazer o merge', commit: 'deadbeef' }),
    (e) => e.codigo === 'ASSINATURA_DE_OUTRO_COMMIT',
  );

  // 6. card-merge com frase literal do usuário → registra aprovação, squash merge, apaga branch, move para Concluído e fecha issue
  const cMerge = cenario([
    ok('^project item-list 3', { items: [{ id: 'ITEM_101', status: 'Em validação', content: { number: 101, title: 'Login chat', repository: 'dono/app' } }] }),
    ok('^pr list', [{ number: 15, url: 'https://github.com/dono/app/pull/15', title: '[#101] Login chat', state: 'OPEN', isDraft: false, baseRefName: 'main', headRefName: 'feature/101-login-chat', headRefOid: headAtual, mergeable: 'MERGEABLE', body: 'corpo' }]),
    ok('^pr view .*--json number,url,title', { number: 15, url: 'https://github.com/dono/app/pull/15', title: '[#101] Login chat', state: 'OPEN', isDraft: false, baseRefName: 'main', headRefName: 'feature/101-login-chat', headRefOid: headAtual, mergeable: 'MERGEABLE', body: 'corpo' }),
    ok('^pr checks', '[]'),
    ok('^pr edit', ''),
    ok('^pr merge', ''),
    ok('^pr view .*--json mergeCommit', { mergeCommit: { oid: 'squash999888777' } }),
    ok('^api -X DELETE repos/dono/app/git/refs/heads/feature/101-login-chat', ''),
    ok('^issue comment 101', ''),
    ok('^project item-edit', ''),
    ok('^issue close 101', ''),
  ]);
  const m = cardMerge(dir, f, 101, { frase: 'aprovado, pode fazer o merge', aprovadoPor: 'dono' });
  assert.equal(m.ok, true);
  assert.equal(m.situacao, 'integrado');
  assert.equal(m.aprovado_por, 'dono');
  assert.equal(m.frase, 'aprovado, pode fazer o merge');
  assert.equal(m.concluido, true);
  assert.equal(m.issue_fechada, true);
  const mergeCall = cMerge.chamadas().find((x) => x.args[0] === 'pr' && x.args[1] === 'merge');
  assert.match(mergeCall.body_file, /aprovado, pode fazer o merge/);
  assert.match(mergeCall.body_file, /dono/);
  assert.ok(cMerge.chamadas().some((x) => x.args[1] === 'item-edit' && x.args.includes('o5')));
  assert.ok(cMerge.chamadas().some((x) => x.args[0] === 'issue' && x.args[1] === 'close'));
  assert.equal(g('branch', '--show-current'), 'main');
  assert.ok(bareRemote['refs/heads/feature/101-login-chat']());
});

test('install-governanca no modo chat instala git-pr-merge.md e não cria CODEOWNERS bloqueante', async () => {
  const { fichaPadrao } = await imp('ficha.mjs');
  const { dir } = repoGit();
  const f = fichaPadrao({ repo: 'dono/app', modo_colunas: 'scrum', project: { owner: 'dono', number: 3 }, analistas: ['dono'] });
  const arq = path.join(fs.mkdtempSync(path.join(TMP, 'f-')), 'ficha.json');
  fs.writeFileSync(arq, JSON.stringify(f));
  const r = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-governanca.mjs'), dir, '--ficha-json', arq], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.ok(fs.existsSync(path.join(dir, 'automation', 'procedures', 'git-pr-merge.md')));
  assert.equal(fs.existsSync(path.join(dir, '.github', 'CODEOWNERS')), false);
});

test('cartão macro + SPECs + subatividades: extrai, gera tasks.md automático e bloqueia PR até concluir 100%', async () => {
  const { fichaPadrao } = await imp('ficha.mjs');
  const { cardInspect, cardPr, cardStart, extrairContextoIssue } = await imp('cartao.mjs');
  const { dir, g } = repoComBare();

  // Cria duas SPECs no repo com subatividades (e uma repetida com a issue para testar deduplicação)
  fs.mkdirSync(path.join(dir, 'docs', 'specs'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'docs', 'specs', 'doc-api.md'),
    '# SPEC API\n- [ ] Escrever guia da API\n- [ ] Adicionar exemplos de payloads\n',
  );
  fs.writeFileSync(
    path.join(dir, 'docs', 'specs', 'doc-ui.md'),
    '# SPEC UI\n- [ ] Documentar telas\n',
  );
  g('add', 'docs/specs/doc-api.md', 'docs/specs/doc-ui.md');
  g('commit', '-qm', 'docs: adiciona specs');
  g('push', '-q', 'origin', 'main');

  const bodyIssue = [
    'Cartão de documentação geral',
    'SPECs: `docs/specs/doc-api.md`, [UI](docs/specs/doc-ui.md)',
    '',
    '## Subatividades',
    '- [ ] Escrever guia da API',
    '- [ ] Atualizar README principal',
  ].join('\n');

  const ctx = extrairContextoIssue(bodyIssue, dir);
  assert.deepEqual(ctx.specs, ['docs/specs/doc-api.md', 'docs/specs/doc-ui.md']);
  assert.deepEqual(
    ctx.subatividades.map((s) => s.texto),
    ['Escrever guia da API', 'Atualizar README principal', 'Adicionar exemplos de payloads', 'Documentar telas'],
  );

  const f = fichaPadrao({
    repo: 'dono/app',
    modo_colunas: 'scrum',
    project: { owner: 'dono', number: 3, url: 'https://github.com/users/dono/projects/3', id: 'PVT_1', campo_status_id: 'FLD_S' },
    colunas_ids: { backlog: 'o1', a_fazer: 'o2', em_andamento: 'o3', em_validacao: 'o4', concluido: 'o5' },
    analistas: ['dono'],
    comando_testes: 'node -e "process.exit(0)"',
  });

  cenario([
    ok('^project item-list 3', { items: [{ id: 'ITEM_202', status: 'A Fazer', content: { number: 202, title: 'Documentação geral do projeto', repository: 'dono/app' } }] }),
    ok('^issue view 202', { number: 202, title: 'Documentação geral do projeto', body: bodyIssue, labels: [] }),
    ok('^project item-edit', {}),
  ]);

  const insp = cardInspect(dir, f, 202);
  assert.equal(insp.tipo_sugerido, 'feature');
  assert.equal(insp.specs.length, 2);
  assert.equal(insp.subatividades.length, 4);

  // cardStart sem --tipo nem --desc: infere automaticamente e cria TASK + proposal.md + tasks.md
  const st = cardStart(dir, f, 202);
  assert.equal(st.tipo, 'feature');
  assert.equal(st.specs.length, 2);
  assert.equal(st.subatividades.length, 4);
  const pastaChange = path.join(dir, 'changes', '202-documentacao-geral-do-projeto');
  assert.ok(fs.existsSync(path.join(pastaChange, 'proposal.md')));
  assert.ok(fs.existsSync(path.join(pastaChange, 'tasks.md')));
  const taskTxt = fs.readFileSync(path.join(dir, st.task), 'utf8');
  assert.match(taskTxt, /## SPECs vinculadas/);
  assert.match(taskTxt, /## Subatividades/);

  // Com subatividades [ ] abertas, cardPr bloqueia com SUBATIVIDADES_PENDENTES
  assert.throws(() => cardPr(dir, f, 202), (e) => e.codigo === 'SUBATIVIDADES_PENDENTES');

  // Marca todas as subatividades como [x], commita e abre PR com sucesso
  const tasksFeito = fs.readFileSync(path.join(pastaChange, 'tasks.md'), 'utf8').replace(/- \[ \]/g, '- [x]');
  fs.writeFileSync(path.join(pastaChange, 'tasks.md'), tasksFeito);
  g('add', 'changes/202-documentacao-geral-do-projeto/tasks.md');
  g('commit', '-qm', '[#202] Conclui todas as subatividades das SPECs');

  cenario([
    ok('^project item-list 3', { items: [{ id: 'ITEM_202', status: 'Em andamento', content: { number: 202, title: 'Documentação geral do projeto', repository: 'dono/app' } }] }),
    ok('^pr list', []),
    ok('^pr create', 'https://github.com/dono/app/pull/22'),
    ok('^issue comment 202', ''),
    ok('^project item-edit', {}),
  ]);
  const prOk = cardPr(dir, f, 202);
  assert.equal(prOk.ok, true);
  assert.equal(prOk.situacao, 'merge_pendente');
});

