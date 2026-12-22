// Testes do Roteador de Modelos. Rodar: node --test scripts/tests/
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ROUTER = path.join(REPO, 'template', 'E-roteador', '.claude', 'router');
const { decide, isBypass, parseOverride, nextTier } = await import(pathToFileURL(path.join(ROUTER, 'decide.mjs')).href);
// cfg = config da v1.6.0 (retrocompatibilidade); tpl = template atual (v1.7, projetos novos).
// Isola os testes dos settings reais do usuário (~/.claude), que mudam o comportamento do instalador.
const TEST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador-home-'));
process.env.HOME = TEST_HOME;
process.env.USERPROFILE = TEST_HOME;
// Rodando dentro do Claude Code, a sessão real vazaria para os scripts testados.
delete process.env.CLAUDE_CODE_SESSION_ID;
delete process.env.CLAUDE_SESSION_ID;

const FIXTURE_V16 = path.join(REPO, 'scripts', 'tests', 'fixtures', 'config-v1.6.json');
const cfg = JSON.parse(fs.readFileSync(FIXTURE_V16, 'utf8'));
const tpl = JSON.parse(fs.readFileSync(path.join(ROUTER, 'config.json'), 'utf8'));
const pick = (nivel, confianca, risco) => decide(cfg, { nivel, confianca, risco }).subagente;

test('decide: nível base', () => {
  assert.equal(pick('simples', 0.9, 0.1), 'rapido');
  assert.equal(pick('rotina', 0.9, 0.1), 'padrao');
  assert.equal(pick('dificil', 0.9, 0.1), 'profundo');
});

test('decide modo jev: vale a escolha do Jev', () => {
  const jev = (escolha, confianca, risco = 0.9) => decide(cfg, { escolha, confianca, risco });
  assert.equal(jev('rapido', 0.9).subagente, 'rapido'); // risco alto não sobe no modo jev
  assert.equal(jev('padrao', 0.8).subagente, 'padrao');
  assert.equal(jev('rapido', 0.55).subagente, 'padrao'); // confiança baixa sobe 1
  assert.equal(jev('rapido', 0.6).subagente, 'rapido');
  assert.equal(jev('profundo', 0.1).subagente, 'profundo'); // teto
  assert.equal(jev('xpto', 0.99).subagente, 'profundo'); // desconhecido → mais forte
  assert.match(jev('rapido', 0.55).justificativa, /^jev=rapido; conf \.55<\.60 \+1 → padrao$/);
});

test('buildQuestions: modo jev x regras e contexto anterior', async () => {
  const { buildQuestions } = await import(pathToFileURL(path.join(ROUTER, 'route.mjs')).href);
  const q = buildQuestions(cfg, true);
  assert.deepEqual(Object.keys(q.subagente.criteria), ['rapido', 'padrao', 'profundo']);
  assert.match(q.subagente.instructions, /anterior/);
  assert.doesNotMatch(buildQuestions(cfg, false).subagente.instructions, /anterior/);
  const r = buildQuestions({ ...cfg, decision_mode: 'regras' }, false);
  assert.ok(r.nivel && !r.subagente);
});

test('decide: risco > 0.7 sobe um nível (0.7 exato não sobe)', () => {
  assert.equal(pick('simples', 0.9, 0.8), 'padrao');
  assert.equal(pick('simples', 0.9, 0.7), 'rapido');
});

test('decide: confiança < 0.6 sobe um nível (0.6 exato não sobe)', () => {
  assert.equal(pick('simples', 0.5, 0.1), 'padrao');
  assert.equal(pick('simples', 0.6, 0.1), 'rapido');
});

test('decide: bumps acumulam e respeitam o teto', () => {
  assert.equal(pick('simples', 0.5, 0.8), 'profundo');
  const d = decide(cfg, { nivel: 'rotina', confianca: 0.5, risco: 0.9 });
  assert.equal(d.subagente, 'profundo');
  assert.match(d.justificativa, /teto/);
  assert.equal(pick('dificil', 0.1, 0.99), 'profundo');
});

test('decide: falha do classificador → fallback profundo', () => {
  const d = decide(cfg, null, { erro: 'HTTP 401' });
  assert.equal(d.subagente, 'profundo');
  assert.equal(d.origem, 'fallback');
  assert.match(d.justificativa, /HTTP 401/);
});

test('decide: classe desconhecida → mais forte', () => {
  assert.equal(pick('???', 0.9, 0.1), 'profundo');
});

test('override e bypass', () => {
  const ov = parseOverride('nivel:avançado conserte o login', cfg.tiers);
  assert.deepEqual(ov, { tierIndex: 2, prompt: 'conserte o login' });
  assert.equal(parseOverride('nivel:basico troque a cor', cfg.tiers).tierIndex, 0);
  assert.equal(parseOverride('nivel:xpto algo', cfg.tiers), null);
  assert.equal(decide(cfg, null, { override: 1 }).subagente, 'padrao');
  assert.ok(isBypass('!ls'));
  assert.ok(isBypass('  /status'));
  assert.ok(!isBypass('mude a cor'));
  assert.ok(isBypass('<task-notification> <task-id>x</task-id>'));
  assert.ok(isBypass('<command-name>/status</command-name>'));
});

test('nextTier', () => {
  assert.equal(nextTier(cfg.tiers, 'rapido').agent, 'padrao');
  assert.equal(nextTier(cfg.tiers, 'profundo'), null);
});

// ---- Ponta a ponta: instala num projeto temporário e simula o Jev ----

function mockJev(handler) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        // Cabeçalhos do tamanho dos de um serviço real: com resposta mínima, a falha de saída da 2.3.6 não aparece.
        for (let i = 0; i < 20; i++) res.setHeader(`x-teste-${i}`, 'v'.repeat(100));
        handler(req, JSON.parse(b || '{}'), res);
      });
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

function runHook(proj, prompt, env = {}, sessao = 't') {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(proj, '.claude', 'router', 'route.mjs')], {
      env: { ...process.env, ...env },
    });
    let out = '';
    let err = '';
    p.stdout.on('data', (c) => (out += c));
    p.stderr.on('data', (c) => (err += c));
    // O código importa: um gancho que aborta depois de escrever o JSON passaria despercebido.
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`o gancho saiu com ${code}: ${err}`))));
    p.stdin.end(JSON.stringify({ prompt, session_id: sessao, cwd: proj }));
  });
}

const lastEntry = (proj) => {
  const lines = fs.readFileSync(path.join(proj, '.claude', 'router', 'decisions.jsonl'), 'utf8').trim().split('\n');
  return JSON.parse(lines.at(-1));
};

test('e2e: instalador + hook + log + statusline', async (t) => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador proj-'));
  fs.writeFileSync(path.join(proj, 'CLAUDE.md'), '# Projeto X\nBarbearia com agendamento online.\n');
  fs.mkdirSync(path.join(proj, '.claude', 'router'), { recursive: true });
  // projeto já tinha o roteador v1.6.0: o update não pode mudar o comportamento
  fs.copyFileSync(FIXTURE_V16, path.join(proj, '.claude', 'router', 'config.json'));
  fs.writeFileSync(
    path.join(proj, '.claude', 'settings.json'),
    JSON.stringify({ permissions: { allow: ['Read(*)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo x' }] }] } }),
  );

  const inst = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check'], { encoding: 'utf8' });
  assert.equal(inst.status, 0, inst.stderr);
  if (!process.env.TYPESAFE_API_KEY) {
    // sem chave: instalador explica onde obter e como definir
    assert.match(inst.stdout, /TYPESAFE_API_KEY não definida/);
    assert.match(inst.stdout, /console\.typesafe\.ai\/keys/);
  }

  // settings: preserva o existente, adiciona model + hook
  const s = JSON.parse(fs.readFileSync(path.join(proj, '.claude', 'settings.json'), 'utf8'));
  assert.equal(s.model, 'haiku');
  assert.deepEqual(s.permissions.allow, ['Read(*)']);
  assert.equal(s.hooks.Stop.length, 1);
  assert.equal(s.hooks.UserPromptSubmit.length, 1);
  for (const a of ['rapido', 'padrao', 'profundo']) assert.ok(fs.existsSync(path.join(proj, '.claude', 'agents', `${a}.md`)));
  assert.match(fs.readFileSync(path.join(proj, '.claude', 'agents', 'profundo.md'), 'utf8'), /^model: opus$/m);
  const brain = fs.readFileSync(path.join(proj, 'CLAUDE.md'), 'utf8');
  assert.match(brain, /Barbearia/);
  assert.equal(brain.split('agentic-os:router:start').length, 2);

  const upCfg = JSON.parse(fs.readFileSync(path.join(proj, '.claude', 'router', 'config.json'), 'utf8'));
  for (const k of ['instructions_choice', 'policy', 'rules', 'continuacao', 'risk_question', 'state_command']) {
    assert.ok(!(k in upCfg), `update não deve ativar ${k}`);
  }
  assert.match(inst.stdout, /opcionais da v1\.7/);

  // idempotente: 2ª execução não duplica hook nem bloco
  spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check']);
  const s2 = JSON.parse(fs.readFileSync(path.join(proj, '.claude', 'settings.json'), 'utf8'));
  assert.equal(s2.hooks.UserPromptSubmit.length, 1);
  assert.equal(fs.readFileSync(path.join(proj, 'CLAUDE.md'), 'utf8').split('agentic-os:router:start').length, 2);

  // mock do Jev
  let lastBody = null;
  let reply = { escolha: 'profundo', nivel: 'dificil', conf: 0.91, risco: 0.34 };
  const srv = await mockJev((req, body, res) => {
    lastBody = body;
    if (req.headers.authorization === 'Bearer k500') {
      res.writeHead(500).end('{}');
      return;
    }
    if (req.headers.authorization !== 'Bearer k') {
      res.writeHead(401).end('{}');
      return;
    }
    const answers = { risco: { type: 'noul', noul: reply.risco } };
    if (body.questions.subagente) {
      answers.subagente = { type: 'choice', choice: reply.escolha, probabilities: {}, confidence: reply.conf };
    } else {
      answers.nivel = { type: 'choice', choice: reply.nivel, probabilities: {}, confidence: reply.conf };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ model: 'jev-1.13.0', answers }));
  });
  t.after(() => srv.close());
  const cfgPath = path.join(proj, '.claude', 'router', 'config.json');
  const pc = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  pc.classifier.endpoint = `http://127.0.0.1:${srv.address().port}/v1/systemone`;
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  const statusline = () =>
    spawnSync(process.execPath, [path.join(proj, '.claude', 'router', 'statusline.mjs')], {
      input: '{}',
      encoding: 'utf8',
      env: { ...process.env, HOME: proj, USERPROFILE: proj },
    }).stdout;

  // modo jev (padrão): Jev escolhe profundo
  let out = JSON.parse(await runHook(proj, 'race condition no agendamento', { TYPESAFE_API_KEY: 'k' }));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.match(out.hookSpecificOutput.additionalContext, /jev escolheu=profundo/);
  assert.equal(lastBody.questions.subagente.type, 'choice');
  assert.equal(lastBody.questions.risco.type, 'noul');
  assert.match(lastBody.state.projeto, /Barbearia/);
  assert.equal(lastBody.state.anterior, undefined); // 1ª mensagem da sessão
  assert.deepEqual(Object.keys(lastBody.state), ['pedido', 'projeto']); // state da v1.6.0
  const { LEGACY_INSTRUCTIONS } = await import(pathToFileURL(path.join(ROUTER, 'route.mjs')).href);
  assert.equal(lastBody.questions.subagente.instructions, LEGACY_INSTRUCTIONS); // texto da v1.6.0
  assert.deepEqual(Object.keys(lastBody.questions), ['subagente', 'risco']);
  let e = lastEntry(proj);
  assert.equal(e.subagente, 'profundo');
  assert.equal(e.escolha_jev, 'profundo');
  assert.equal(e.confianca, 0.91);
  assert.ok(e.jev_ms >= 0);
  assert.equal(statusline(), 'roteador: jev 0.91 → profundo (Opus)');

  // resposta curta leva o pedido anterior ao Jev
  await runHook(proj, 'sim, pode seguir', { TYPESAFE_API_KEY: 'k' });
  assert.deepEqual(lastBody.state.anterior, { subagente: 'profundo', pedido: 'race condition no agendamento' });
  assert.match(lastBody.questions.subagente.instructions, /anterior/);

  // Jev inseguro (conf 0.5) escolhe rapido → sobe para padrao
  reply = { escolha: 'rapido', conf: 0.5, risco: 0.1 };
  out = JSON.parse(await runHook(proj, 'troque o título', { TYPESAFE_API_KEY: 'k' }));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="padrao"/);
  assert.equal(statusline(), 'roteador: jev rapido 0.50 ↑ padrao (Sonnet)');

  // modo regras (opcional): simples + risco alto → padrao
  pc.decision_mode = 'regras';
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  reply = { nivel: 'dificil', conf: 0.91, risco: 0.34 };
  await runHook(proj, 'race condition no agendamento', { TYPESAFE_API_KEY: 'k' });
  assert.ok(lastBody.questions.nivel && !lastBody.questions.subagente);
  assert.equal(statusline(), 'roteador: dificil, 0.91, profundo (Opus)');
  reply = { nivel: 'simples', conf: 0.95, risco: 0.8 };
  out = JSON.parse(await runHook(proj, 'troque a cor do botão', { TYPESAFE_API_KEY: 'k' }));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="padrao"/);

  // chave inválida → 401 → profundo + aviso ao humano (1x por sessão)
  out = JSON.parse(await runHook(proj, 'troque a cor do botão', { TYPESAFE_API_KEY: 'errada' }, 'chave1'));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.equal(lastEntry(proj).erro, 'HTTP 401');
  assert.match(out.systemMessage, /recusada/);
  assert.match(out.systemMessage, /console\.typesafe\.ai\/keys/);
  assert.equal(lastEntry(proj).aviso_chave, true);
  out = JSON.parse(await runHook(proj, 'mude o rodapé', { TYPESAFE_API_KEY: 'errada' }, 'chave1'));
  assert.equal(out.systemMessage, undefined); // mesma sessão: não repete

  // sem chave → profundo + aviso "não definida" (sessão nova avisa de novo)
  out = JSON.parse(await runHook(proj, 'troque a cor', { TYPESAFE_API_KEY: '' }, 'chave2'));
  assert.equal(lastEntry(proj).origem, 'fallback');
  assert.match(out.systemMessage, /TYPESAFE_API_KEY não definida/);
  assert.match(out.systemMessage, /profundo \(Opus\)/);

  // falha passageira (HTTP 500) → profundo, sem aviso de chave
  out = JSON.parse(await runHook(proj, 'troque a cor', { TYPESAFE_API_KEY: 'k500' }, 'chave3'));
  assert.equal(lastEntry(proj).erro, 'HTTP 500');
  assert.equal(out.systemMessage, undefined);

  // fallback_sem_chave: problema de chave → padrao; falha passageira continua no fallback_tier
  pc.fallback_sem_chave = 'intermediario';
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  out = JSON.parse(await runHook(proj, 'troque a cor', { TYPESAFE_API_KEY: '' }, 'chave4'));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="padrao"/);
  assert.match(out.systemMessage, /padrao \(Sonnet\)/);
  out = JSON.parse(await runHook(proj, 'troque a cor', { TYPESAFE_API_KEY: 'k500' }, 'chave4'));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  delete pc.fallback_sem_chave;
  fs.writeFileSync(cfgPath, JSON.stringify(pc));

  // bypass: sem saída e sem log novo
  const n = fs.readFileSync(path.join(proj, '.claude', 'router', 'decisions.jsonl'), 'utf8').split('\n').length;
  assert.equal(await runHook(proj, '/status'), '');
  assert.equal(await runHook(proj, '!ls'), '');
  assert.equal(fs.readFileSync(path.join(proj, '.claude', 'router', 'decisions.jsonl'), 'utf8').split('\n').length, n);

  // override: não chama o Jev
  lastBody = null;
  out = JSON.parse(await runHook(proj, 'nivel:basico renomeie a variável', { TYPESAFE_API_KEY: 'k' }));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="rapido"/);
  assert.equal(lastBody, null);

  // escalonamento com limite
  const esc = (a) =>
    spawnSync(process.execPath, [path.join(proj, '.claude', 'router', 'log-escalation.mjs'), a, 'causa não encontrada'], {
      encoding: 'utf8',
    }).stdout.trim();
  assert.equal(esc('rapido'), 'padrao');
  assert.equal(esc('padrao'), 'LIMITE'); // max_escalations = 1

  fs.rmSync(proj, { recursive: true, force: true });
});

// ---- v1.7: instrução neutra, critérios objeto, policy por probabilidades, rules, continuação,
// ---- extra_questions/escalate_on, state estruturado e state_command ----

const { buildQuestions, buildState, LEGACY_INSTRUCTIONS } = await import(pathToFileURL(path.join(ROUTER, 'route.mjs')).href);
const { matchRule, matchContinuacao } = await import(pathToFileURL(path.join(ROUTER, 'decide.mjs')).href);
const { esperarEncerramento, runStateCommand, parseSituacao } = await import(pathToFileURL(path.join(ROUTER, 'lib.mjs')).href);

test('v1.7 retrocompat: config v1.6 → mesma decisão e mesmas perguntas', () => {
  const casos = [
    [{ escolha: 'rapido', confianca: 0.55, risco: 0.9 }, 'padrao', 'jev=rapido; conf .55<.60 +1 → padrao'],
    [{ escolha: 'padrao', confianca: 0.8, risco: 0.1 }, 'padrao', 'jev=padrao → padrao'],
    [{ escolha: 'profundo', confianca: 0.1, risco: 0.1 }, 'profundo', 'jev=profundo; conf .10<.60 +1; teto → profundo'],
    // probabilidades na resposta não mudam nada sem `policy`
    [{ escolha: 'rapido', confianca: 0.9, probabilidades: { rapido: 0.5, padrao: 0.1, profundo: 0.4 } }, 'rapido', 'jev=rapido → rapido'],
  ];
  for (const [cls, sub, just] of casos) {
    const d = decide(cfg, cls);
    assert.equal(d.subagente, sub);
    assert.equal(d.justificativa, just);
  }
  const q = buildQuestions(cfg, false);
  assert.equal(q.subagente.instructions, LEGACY_INSTRUCTIONS);
  assert.ok(q.risco);
  assert.equal(matchRule(cfg, 'qualquer'), null);
  assert.equal(matchContinuacao(cfg, 'sim', { subagente: 'profundo' }), null);
  const st = buildState({ ...cfg, project_summary: 'resumo' }, 'p');
  assert.deepEqual(st, { pedido: 'p', projeto: 'resumo' });
  assert.equal(buildState({ ...cfg, project_summary: 'r', project_summary_max_chars: 0 }, 'p').projeto, 'r'); // legado: 0 = 4000
});

test('v1.7 instructions_choice: neutra no template; string, objeto e array', () => {
  assert.match(tpl.instructions_choice, /menor/);
  assert.doesNotMatch(tpl.instructions_choice, /na dúvida/);
  assert.equal(buildQuestions(tpl, false).subagente.instructions, tpl.instructions_choice);
  assert.match(buildQuestions(tpl, true).subagente.instructions, /`anterior`/);
  const obj = { pergunta: 'menor executor?' };
  assert.deepEqual(buildQuestions({ ...tpl, instructions_choice: obj }, false).subagente.instructions, obj);
  const comCtx = buildQuestions({ ...tpl, instructions_choice: obj }, true).subagente.instructions;
  assert.ok(Array.isArray(comCtx) && comCtx[0] === obj && /anterior/.test(comCtx[1]));
  const arr = buildQuestions({ ...tpl, instructions_choice: ['a', 'b'] }, true).subagente.instructions;
  assert.equal(arr.length, 3);
});

test('v1.7 agent_criteria: objeto {definicao, exemplos, exclusoes} vai como objeto; string continua', () => {
  const q = buildQuestions(tpl, false);
  assert.equal(typeof q.subagente.criteria.rapido, 'object');
  assert.ok(q.subagente.criteria.profundo.definicao && Array.isArray(q.subagente.criteria.profundo.exemplos));
  const mix = { ...tpl, agent_criteria: { rapido: 'texto', padrao: { definicao: 'x', exemplos: [], exclusoes: [] } } };
  const c = buildQuestions(mix, false).subagente.criteria;
  assert.equal(c.rapido, 'texto');
  assert.deepEqual(c.padrao, { definicao: 'x', exemplos: [], exclusoes: [] });
  assert.match(c.profundo, /Nível avancado/);
});

test('v1.7 policy probabilidades', () => {
  const pol = (p, extra = {}) => decide({ ...tpl, ...extra }, { escolha: 'x', confianca: 0.2, probabilidades: p });
  // argmax baixo, mas probabilidade alta no topo → sobe ao topo
  let d = pol({ rapido: 0.45, padrao: 0.15, profundo: 0.4 });
  assert.equal(d.subagente, 'profundo');
  assert.match(d.justificativa, /argmax=rapido \.45; P\(>=profundo\) \.40>=\.35 ↑ → profundo/);
  // dúvida rapido × padrao → padrao (não vai ao Opus)
  d = pol({ rapido: 0.5, padrao: 0.45, profundo: 0.05 });
  assert.equal(d.subagente, 'padrao');
  // confiança baixa não sobe nada
  assert.equal(pol({ rapido: 0.9, padrao: 0.05, profundo: 0.05 }).subagente, 'rapido');
  // argmax padrao, profundo abaixo do limiar → fica
  assert.equal(pol({ rapido: 0.2, padrao: 0.5, profundo: 0.3 }).subagente, 'padrao');
  // argmax profundo
  assert.equal(pol({ rapido: 0.1, padrao: 0.2, profundo: 0.7 }).subagente, 'profundo');
  // sem probabilidades → vale a escolha, sem subida
  d = decide(tpl, { escolha: 'rapido', confianca: 0.1 });
  assert.equal(d.subagente, 'rapido');
  assert.match(d.justificativa, /sem probabilidades/);
  // limiar por id do tier também vale
  const byId = { policy: { type: 'probabilidades', subir_se_prob_acima: { avancado: 0.3 } } };
  assert.equal(pol({ rapido: 0.6, padrao: 0.1, profundo: 0.3 }, byId).subagente, 'profundo');
});

test('v1.7 rules: primeira que casa decide; regex inválida e tier inexistente são puladas', () => {
  const c = {
    ...tpl,
    rules: [
      { nome: 'quebrada', match: '([', tier: 'basico' },
      { nome: 'fantasma', match: 'prd', tier: 'xpto' },
      { nome: 'prd', match: '\\b(prd|produ[cç][aã]o|rollback)\\b', tier: 'avancado' },
      { nome: 'status', match: '^(status|listar?)\\b', tier: 'rapido' },
    ],
  };
  assert.deepEqual(matchRule(c, 'Faça o rollback em PRD'), { tierIndex: 2, nome: 'prd' });
  assert.deepEqual(matchRule(c, 'status do cliente'), { tierIndex: 0, nome: 'status' });
  assert.equal(matchRule(c, 'crie a tela'), null);
  const d = decide(c, null, { regra: matchRule(c, 'rollback') });
  assert.equal(d.origem, 'regra:prd');
  assert.equal(d.subagente, 'profundo');
});

test('v1.7 continuacao: confirmação curta herda o tier anterior', () => {
  const ant = { subagente: 'profundo', pedido: 'migre o banco' };
  assert.deepEqual(matchContinuacao(tpl, 'sim, pode seguir', ant), { tierIndex: 2 });
  assert.deepEqual(matchContinuacao(tpl, 'opção 2', { subagente: 'rapido' }), { tierIndex: 0 });
  assert.equal(matchContinuacao(tpl, 'sim, mas antes troque a cor do botão', ant), null); // não casa
  assert.equal(matchContinuacao(tpl, 'sim', null), null); // sem decisão anterior
  assert.equal(matchContinuacao({ ...tpl, continuacao: { match: '.*', max_chars: 5 } }, 'pode seguir', ant), null);
  const d = decide(tpl, null, { continuacao: { tierIndex: 2 } });
  assert.equal(d.origem, 'continuacao');
  assert.equal(d.subagente, 'profundo');
});

test('v1.7 extra_questions + escalate_on; risk_question false', () => {
  const c = {
    ...tpl,
    extra_questions: {
      grava: { type: 'noul', instructions: 'O `pedido` grava dados em produção?' },
      risco: { type: 'noul', instructions: 'reservado' },
    },
    escalate_on: [{ question: 'grava', noul_acima: 0.6, tier_minimo: 'avancado' }],
  };
  const q = buildQuestions(c, false);
  assert.deepEqual(Object.keys(q), ['subagente', 'grava']); // risco reservado/removido
  assert.ok(buildQuestions({ ...tpl, risk_question: true }, false).risco);
  const base = { escolha: 'rapido', confianca: 0.9, probabilidades: { rapido: 0.9, padrao: 0.05, profundo: 0.05 } };
  let d = decide(c, { ...base, extras: { grava: { type: 'noul', noul: 0.8 } } });
  assert.equal(d.subagente, 'profundo');
  assert.match(d.justificativa, /grava \.80>\.60 → min profundo/);
  assert.equal(decide(c, { ...base, extras: { grava: { noul: 0.6 } } }).subagente, 'rapido'); // 0.6 exato não
  // só eleva o piso: nunca desce
  d = decide({ ...c, escalate_on: [{ question: 'grava', noul_acima: 0.1, tier_minimo: 'rapido' }] }, {
    ...base,
    probabilidades: { rapido: 0, padrao: 0, profundo: 1 },
    extras: { grava: { noul: 0.9 } },
  });
  assert.equal(d.subagente, 'profundo');
  // também no modo regras
  assert.equal(decide(c, { nivel: 'simples', confianca: 0.9, risco: 0, extras: { grava: { noul: 0.9 } } }).subagente, 'profundo');
});

test('v1.7 state estruturado: pedido, anterior, dominio, projeto, situacao', () => {
  const c = { ...tpl, project_summary: 'x'.repeat(5000), domain_summary: 'Cargas de dados no ERP.' };
  const st = buildState(c, 'p', { subagente: 'padrao' }, { etapa: 'teste' });
  assert.deepEqual(Object.keys(st), ['pedido', 'anterior', 'dominio', 'projeto', 'situacao']);
  assert.equal(st.projeto.length, 1200);
  assert.equal(buildState({ ...c, state_project_summary_max_chars: 100 }, 'p').projeto.length, 100);
  assert.ok(!('projeto' in buildState({ ...c, state_project_summary_max_chars: 0 }, 'p'))); // 0 = não envia
  assert.ok(!('dominio' in buildState({ ...c, domain_summary: '' }, 'p')));
});

test('v1.7 state_command: ok, timeout, JSON inválido, não-objeto, saída != 0', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador sc-'));
  const script = (nome, code) => {
    const f = path.join(dir, nome);
    fs.writeFileSync(f, code);
    return { cmd: `"${process.execPath}" "${f}"`, timeout_ms: 20000 };
  };
  assert.deepEqual(await runStateCommand(script('ok.mjs', 'console.log(JSON.stringify({ etapa: "teste", n: 1 }))'), dir), {
    situacao: { etapa: 'teste', n: 1 },
  });
  const t0 = Date.now();
  const lento = { ...script('lento.mjs', 'setTimeout(() => console.log("{}"), 60000)'), timeout_ms: 300 };
  assert.deepEqual(await runStateCommand(lento, dir), { erro: 'timeout 300ms' });
  assert.ok(Date.now() - t0 < 30000, 'timeout não pode bloquear');
  await esperarEncerramento(30000); // o processo encerrado ainda segura a pasta temporária
  assert.deepEqual(await runStateCommand(script('ruim.mjs', 'console.log("nao json")'), dir), { erro: 'json invalido' });
  assert.deepEqual(await runStateCommand(script('arr.mjs', 'console.log("[1,2]")'), dir), { erro: 'json nao e objeto' });
  assert.deepEqual(await runStateCommand(script('falha.mjs', 'process.exit(3)'), dir), { erro: 'saida 3' });
  assert.equal(await runStateCommand(null), null);
  assert.deepEqual(parseSituacao('null'), { erro: 'json nao e objeto' });
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

test('e2e v1.7: instalação nova — rules, continuação, probabilidades, state_command e log', async (t) => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador v17-'));
  fs.writeFileSync(path.join(proj, 'CLAUDE.md'), '# Projeto Y\nCargas.\n');
  const inst = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check'], { encoding: 'utf8' });
  assert.equal(inst.status, 0, inst.stderr);
  const cfgPath = path.join(proj, '.claude', 'router', 'config.json');
  const pc = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.equal(pc.policy.type, 'probabilidades'); // projeto novo recebe os defaults da v1.7

  let lastBody = null;
  let calls = 0;
  let probs = { rapido: 0.45, padrao: 0.15, profundo: 0.4 };
  const srv = await mockJev((req, body, res) => {
    lastBody = body;
    calls++;
    const answers = {
      subagente: { type: 'choice', choice: 'rapido', probabilities: probs, confidence: 0.3 },
      grava: { type: 'noul', noul: 0.2 },
    };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ model: 'jev', answers }));
  });
  t.after(() => srv.close());
  fs.writeFileSync(path.join(proj, 'sit.mjs'), 'console.log(JSON.stringify({ etapa: "carga", ambiente: "teste" }))');
  pc.classifier.endpoint = `http://127.0.0.1:${srv.address().port}/v1/systemone`;
  pc.domain_summary = 'Cargas de dados no ERP.';
  pc.state_project_summary_max_chars = 0;
  pc.state_command = { cmd: `"${process.execPath}" sit.mjs`, timeout_ms: 20000 };
  pc.rules = [{ nome: 'prd', match: '\\bprd\\b', tier: 'avancado' }];
  pc.extra_questions = { grava: { type: 'noul', instructions: 'O `pedido` grava dados em produção?' } };
  pc.escalate_on = [{ question: 'grava', noul_acima: 0.6, tier_minimo: 'avancado' }];
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  const env = { TYPESAFE_API_KEY: 'k' };

  // Jev: argmax rapido, mas P(profundo) .40 ≥ .35 → profundo; state estruturado com situacao
  let out = JSON.parse(await runHook(proj, 'ajuste a carga de itens', env));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.deepEqual(Object.keys(lastBody.state), ['pedido', 'dominio', 'situacao']);
  assert.deepEqual(lastBody.state.situacao, { etapa: 'carga', ambiente: 'teste' });
  assert.deepEqual(Object.keys(lastBody.questions), ['subagente', 'grava']);
  assert.equal(typeof lastBody.questions.subagente.criteria.rapido, 'object');
  let e = lastEntry(proj);
  assert.equal(e.politica, 'probabilidades');
  assert.deepEqual(e.probabilidades, probs);
  assert.equal(e.confianca, 0.3);
  assert.deepEqual(e.extras, { grava: 0.2 });
  assert.equal(e.state_command_falhou, undefined);

  // continuação: não chama o Jev, mesmo tier
  const n0 = calls;
  out = JSON.parse(await runHook(proj, 'sim, pode seguir', env));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.equal(calls, n0);
  assert.equal(lastEntry(proj).origem, 'continuacao');

  // regra: não chama o Jev
  out = JSON.parse(await runHook(proj, 'rode a carga em PRD', env));
  assert.match(out.hookSpecificOutput.additionalContext, /regra:prd/);
  assert.equal(calls, n0);
  e = lastEntry(proj);
  assert.equal(e.origem, 'regra:prd');
  assert.equal(e.jev_ms, 0);

  // dúvida rapido × padrao → padrao; state_command quebrado não bloqueia e vai para o log
  probs = { rapido: 0.5, padrao: 0.45, profundo: 0.05 };
  pc.state_command = { cmd: `"${process.execPath}" -e "process.exit(2)"`, timeout_ms: 20000 };
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  out = JSON.parse(await runHook(proj, 'liste as cargas pendentes e explique', env));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="padrao"/);
  e = lastEntry(proj);
  assert.equal(e.state_command_falhou, 'saida 2');
  assert.ok(!('situacao' in lastBody.state));

  fs.rmSync(proj, { recursive: true, force: true });
});

// ---- v1.7: envelopes do harness (bypass_patterns) não chamam o Jev ----

const { isEnvelope, DEFAULT_BYPASS_PATTERNS } = await import(pathToFileURL(path.join(ROUTER, 'decide.mjs')).href);

test('v1.7 bypass_patterns: defaults ligados mesmo sem a chave; [] desliga; regex inválida ignorada', () => {
  assert.ok(!('bypass_patterns' in cfg)); // config v1.6 → usa o default
  for (const p of ['<agent-message from="x">ok</agent-message>', '  <task-notification>x', '<system-reminder>y',
    '[SYSTEM NOTIFICATION] z', '<browser_instruction>w']) {
    assert.ok(isEnvelope(cfg, p), p);
  }
  for (const p of ['corrija o <div> do header', 'sim', 'agent-message no log?']) assert.ok(!isEnvelope(cfg, p), p);
  assert.deepEqual(tpl.bypass_patterns, DEFAULT_BYPASS_PATTERNS);
  assert.ok(!isEnvelope({ ...cfg, bypass_patterns: [] }, '<agent-message>x'));
  assert.ok(isEnvelope({ ...cfg, bypass_patterns: ['([', '^<meu-env'] }, '<meu-env>x'));
});

const { extractPedido } = await import(pathToFileURL(path.join(ROUTER, 'decide.mjs')).href);
const CHROME = '<browser_instruction># Claude in Chrome\n\nuse as ferramentas\n</browser_instruction>';
const LEMBRETE = '<system-reminder>\nInstruction files were re-read\n</system-reminder>\n';

test('extractPedido: separa blocos de sistema do texto do humano', () => {
  assert.equal(extractPedido(`${CHROME}me de o status do projeto`), 'me de o status do projeto');
  assert.equal(extractPedido(`${CHROME}\nme de o status`), 'me de o status');
  assert.equal(extractPedido(`${LEMBRETE}${CHROME}pode instalar`), 'pode instalar');
  assert.equal(extractPedido(`  ${LEMBRETE}  corrija o login`), 'corrija o login');
  assert.equal(extractPedido(`${LEMBRETE}${CHROME}`), ''); // só sistema
  assert.equal(extractPedido('corrija o <system-reminder>x</system-reminder> do parser'), 'corrija o <system-reminder>x</system-reminder> do parser');
  assert.equal(extractPedido('<browser_instruction>sem fechamento'), '<browser_instruction>sem fechamento');
  assert.equal(extractPedido('<agent-message from="x">ok</agent-message>'), '<agent-message from="x">ok</agent-message>');
  assert.equal(extractPedido(`${LEMBRETE}<task-notification>fim</task-notification>`), '<task-notification>fim</task-notification>');
});

test('e2e: pedido do humano depois de bloco do Chrome vai ao Jev; só sistema não', async (t) => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador chrome-'));
  fs.writeFileSync(path.join(proj, 'CLAUDE.md'), '# Projeto Z\n');
  const inst = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check'], { encoding: 'utf8' });
  assert.equal(inst.status, 0, inst.stderr);
  let calls = 0;
  let lastBody = null;
  const srv = await mockJev((req, body, res) => {
    calls++;
    lastBody = body;
    const answers = { subagente: { type: 'choice', choice: 'padrao', probabilities: { rapido: 0, padrao: 1, profundo: 0 }, confidence: 0.9 } };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ answers }));
  });
  t.after(() => srv.close());
  const cfgPath = path.join(proj, '.claude', 'router', 'config.json');
  const pc = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  pc.classifier.endpoint = `http://127.0.0.1:${srv.address().port}/v1/systemone`;
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  const env = { TYPESAFE_API_KEY: 'k' };
  const linhas = () => fs.readFileSync(path.join(proj, '.claude', 'router', 'decisions.jsonl'), 'utf8').trim().split('\n').length;

  // O caso real: "me de o status" atrás do bloco do Chrome.
  let out = JSON.parse(await runHook(proj, `${CHROME}\nme de o status do projeto atual`, env));
  assert.equal(calls, 1);
  assert.equal(lastBody.state.pedido, 'me de o status do projeto atual');
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="padrao"/);
  let e = lastEntry(proj);
  assert.equal(e.origem, 'jev');
  assert.equal(e.preview, 'me de o status do projeto atual');

  // Lembrete + Chrome + texto.
  await runHook(proj, `${LEMBRETE}${CHROME}crie a tela de login`, env);
  assert.equal(calls, 2);
  assert.equal(lastBody.state.pedido, 'crie a tela de login');

  // Override e comandos continuam valendo atrás do bloco.
  out = JSON.parse(await runHook(proj, `${CHROME}nivel:basico troque a cor`, env));
  assert.match(out.hookSpecificOutput.additionalContext, /subagent_type="rapido"/);
  assert.equal(calls, 2);
  const n = linhas();
  assert.equal(await runHook(proj, `${CHROME}/status`, env), '');
  assert.equal(linhas(), n);

  // Só blocos de sistema: envelope, sem Jev, mantém o tier anterior.
  await runHook(proj, `${LEMBRETE}${CHROME}`, env);
  assert.equal(calls, 2);
  assert.equal(lastEntry(proj).origem, 'envelope');
  assert.equal(lastEntry(proj).subagente, 'rapido');
  fs.rmSync(proj, { recursive: true, force: true });
});

test('e2e v1.7 envelope: sem Jev, mantém o tier da sessão, não vira "anterior"', async (t) => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador env-'));
  fs.writeFileSync(path.join(proj, 'CLAUDE.md'), '# Projeto Z\n');
  fs.mkdirSync(path.join(proj, '.claude', 'router'), { recursive: true });
  fs.copyFileSync(FIXTURE_V16, path.join(proj, '.claude', 'router', 'config.json')); // retrocompat: chave ausente
  const inst = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check'], { encoding: 'utf8' });
  assert.equal(inst.status, 0, inst.stderr);
  let calls = 0;
  let lastBody = null;
  const srv = await mockJev((req, body, res) => {
    calls++;
    lastBody = body;
    const answers = { subagente: { type: 'choice', choice: 'profundo', probabilities: {}, confidence: 0.9 } };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ answers }));
  });
  t.after(() => srv.close());
  const cfgPath = path.join(proj, '.claude', 'router', 'config.json');
  const pc = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  pc.classifier.endpoint = `http://127.0.0.1:${srv.address().port}/v1/systemone`;
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  const env = { TYPESAFE_API_KEY: 'k' };

  // envelope sem decisão anterior: nenhum bloco, log origem envelope, sem Jev
  assert.equal(await runHook(proj, '<agent-message from="padrao">feito</agent-message>', env), '');
  let e = lastEntry(proj);
  assert.equal(e.origem, 'envelope');
  assert.equal(e.subagente, null);
  assert.equal(e.preview, undefined); // conteúdo do envelope não vai para o log
  assert.equal(calls, 0);

  // pedido do humano → Jev escolhe profundo
  await runHook(proj, 'migre o banco', env);
  assert.equal(calls, 1);

  // envelope depois: mantém profundo, sem Jev
  const out = JSON.parse(await runHook(proj, '[SYSTEM NOTIFICATION] subagente concluiu', env));
  assert.match(out.hookSpecificOutput.additionalContext, /envelope.*subagent_type="profundo"/);
  assert.equal(calls, 1);
  e = lastEntry(proj);
  assert.equal(e.origem, 'envelope');
  assert.equal(e.subagente, 'profundo');
  assert.equal(e.jev_ms, 0);

  // próximo pedido: "anterior" é o pedido do humano, não o envelope
  await runHook(proj, 'agora troque a cor', env);
  assert.deepEqual(lastBody.state.anterior, { subagente: 'profundo', pedido: 'migre o banco' });
  fs.rmSync(proj, { recursive: true, force: true });
});

test('instalador: gancho global do usuário não duplica o roteador', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador-global-'));
  const home = path.join(base, 'home');
  const proj = path.join(base, 'proj');
  fs.mkdirSync(path.join(proj, '.claude'), { recursive: true });
  fs.mkdirSync(home);
  const settingsPath = path.join(proj, '.claude', 'settings.json');
  const instalar = (h) =>
    spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check'], {
      encoding: 'utf8',
      env: { ...process.env, HOME: h, USERPROFILE: h },
    });
  const ups = () => JSON.parse(fs.readFileSync(settingsPath, 'utf8')).hooks?.UserPromptSubmit;

  // Sem gancho global: instala o do projeto, ao lado de um gancho alheio.
  const outro = { hooks: [{ type: 'command', command: 'echo outro' }] };
  fs.writeFileSync(settingsPath, JSON.stringify({ hooks: { UserPromptSubmit: [outro] } }));
  assert.equal(instalar(home).status, 0);
  assert.equal(ups().length, 2);

  // Com gancho global: remove só o do roteador e preserva o alheio.
  fs.mkdirSync(path.join(home, '.claude'));
  const glob = 'node "${GLOBAL_HOOKS_DIR}/router-wrapper.mjs" "${CLAUDE_PROJECT_DIR}/.claude/router/route.mjs"';
  fs.writeFileSync(
    path.join(home, '.claude', 'settings.json'),
    JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: glob }] }] } }),
  );
  const r = instalar(home);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /gancho do projeto removido/);
  assert.deepEqual(ups(), [outro]);

  // Idempotente: não readiciona e avisa.
  assert.match(instalar(home).stdout, /gancho não adicionado/);
  assert.deepEqual(ups(), [outro]);

  // Projeto só com o gancho do roteador: a chave hooks some em vez de ficar vazia.
  fs.writeFileSync(
    settingsPath,
    JSON.stringify({
      hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node', args: ['${CLAUDE_PROJECT_DIR}/.claude/router/route.mjs'] }] }] },
    }),
  );
  instalar(home);
  assert.equal(JSON.parse(fs.readFileSync(settingsPath, 'utf8')).hooks, undefined);
  fs.rmSync(base, { recursive: true, force: true });
});

test('v2.0: parseOverride escapa prefixo e trata NFD; log-escalation isola sessões; multi-provedor mantém ponteiro fino', async () => {
  assert.deepEqual(parseOverride('nivel:avançado'.normalize('NFD') + ' conserte', cfg.tiers), {
    tierIndex: 2,
    prompt: 'conserte',
  });
  assert.deepEqual(parseOverride('[tier]basico ajuste', cfg.tiers, '[tier]'), {
    tierIndex: 0,
    prompt: 'ajuste',
  });

  const { rotateLogIfNeeded, previousDecision } = await import(pathToFileURL(path.join(ROUTER, 'lib.mjs')).href);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador-v2-'));
  const log = path.join(tmpDir, 'decisions.jsonl');
  const linha = JSON.stringify({ tipo: 'decisao', sessao: 's1', subagente: 'rapido', origem: 'jev', preview: 'a'.repeat(200) }) + '\n';
  fs.writeFileSync(log, linha.repeat(30));
  assert.equal(rotateLogIfNeeded(log, 1024, 512), true);
  assert.ok(fs.statSync(log).size <= 1024);

  // Escalonamento em s2 não contamina s1
  fs.writeFileSync(
    log,
    [
      JSON.stringify({ tipo: 'decisao', sessao: 's1', subagente: 'rapido', origem: 'jev', preview: 'oi' }),
      JSON.stringify({ tipo: 'escalonamento', sessao: 's2', subagente: 'profundo' }),
    ].join('\n') + '\n',
  );
  assert.deepEqual(previousDecision('s1', log), { subagente: 'rapido', pedido: 'oi' });

  // Multi-provedor: install-router preserva CLAUDE.md como ponteiro fino
  const mp = path.join(tmpDir, 'mp');
  fs.mkdirSync(mp);
  fs.writeFileSync(path.join(mp, 'AGENTS.md'), '# Agente\n## Protocolo de Arranque de Sessão\n');
  fs.writeFileSync(path.join(mp, 'CLAUDE.md'), '# Ponteiro\n\n@AGENTS.md\n');
  const inst = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), mp, '--no-key-check'], { encoding: 'utf8' });
  assert.equal(inst.status, 0, inst.stderr);
  const claude = fs.readFileSync(path.join(mp, 'CLAUDE.md'), 'utf8');
  assert.match(claude, /^@AGENTS\.md/m);
  assert.match(claude, /^@\.claude\/router\/CLAUDE\.router\.md/m);
  assert.ok(fs.existsSync(path.join(mp, '.claude', 'router', 'CLAUDE.router.md')));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// Destino = pasta do usuário: settings.json e settings.local.json de ~/.claude são globais e não podem mudar.
const GANCHO_GLOBAL = 'node "${CLAUDE_PROJECT_DIR}/.claude/router/route.mjs"';
const AVISO_HOME = /destino é a pasta do usuário.*model, ganchos e statusLine globais mantidos/;
const MUDOU_SETTINGS = /settings\.json: |(criado|atualizado): .*settings(\.local)?\.json|statusLine: /;

function homeTemporaria({ settings, local } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador-destino-home-'));
  const home = path.join(base, 'Home');
  const claude = path.join(home, '.claude');
  fs.mkdirSync(path.join(claude, 'router'), { recursive: true });
  fs.writeFileSync(path.join(claude, 'router', 'VERSION'), '0.0.1\n');
  if (settings) fs.writeFileSync(path.join(claude, 'settings.json'), settings);
  if (local) fs.writeFileSync(path.join(claude, 'settings.local.json'), local);
  const env = { ...process.env, HOME: home, USERPROFILE: home, AGENTIC_OS_HOME: REPO };
  // Trava de segurança: o processo filho tem de enxergar a pasta temporária como home, nunca a real.
  const visto = spawnSync(process.execPath, ['-p', 'os.homedir()'], { encoding: 'utf8', env }).stdout.trim();
  assert.equal(visto, home);
  return {
    base,
    home,
    instalar: (dest, ...extra) =>
      spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), dest, '--no-key-check', ...extra], {
        encoding: 'utf8',
        env,
      }),
    atualizar: () =>
      spawnSync(process.execPath, [path.join(claude, 'router', 'update.mjs'), '--no-key-check'], { encoding: 'utf8', env }),
    ler: (f) => {
      const p = path.join(claude, f);
      return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
    },
  };
}

// Formatação fora do padrão de propósito: qualquer regravação muda os bytes.
const HOME_SETTINGS = `{ "model":"sonnet",
   "hooks": {"UserPromptSubmit":[ {"hooks":[{"type":"command","command":"echo outro"}]},
      {"hooks":[{"type":"command","command":${JSON.stringify(GANCHO_GLOBAL)}}]} ]}}`;
const HOME_LOCAL = '{"permissions":{ "allow":["Read(*)"] }}';
const VERSAO = JSON.parse(fs.readFileSync(path.join(REPO, '.claude-plugin', 'plugin.json'), 'utf8')).version;

test('instalador na pasta do usuário: settings globais intactos, resto atualizado', () => {
  const h = homeTemporaria({ settings: HOME_SETTINGS, local: HOME_LOCAL });
  const cfgHome = path.join(h.home, '.claude', 'router', 'config.json');
  fs.writeFileSync(cfgHome, JSON.stringify({ ...cfg, domain_summary: 'personalizado' }));

  const r = h.instalar(h.home);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(h.ler('settings.json'), HOME_SETTINGS);
  assert.equal(h.ler('settings.local.json'), HOME_LOCAL);
  assert.match(r.stdout, AVISO_HOME);
  assert.doesNotMatch(r.stdout, MUDOU_SETTINGS);
  assert.doesNotMatch(r.stdout, /nenhum gancho global/);

  // O resto da instalação segue como antes.
  assert.equal(h.ler('router/VERSION').trim(), VERSAO);
  assert.equal(JSON.parse(fs.readFileSync(cfgHome, 'utf8')).domain_summary, 'personalizado');
  assert.ok(h.ler('router/route.mjs') && h.ler('commands/router-update.md') && h.ler('agents/rapido.md'));
  assert.ok(fs.existsSync(path.join(h.home, 'automation', 'procedures', 'route.md')));
  assert.match(fs.readFileSync(path.join(h.home, 'CLAUDE.md'), 'utf8'), /agentic-os:router:start/);
  assert.match(fs.readFileSync(path.join(h.home, '.gitignore'), 'utf8'), /decisions\.jsonl/);

  // Caminho real do /router-update: ~/.claude/router/update.mjs chama o instalador com a própria home.
  const u = h.atualizar();
  assert.equal(u.status, 0, u.stderr);
  assert.match(u.stdout, AVISO_HOME);
  assert.equal(h.ler('settings.json'), HOME_SETTINGS);
  assert.equal(h.ler('settings.local.json'), HOME_LOCAL);
  fs.rmSync(h.base, { recursive: true, force: true });
});

test('instalador na pasta do usuário sem gancho global: não acrescenta nada e avisa', () => {
  const semGancho = '{ "theme":"dark" }';
  for (const settings of [semGancho, undefined]) {
    const h = homeTemporaria({ settings });
    const r = h.instalar(h.home);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(h.ler('settings.json'), settings ?? null);
    assert.equal(h.ler('settings.local.json'), null);
    assert.match(r.stdout, AVISO_HOME);
    assert.match(r.stdout, /nenhum gancho global do roteador/);
    fs.rmSync(h.base, { recursive: true, force: true });
  }
});

test('instalador na pasta do usuário: reconhece variações do caminho', () => {
  const h = homeTemporaria({ settings: HOME_SETTINGS, local: HOME_LOCAL });
  const link = path.join(h.base, 'atalho');
  fs.symlinkSync(h.home, link, 'junction');
  const variacoes = [h.home + path.sep, h.home + '/', link];
  if (process.platform === 'win32') {
    variacoes.push(h.home.toUpperCase(), h.home.toLowerCase(), h.home.replace(/\\/g, '/'), h.home.replace(/\\([^\\]*)$/, '/$1/'));
  }
  for (const v of variacoes) {
    const r = h.instalar(v);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(h.ler('settings.json'), HOME_SETTINGS, v);
    assert.equal(h.ler('settings.local.json'), HOME_LOCAL, v);
    assert.match(r.stdout, AVISO_HOME, v);
  }
  fs.unlinkSync(link);
  fs.rmSync(h.base, { recursive: true, force: true });
});

test('instalador em projeto comum (dentro da home): remove o gancho duplicado e não toca nos settings da home', () => {
  const h = homeTemporaria({ settings: HOME_SETTINGS, local: HOME_LOCAL });
  const proj = path.join(h.home, 'projeto');
  fs.mkdirSync(path.join(proj, '.claude'), { recursive: true });
  const projSettings = path.join(proj, '.claude', 'settings.json');
  const outro = { hooks: [{ type: 'command', command: 'echo do-projeto' }] };
  fs.writeFileSync(
    projSettings,
    JSON.stringify({ hooks: { UserPromptSubmit: [outro, { hooks: [{ type: 'command', command: GANCHO_GLOBAL }] }] } }),
  );
  const r = h.instalar(proj);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /gancho do projeto removido/);
  assert.doesNotMatch(r.stdout, AVISO_HOME);
  const s = JSON.parse(fs.readFileSync(projSettings, 'utf8'));
  assert.equal(s.model, 'haiku');
  assert.deepEqual(s.hooks.UserPromptSubmit, [outro]);
  const local = JSON.parse(fs.readFileSync(path.join(proj, '.claude', 'settings.local.json'), 'utf8'));
  assert.match(local.statusLine.command, /router\/statusline\.mjs/);
  assert.equal(h.ler('settings.json'), HOME_SETTINGS);
  assert.equal(h.ler('settings.local.json'), HOME_LOCAL);
  fs.rmSync(h.base, { recursive: true, force: true });
});

test('instalador --dry-run na pasta do usuário: não escreve nada nem anuncia mudança em settings', () => {
  const h = homeTemporaria({ settings: HOME_SETTINGS, local: HOME_LOCAL });
  const foto = () =>
    fs
      .readdirSync(h.home, { recursive: true })
      .map(String)
      .sort()
      .map((f) => [f, fs.statSync(path.join(h.home, f)).isFile() ? fs.readFileSync(path.join(h.home, f), 'utf8') : null]);
  const antes = foto();
  const r = h.instalar(h.home, '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(foto(), antes);
  assert.doesNotMatch(r.stdout, MUDOU_SETTINGS);
  assert.match(r.stdout, AVISO_HOME);
  fs.rmSync(h.base, { recursive: true, force: true });
});

// ---- v2.3.5: rótulo só com a família, trocas de modelo preservadas e sessão certa no escalonamento ----
const { aplicarPerfilClaudeMax } = await import(pathToFileURL(path.join(ROUTER, 'claude-max.mjs')).href);

function projetoCom(config) {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador-235-'));
  const router = path.join(proj, '.claude', 'router');
  fs.mkdirSync(router, { recursive: true });
  fs.writeFileSync(path.join(router, 'config.json'), JSON.stringify(config));
  return {
    proj,
    router,
    instalar: (...extra) => {
      const r = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check', ...extra], {
        encoding: 'utf8',
      });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    },
    tiers: () => JSON.parse(fs.readFileSync(path.join(router, 'config.json'), 'utf8')).tiers,
    agente: (a) => fs.readFileSync(path.join(proj, '.claude', 'agents', `${a}.md`), 'utf8'),
  };
}

test('v2.3.5 rótulos: só a família; o instalador migra rótulo publicado e respeita o personalizado', () => {
  assert.deepEqual(tpl.tiers.map((t) => t.model_label), ['Haiku', 'Sonnet', 'Opus']);
  assert.equal(aplicarPerfilClaudeMax(tpl).tiers[3].model_label, 'Fable');

  const antigo = structuredClone(tpl);
  antigo.tiers[0].model_label = 'Haiku 5.5';
  antigo.tiers[1].model_label = 'Sonnet da equipe';
  Object.assign(antigo.tiers[2], { model: 'sonnet', model_label: 'Opus 5.5' }); // troca antiga com rótulo errado
  const p = projetoCom(antigo);
  assert.match(p.instalar(), /rótulos de modelo rapido: Haiku 5\.5 → Haiku, profundo: Opus 5\.5 → Sonnet/);
  assert.deepEqual(p.tiers().map((t) => t.model_label), ['Haiku', 'Sonnet da equipe', 'Sonnet']);
  assert.match(p.agente('profundo'), /^model: sonnet$/m);
  assert.match(p.agente('profundo'), /nível avancado \(Sonnet · /);
  assert.doesNotMatch(p.instalar(), /rótulos de modelo/);
  fs.rmSync(p.proj, { recursive: true, force: true });

  // ID completo não é apelido: a versão no rótulo está certa e fica.
  const fixo = structuredClone(tpl);
  Object.assign(fixo.tiers[2], { model: 'claude-opus-5-5', model_label: 'Opus 5.5' });
  const f = projetoCom(fixo);
  f.instalar();
  assert.equal(f.tiers()[2].model_label, 'Opus 5.5');
  fs.rmSync(f.proj, { recursive: true, force: true });
});

test('v2.3.5 --aplicar-recomendados e --claude-max preservam o modelo trocado e o rótulo dele', () => {
  const c = aplicarPerfilClaudeMax(tpl);
  Object.assign(c.tiers[2], { model: 'sonnet', model_label: 'Sonnet' });
  Object.assign(c.tiers[3], { model: 'opus', model_label: 'Opus', effort: 'max' });
  const p = projetoCom(c);
  const resumo = () => p.tiers().map((t) => [t.agent, t.model, t.model_label, t.effort].join(':'));
  const esperado = ['rapido:haiku:Haiku:xhigh', 'padrao:sonnet:Sonnet:high', 'profundo:sonnet:Sonnet:high', 'arquiteto:opus:Opus:max'];
  p.instalar('--aplicar-recomendados');
  assert.deepEqual(resumo(), esperado);
  p.instalar('--claude-max');
  assert.deepEqual(resumo(), esperado);
  assert.match(p.agente('arquiteto'), /^model: opus$/m);

  // Desligar e ligar de novo volta ao padrão do perfil.
  p.instalar('--sem-claude-max');
  p.instalar('--claude-max');
  assert.equal(resumo()[3], 'arquiteto:fable:Fable:high');
  fs.rmSync(p.proj, { recursive: true, force: true });
});

test('v2.3.5 log-escalation: usa a sessão do Claude Code, não a última linha do log', () => {
  const p = projetoCom({ ...tpl, max_escalations: 1 });
  p.instalar();
  const log = path.join(p.router, 'decisions.jsonl');
  const linhas = [
    { tipo: 'decisao', sessao: 'minha', subagente: 'rapido', origem: 'jev', preview: 'a' },
    { tipo: 'decisao', sessao: 'outra', subagente: 'rapido', origem: 'jev', preview: 'b' },
    { tipo: 'escalonamento', sessao: 'outra', de: 'rapido', subagente: 'padrao' },
  ];
  const escalar = (env, ...extra) => {
    fs.writeFileSync(log, linhas.map((l) => JSON.stringify(l)).join('\n') + '\n');
    const r = spawnSync(process.execPath, [path.join(p.router, 'log-escalation.mjs'), 'rapido', 'motivo', ...extra], {
      encoding: 'utf8',
      env: { ...process.env, ...env },
    });
    return [r.stdout.trim(), lastEntry(p.proj).sessao];
  };
  // "outra" já gastou o limite dela; "minha" não.
  assert.deepEqual(escalar({ CLAUDE_CODE_SESSION_ID: 'minha' }), ['padrao', 'minha']);
  assert.deepEqual(escalar({ CLAUDE_SESSION_ID: 'minha' }), ['padrao', 'minha']); // nome antigo segue aceito
  assert.deepEqual(escalar({ CLAUDE_CODE_SESSION_ID: 'outra' }, '--sessao', 'minha'), ['padrao', 'minha']);
  assert.equal(escalar({ CLAUDE_CODE_SESSION_ID: 'outra' })[0], 'LIMITE');
  fs.rmSync(p.proj, { recursive: true, force: true });
});

// ---- v2.3.6: prazo total do gancho ----
const lib = await import(pathToFileURL(path.join(ROUTER, 'lib.mjs')).href);

// Projeto instalado, sem state_command, com um Jev falso que escolhe `escolha`.
async function projetoV24(t, { escolha = 'profundo', cfg: extra = {}, responder = true } = {}) {
  const p = projetoCom({ ...tpl, ...extra });
  p.instalar();
  const srv = await mockJev((req, body, res) => {
    if (!responder) return; // nunca responde
    const subagente = { type: 'choice', choice: escolha, probabilities: { [escolha]: 0.9 }, confidence: 0.9 };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ answers: { subagente } }));
  });
  t.after(async () => {
    srv.closeAllConnections();
    srv.close();
    for (let i = 0; i < 60; i++) {
      try {
        return fs.rmSync(p.proj, { recursive: true, force: true });
      } catch {
        await new Promise((r) => setTimeout(r, 250)); // no Windows, processo que acabou de sair ainda segura a pasta
      }
    }
  });
  const f = path.join(p.router, 'config.json');
  p.config = (mudar) => {
    const c = JSON.parse(fs.readFileSync(f, 'utf8'));
    mudar(c);
    fs.writeFileSync(f, JSON.stringify(c));
  };
  p.config((c) => {
    c.classifier.endpoint = `http://127.0.0.1:${srv.address().port}/`;
    if (!('state_command' in extra)) c.state_command = null;
  });
  // Devolve o texto injetado na conversa ('' quando o gancho não diz nada).
  p.dizer = async (prompt, sessao, env = { TYPESAFE_API_KEY: 'k' }) => {
    const out = await runHook(p.proj, prompt, env, sessao);
    return out ? JSON.parse(out).hookSpecificOutput.additionalContext : '';
  };
  return p;
}

test('v2.3.6 prazo: conta do início do processo e aceita prazo_gancho_ms', () => {
  assert.equal(lib.restanteDoGancho({}, 0), 7500);
  assert.equal(lib.restanteDoGancho({}, 2000), 5500);
  assert.equal(lib.restanteDoGancho({}, 9000), 0);
  assert.equal(lib.restanteDoGancho({ prazo_gancho_ms: 20000 }, 2000), 18000);
  assert.equal(lib.restanteDoGancho({ prazo_gancho_ms: 'x' }, 0), 7500);
});

test('v2.3.6 prazo: state_command e classificador travados → responde com o fallback e encerra', async (t) => {
  const p = await projetoV24(t, {
    responder: false,
    cfg: { prazo_gancho_ms: 4000, state_command: { cmd: `"${process.execPath}" -e "setTimeout(() => {}, 10000)"`, timeout_ms: 1500 } },
  });
  const t0 = Date.now();
  const texto = await p.dizer('investigue o erro no cadastro', 's1');
  const ms = Date.now() - t0;
  assert.ok(ms < 9000, `o gancho levou ${ms} ms`); // sem o prazo: 1500 + 5000 + taskkill, e a conexão segura o processo
  assert.match(texto, /classificador indisponível → delegar a subagent_type="profundo"/);
  const e = lastEntry(p.proj);
  assert.equal(e.origem, 'fallback');
  assert.match(e.erro, /^prazo do gancho \(sobraram \d+ms\)$/);
  assert.equal(e.state_command_falhou, 'timeout 1500ms');
});

test('v2.3.6 instalador: avisa quando o limite do gancho no settings é curto para o prazo interno', () => {
  const p = projetoCom(tpl);
  p.instalar();
  assert.doesNotMatch(p.instalar(), /tem limite de/); // 10 s, o padrão, basta
  const f = path.join(p.proj, '.claude', 'settings.json');
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  s.hooks.UserPromptSubmit[0].hooks[0].timeout = 5;
  fs.writeFileSync(f, JSON.stringify(s));
  assert.match(p.instalar(), /o gancho do roteador tem limite de 5 s, curto para o prazo interno de 7500 ms/);
  fs.rmSync(p.proj, { recursive: true, force: true });
});

// ---- v2.3.7: saída do gancho ----
test('v2.3.7 saída: código 0, sem asserção do Node e JSON inteiro, sem forçar o encerramento', async (t) => {
  const p = await projetoV24(t);
  const rodar = (...argsNode) =>
    new Promise((resolve) => {
      const h = spawn(process.execPath, [...argsNode, path.join(p.router, 'route.mjs')], { env: { ...process.env, TYPESAFE_API_KEY: 'k' } });
      const r = { out: '', err: '' };
      h.stdout.on('data', (c) => (r.out += c));
      h.stderr.on('data', (c) => (r.err += c));
      h.on('close', (codigo) => resolve({ ...r, codigo }));
      h.stdin.end(JSON.stringify({ prompt: 'investigue o erro no cadastro', session_id: 'x' }));
    });
  for (let i = 0; i < 10; i++) {
    const r = await rodar();
    assert.deepEqual([r.codigo, r.err], [0, ''], `rodada ${i + 1}`);
    assert.match(JSON.parse(r.out).hookSpecificOutput.additionalContext, /ROTEADOR: .*subagent_type="profundo"/);
  }
  // A asserção só ocorre em algumas versões do Node no Windows. Esta parte vale em qualquer uma: com a resposta
  // recebida, o processo termina sozinho, sem process.exit.
  const vigia = path.join(p.proj, 'vigia.mjs');
  fs.writeFileSync(vigia, `import fs from 'node:fs'; const sair = process.exit; process.exit = (c) => { fs.writeSync(2, 'process.exit chamado'); sair(c); };`);
  const r = await rodar('--import', pathToFileURL(vigia).href);
  assert.deepEqual([r.codigo, r.err], [0, '']);
});

test('v2.3.7 saída: conexão que não completa e state_command travado não seguram o gancho', async (t) => {
  const p = await projetoV24(t, {
    cfg: { prazo_gancho_ms: 2500, state_command: { cmd: `"${process.execPath}" -e "setTimeout(() => {}, 15000)"`, timeout_ms: 1000 } },
  });
  p.config((c) => (c.classifier.endpoint = 'http://10.255.255.1:81/')); // sem rota: a tentativa de conexão dura uns 10 s
  const t0 = Date.now();
  const texto = await p.dizer('investigue o erro no cadastro', 'r1');
  const ms = Date.now() - t0;
  assert.match(texto, /classificador indisponível → delegar a subagent_type="profundo"/);
  assert.ok(ms < 7500, `o gancho levou ${ms} ms`); // prazo 2,5 s + até 1 s do taskkill + 0,2 s, com folga
});
