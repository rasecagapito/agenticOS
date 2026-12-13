// Testes v2.3: 4 tiers + effort + arquiteto (Fable 5.2), SDD (specs/), GitHub opcional e painel.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROUTER = path.join(REPO, 'template', 'E-roteador', '.claude', 'router');

const { decide, isOrquestrarCommand, orquestrarTarget, parseOverride } = await import(
  pathToFileURL(path.join(ROUTER, 'decide.mjs')).href
);
const { aplicarPerfilClaudeMax, removerPerfilClaudeMax } = await import(
  pathToFileURL(path.join(ROUTER, 'claude-max.mjs')).href
);
const { readEnvKey } = await import(pathToFileURL(path.join(ROUTER, 'lib.mjs')).href);
const { collectSituacao } = await import(pathToFileURL(path.join(ROUTER, 'state-situacao.mjs')).href);
const specMod = await import(pathToFileURL(path.join(ROUTER, 'spec-engine.mjs')).href);
const orqMod = await import(pathToFileURL(path.join(ROUTER, 'orquestrar-estado.mjs')).href);
const { fichaPadrao, githubAtivo, validarFicha } = await import(
  pathToFileURL(path.join(REPO, 'scripts', 'governanca', 'ficha.mjs')).href
);

const tpl = JSON.parse(fs.readFileSync(path.join(ROUTER, 'config.json'), 'utf8'));

test('4 tiers + effort + perfil Claude Max (arquiteto / Fable 5.2) com proteção de cota', () => {
  // Template padrão tem effort nos 3 tiers
  assert.deepEqual(
    tpl.tiers.map((t) => `${t.agent}:${t.model}:${t.effort}`),
    ['rapido:haiku:xhigh', 'padrao:sonnet:high', 'profundo:opus:high'],
  );

  // Ativar perfil Claude Max adiciona arquiteto/fable mantendo fallback no Opus
  const maxCfg = aplicarPerfilClaudeMax(tpl);
  assert.equal(maxCfg.plan_tier, 'max');
  assert.equal(maxCfg.fallback_tier, 'avancado');
  assert.equal(maxCfg.tiers.length, 4);
  assert.equal(maxCfg.tiers[3].agent, 'arquiteto');
  assert.equal(maxCfg.tiers[3].id, 'supremo');
  assert.equal(maxCfg.tiers[3].model, 'fable');
  assert.equal(maxCfg.tiers[3].effort, 'high');
  assert.ok(maxCfg.extra_questions.fronteira_critica);

  // Overrides explícitos e naturais para arquiteto/fable/supremo (incluindo menções com "agente|modelo")
  assert.equal(parseOverride('nivel:supremo revisar arquitetura', maxCfg.tiers).tierIndex, 3);
  assert.equal(parseOverride('nivel:fable revisar arquitetura', maxCfg.tiers).tierIndex, 3);
  assert.equal(parseOverride('nivel:arquiteto revisar arquitetura', maxCfg.tiers).tierIndex, 3);
  assert.equal(parseOverride('analise o sistema usar o fable', maxCfg.tiers).tierIndex, 3);
  assert.equal(parseOverride('use o arquiteto para desenhar a SPEC', maxCfg.tiers).tierIndex, 3);
  assert.equal(
    parseOverride('quero que vc analise com o agente arquiteto este projeto, verifique falhas, melhorias.', maxCfg.tiers).tierIndex,
    3,
  );
  assert.equal(parseOverride('e para usar o agente arquiteto', maxCfg.tiers).tierIndex, 3);
  assert.equal(parseOverride('use o modelo fable para auditar a arquitetura', maxCfg.tiers).tierIndex, 3);
  assert.equal(
    parseOverride('realiza uma carga com o arquiteto, verificar falhas, ajustar algo que esteja errado ou melhorias sugeridas.', maxCfg.tiers).tierIndex,
    3,
  );
  assert.equal(parseOverride('audite o modulo pelo arquiteto agora', maxCfg.tiers).tierIndex, 3);
  assert.equal(parseOverride('rode no fable essa revisao', maxCfg.tiers).tierIndex, 3);
  assert.equal(parseOverride('execute com o profundo e valide', maxCfg.tiers).tierIndex, 2);
  assert.equal(parseOverride('analise com profundo cuidado o relatorio', maxCfg.tiers), null);
  assert.equal(parseOverride('configure a tela com padrao de cores', maxCfg.tiers), null);

  // /orquestrar padrão fica no profundo (Opus) para proteger cota do Fable; explícito vai ao arquiteto
  assert.equal(isOrquestrarCommand('/orquestrar arquiteto desenhe tudo'), true);
  assert.equal(isOrquestrarCommand('/agentic-os:orquestrar fable revise'), true);
  assert.equal(orquestrarTarget('/orquestrar spec specs/001.md', maxCfg.tiers), 2);
  assert.equal(orquestrarTarget('/orquestrar arquiteto spec specs/001.md', maxCfg.tiers), 3);
  assert.equal(orquestrarTarget('/agentic-os:orquestrar fable revise', maxCfg.tiers), 3);

  // Política de probabilidades: P(arquiteto)=0.40 não sobe (<0.60); P=0.60 ou fronteira_critica>0.75 sobe
  const dFica = decide(maxCfg, {
    escolha: 'profundo',
    confianca: 0.7,
    probabilidades: { rapido: 0.05, padrao: 0.15, profundo: 0.4, arquiteto: 0.4 },
  });
  assert.equal(dFica.subagente, 'profundo');

  const dProb = decide(maxCfg, {
    escolha: 'profundo',
    confianca: 0.5,
    probabilidades: { rapido: 0, padrao: 0.1, profundo: 0.3, arquiteto: 0.6 },
  });
  assert.equal(dProb.subagente, 'arquiteto');

  const dNoul = decide(maxCfg, {
    escolha: 'padrao',
    confianca: 0.8,
    probabilidades: { rapido: 0.1, padrao: 0.7, profundo: 0.1, arquiteto: 0.1 },
    extras: { fronteira_critica: { type: 'noul', noul: 0.8 } },
  });
  assert.equal(dNoul.subagente, 'arquiteto');

  // Fallback de erro nunca vai para Fable
  assert.equal(decide(maxCfg, null, { erro: 'timeout' }).subagente, 'profundo');

  // Remover perfil volta para 3 tiers
  const proCfg = removerPerfilClaudeMax(maxCfg);
  assert.equal(proCfg.plan_tier, 'pro');
  assert.equal(proCfg.tiers.length, 3);
  assert.equal(proCfg.extra_questions.fronteira_critica, undefined);
});

test('spec-engine + orquestrar-estado: SDD contínuo na pasta specs/, sincronia e auto-resgate arquiteto', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-'));
  const criado = specMod.criarSpec(dir, {
    titulo: 'Motor de cobrança',
    objetivo: 'Processar faturas e conciliação',
    criterios: ['Valida schema', 'Testes verdes'],
    tasks: [
      { id: 'T1', titulo: 'Criar validador', responsavel: 'rapido', arquivos_alvo: ['src/val.js'] },
      { id: 'T2', titulo: 'Integrar cobrança', responsavel: 'padrao', dependencias: ['T1'], arquivos_alvo: ['src/cob.js'] },
    ],
  });
  assert.equal(criado.arquivo, 'specs/001-motor-de-cobranca.md');
  assert.ok(fs.existsSync(criado.caminho));

  const parsed = specMod.parseSpec(criado.caminho);
  assert.equal(parsed.id, '001');
  assert.equal(parsed.status, 'pendente');
  assert.equal(parsed.tasks.length, 2);
  assert.deepEqual(parsed.tasks[1].dependencias, ['T1']);

  const estadoFile = path.join(dir, '.agentic-os', 'orquestracao.json');
  const loaded = await specMod.carregarSpecNoOrquestrador(dir, criado.arquivo, estadoFile, {
    github_habilitado: false,
    claude_max: true,
  });
  assert.equal(loaded.tasks_adicionadas, 2);
  assert.equal(loaded.estado.modo_validacao, 'final_spec');
  assert.equal(specMod.parseSpec(criado.caminho).status, 'em_andamento');

  // Concluir T1 -> marca [x] automaticamente no arquivo specs/001-motor-de-cobranca.md
  orqMod.atualizarTask(estadoFile, 'T1', { etapa: 'aguardando_validacao', criterios_ok: [0] });
  const aposT1 = specMod.parseSpec(criado.caminho);
  assert.equal(aposT1.tasks[0].ok, true);
  assert.equal(aposT1.tasks[1].ok, false);

  // T2 falha 3x no Claude Max -> auto-resgate para arquiteto antes de bloquear
  assert.equal(orqMod.atualizarTask(estadoFile, 'T2', { falha: 'erro 1' }).devolver, true);
  assert.equal(orqMod.atualizarTask(estadoFile, 'T2', { falha: 'erro 2' }).devolver, true);
  const resgate = orqMod.atualizarTask(estadoFile, 'T2', { falha: 'erro 3' });
  assert.equal(resgate.devolver, true);
  assert.equal(resgate.escalado_arquiteto, true);
  assert.equal(resgate.task.responsavel, 'arquiteto');
  assert.equal(resgate.task.etapa, 'pendente');

  // Arquiteto resolve T2 -> 100% pronta para validação final pré-main
  orqMod.atualizarTask(estadoFile, 'T2', { etapa: 'aguardando_validacao', criterios_ok: [0, 1] });
  const prog = orqMod.calcularProgresso(JSON.parse(fs.readFileSync(estadoFile, 'utf8')));
  assert.equal(prog.pronto_para_validacao_final, true);
  const rel = orqMod.formatarRelatorio(JSON.parse(fs.readFileSync(estadoFile, 'utf8')));
  assert.match(rel, /SPEC: specs\/001-motor-de-cobranca\.md \| Modo: Local \(sem GitHub\)/);
  assert.match(rel, /aguardando sua validação antes de subir na main/);

  orqMod.encerrar(estadoFile);
  assert.equal(specMod.parseSpec(criado.caminho).status, 'concluida');
  assert.equal(specMod.listarSpecs(dir)[0].percentual, 100);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('governança opcional (github_habilitado) + card-create --spec idempotente', () => {
  const f = fichaPadrao({ repo: 'dono/app', analistas: ['analista'], project: { owner: 'dono', number: 5 } });
  assert.equal(f.github_habilitado, true);
  assert.equal(validarFicha(f).length, 0);
  assert.equal(validarFicha({ ...f, github_habilitado: 'sim' }).length, 1);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gov-spec-'));
  assert.equal(githubAtivo(dir), false);
  fs.mkdirSync(path.join(dir, '.agentic-os'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.agentic-os', 'governanca.json'), JSON.stringify({ ...f, github_habilitado: false }));
  assert.equal(githubAtivo(dir), false);

  f.colunas_ids = { a_fazer: 'opt-afazer', em_andamento: 'opt-and' };
  f.project.id = 'PRJ_1';
  f.project.campo_status_id = 'FLD_1';
  fs.writeFileSync(path.join(dir, '.agentic-os', 'governanca.json'), JSON.stringify(f));
  assert.equal(githubAtivo(dir), true);

  specMod.criarSpec(dir, { titulo: 'Nova tela fiscal', criterios: ['Passa no build'] });
  const fakeGh = path.join(dir, 'fake-gh.mjs');
  fs.writeFileSync(
    fakeGh,
    [
      'const args = process.argv.slice(2);',
      'if (args[0] === "issue" && args[1] === "create") { console.log("https://github.com/dono/app/issues/42"); process.exit(0); }',
      'if (args[0] === "project" && args[1] === "item-add") { console.log(JSON.stringify({ id: "ITEM_42" })); process.exit(0); }',
      'if (args[0] === "project" && args[1] === "item-edit") { console.log("{}"); process.exit(0); }',
      'process.exit(0);',
    ].join('\n'),
  );

  const env = { ...process.env, AGENTIC_OS_GH_FAKE: fakeGh };
  const cli = (extra) =>
    spawnSync(process.execPath, [path.join(REPO, 'scripts', 'github-setup.mjs'), 'card-create', '--spec', 'specs/001-nova-tela-fiscal.md', ...extra], {
      cwd: dir,
      env,
      encoding: 'utf8',
    });

  const dry = JSON.parse(cli(['--dry-run']).stdout);
  assert.equal(dry.dry_run, true);
  assert.equal(dry.titulo, 'Nova tela fiscal');

  const criado = JSON.parse(cli([]).stdout);
  assert.equal(criado.ok, true);
  assert.equal(criado.reutilizado, false);
  assert.equal(criado.id, 42);
  assert.equal(specMod.parseSpec(path.join(dir, 'specs', '001-nova-tela-fiscal.md')).card_id, 42);

  // 2ª chamada reutiliza o mesmo cartão sem criar outro
  const segunda = JSON.parse(cli([]).stdout);
  assert.equal(segunda.reutilizado, true);
  assert.equal(segunda.id, 42);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('install-router --claude-max / --sem-claude-max + painel fable-5-2', () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-max-'));
  const rMax = spawnSync(
    process.execPath,
    [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check', '--claude-max'],
    { encoding: 'utf8' },
  );
  assert.equal(rMax.status, 0, rMax.stderr);
  assert.ok(fs.existsSync(path.join(proj, '.claude', 'agents', 'arquiteto.md')));
  assert.match(fs.readFileSync(path.join(proj, '.claude', 'agents', 'arquiteto.md'), 'utf8'), /^model: fable\neffort: high$/m);
  assert.match(fs.readFileSync(path.join(proj, '.claude', 'agents', 'rapido.md'), 'utf8'), /^model: haiku\neffort: xhigh$/m);
  assert.ok(fs.existsSync(path.join(proj, '.claude', 'commands', 'spec.md')));

  // Desativar remove arquiteto.md
  const rPro = spawnSync(
    process.execPath,
    [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check', '--sem-claude-max'],
    { encoding: 'utf8' },
  );
  assert.equal(rPro.status, 0, rPro.stderr);
  assert.ok(!fs.existsSync(path.join(proj, '.claude', 'agents', 'arquiteto.md')));

  // Painel atualizado para fable-5-2, orquestrar e lista dinâmica de agentes (inclui arquiteto)
  const painelSrc = fs.readFileSync(path.join(REPO, 'plugins', 'agentic-os-painel', 'hooks', 'register.tsx'), 'utf8');
  assert.match(painelSrc, /fable-5-2.*input: 8, output: 40/);
  assert.match(painelSrc, /e\.origem === 'orquestrar'/);
  assert.match(painelSrc, /agentesParaExibir/);

  fs.rmSync(proj, { recursive: true, force: true });
});

test('readEnvKey: respeita env explícito, usa HKCU/HKLM no win32 e ignora registro no linux', () => {
  let queried = 0;
  const regQuery = (hive) => {
    queried++;
    if (hive.startsWith('HKCU')) return '\r\n    TYPESAFE_API_KEY    REG_SZ    chave_hkcu_teste\r\n';
    return '\r\n    TYPESAFE_API_KEY    REG_SZ    chave_hklm_teste\r\n';
  };

  // Presente em env -> não consulta registro
  assert.equal(readEnvKey('TYPESAFE_API_KEY', { env: { TYPESAFE_API_KEY: '  direta  ' }, platform: 'win32', regQuery }), 'direta');
  assert.equal(queried, 0);

  // Explicitamente vazia '' em env -> respeita override vazio (não consulta registro)
  assert.equal(readEnvKey('TYPESAFE_API_KEY', { env: { TYPESAFE_API_KEY: '' }, platform: 'win32', regQuery }), '');
  assert.equal(queried, 0);

  // Ausente em env no win32 -> lê HKCU
  assert.equal(readEnvKey('TYPESAFE_API_KEY', { env: {}, platform: 'win32', regQuery }), 'chave_hkcu_teste');
  assert.equal(queried, 1);

  // HKCU vazio -> fallback HKLM
  assert.equal(
    readEnvKey('TYPESAFE_API_KEY', {
      env: {},
      platform: 'win32',
      regQuery: (h) => (h.startsWith('HKLM') ? 'TYPESAFE_API_KEY REG_EXPAND_SZ chave_hklm' : ''),
    }),
    'chave_hklm',
  );

  // Linux não consulta registro
  assert.equal(readEnvKey('TYPESAFE_API_KEY', { env: {}, platform: 'linux', regQuery }), '');
});

test('collectSituacao lê branch rápido via .git/HEAD e config usa timeout_ms 1500', () => {
  assert.equal(tpl.state_command.timeout_ms, 1500);
  const sit = collectSituacao(REPO);
  assert.ok(sit.branch && sit.branch.length > 0);
  assert.ok(['main', 'feature', 'fix', 'outro'].includes(sit.tipo_branch));
});
