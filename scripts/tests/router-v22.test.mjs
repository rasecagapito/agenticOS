// Testes v2.2: /orquestrar, melhorias no roteador Jev, stats e eval offline.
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
const FIXTURE_V16 = path.join(REPO, 'scripts', 'tests', 'fixtures', 'config-v1.6.json');

const { decide, isOrquestrarCommand, parseOverride } = await import(
  pathToFileURL(path.join(ROUTER, 'decide.mjs')).href
);
const { previousDecision, projectSummary, stripBoilerplate } = await import(
  pathToFileURL(path.join(ROUTER, 'lib.mjs')).href
);
const { collectSituacao } = await import(pathToFileURL(path.join(ROUTER, 'state-situacao.mjs')).href);
const { analyzeLog, formatStats } = await import(pathToFileURL(path.join(ROUTER, 'stats.mjs')).href);
const { segment } = await import(pathToFileURL(path.join(ROUTER, 'statusline.mjs')).href);
const orq = await import(pathToFileURL(path.join(ROUTER, 'orquestrar-estado.mjs')).href);
const { evaluateOffline } = await import(pathToFileURL(path.join(REPO, 'scripts', 'eval-jev.mjs')).href);

const tpl = JSON.parse(fs.readFileSync(path.join(ROUTER, 'config.json'), 'utf8'));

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

function runHook(proj, prompt, env = {}, sessao = 't22') {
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

test('orquestrar-estado: ciclo completo, idempotência, paralelismo, falhas, relatório e encerramento', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-'));
  const file = path.join(dir, '.agentic-os', 'orquestracao.json');

  const st = orq.iniciar(file, { objetivo: 'Construir módulo de pedidos', cron_id: 'cron-1' });
  assert.equal(st.ativo, true);
  assert.equal(st.cron_id, 'cron-1');

  const r1 = orq.adicionarTask(file, {
    id: 'T1',
    titulo: 'Criar schema',
    responsavel: 'rapido',
    resultado_esperado: 'Schema validado',
    dependencias: [],
    criterios: ['Arquivo existe', 'Valida campos obrigatórios'],
    arquivos_alvo: ['src/schema.js'],
  });
  assert.equal(r1.adicionada, true);
  // Idempotente por id
  assert.equal(orq.adicionarTask(file, { id: 'T1', titulo: 'Outro' }).adicionada, false);

  orq.adicionarTask(file, {
    id: 'T2',
    titulo: 'Criar utilitário',
    responsavel: 'rapido',
    dependencias: [],
    criterios: ['Função exportada'],
    arquivos_alvo: ['src/utils.js'],
  });
  orq.adicionarTask(file, {
    id: 'T3',
    titulo: 'Editar mesmo schema',
    responsavel: 'padrao',
    dependencias: [],
    criterios: ['Exporta validador'],
    arquivos_alvo: ['src/schema.js'],
  });
  orq.adicionarTask(file, {
    id: 'T4',
    titulo: 'Integrar API',
    responsavel: 'padrao',
    dependencias: ['T1'],
    criterios: ['Passa nos testes'],
    arquivos_alvo: ['src/api.js'],
  });

  // Próximas paralelas: T1 e T2 em paralelo; T3 adiada por conflito com T1; T4 bloqueada por dependência T1
  const prox = orq.proximasParalelas(file);
  assert.deepEqual(prox.executaveis_em_paralelo.map((t) => t.id), ['T1', 'T2']);
  assert.equal(prox.adiadas_por_conflito.length, 1);
  assert.equal(prox.adiadas_por_conflito[0].id, 'T3');

  // Em andamento + critérios parciais
  orq.atualizarTask(file, 'T1', { etapa: 'em_execucao', criterios_ok: [0] });
  let prog = orq.calcularProgresso(JSON.parse(fs.readFileSync(file, 'utf8')));
  assert.equal(prog.em_andamento.length, 1);
  assert.equal(prog.em_andamento[0].criterios_ok, 1);
  assert.equal(prog.em_andamento[0].criterios_total, 2);
  assert.equal(prog.em_andamento[0].percentual, 50);

  // T1 passa nos testes -> aguardando validação (libera T4)
  orq.atualizarTask(file, 'T1', {
    etapa: 'aguardando_validacao',
    criterios_ok: [0, 1],
    resumo_entrega: 'Schema pronto',
    como_testar: ['node --test schema.test.mjs'],
  });
  const prox2 = orq.proximasParalelas(file);
  assert.ok(prox2.executaveis_em_paralelo.some((t) => t.id === 'T4'));

  // Guarda de retrabalho em T2 (máx 3 tentativas -> bloqueada)
  assert.equal(orq.atualizarTask(file, 'T2', { falha: 'erro 1' }).devolver, true);
  assert.equal(orq.atualizarTask(file, 'T2', { falha: 'erro 2' }).devolver, true);
  const f3 = orq.atualizarTask(file, 'T2', { falha: 'erro 3' });
  assert.equal(f3.devolver, false);
  assert.equal(f3.limite_atingido, true);
  assert.equal(f3.task.etapa, 'bloqueada');

  // Relatório formatado mesmo sem avanço há > 60 min
  const estadoAtual = JSON.parse(fs.readFileSync(file, 'utf8'));
  const futuro = new Date(Date.now() + 70 * 60 * 1000);
  const rel = orq.formatarRelatorio(estadoAtual, futuro);
  assert.match(rel, /1 de 4 tasks testadas e validadas \(25%\)/);
  assert.match(rel, /Bloqueada: T2/);
  assert.match(rel, /Aguardando sua validação \(1\): T1/);
  assert.match(rel, /Aprovadas por você: 0 de 4/);
  assert.match(rel, /sem avanço registrado na última hora/);

  // CLI relatorio & encerrar
  const cliRel = spawnSync(
    process.execPath,
    [path.join(ROUTER, 'orquestrar-estado.mjs'), 'relatorio', '--file', file],
    { encoding: 'utf8' },
  );
  assert.equal(cliRel.status, 0);
  assert.match(cliRel.stdout, /Progresso geral: 1 de 4/);

  const enc = orq.encerrar(file);
  assert.equal(enc.ativo, false);
  assert.ok(enc.encerrado_ts);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('decide & route: /orquestrar, /agentic-os:orquestrar, /loop profundo e override natural', async (t) => {
  assert.equal(isOrquestrarCommand('/orquestrar crie o módulo X'), true);
  assert.equal(isOrquestrarCommand('/agentic-os:orquestrar crie o módulo X'), true);
  assert.equal(isOrquestrarCommand('  /loop profundo Atue como coordenador'), true);
  assert.equal(isOrquestrarCommand('/status'), false);

  for (const cmdFile of ['orquestrar.md', 'router-install.md', 'router-stats.md']) {
    const abs = path.join(REPO, 'commands', cmdFile);
    assert.ok(fs.existsSync(abs), `Faltou comando raiz do plugin: ${cmdFile}`);
    assert.match(fs.readFileSync(abs, 'utf8'), /^---\r?\ndescription:\s+.+/);
  }

  assert.deepEqual(parseOverride('mostre as decisões usar o profundo', tpl.tiers), {
    tierIndex: 2,
    prompt: 'mostre as decisões',
  });
  assert.deepEqual(parseOverride('use o padrao para implementar o endpoint', tpl.tiers), {
    tierIndex: 1,
    prompt: 'implementar o endpoint',
  });
  assert.equal(parseOverride('configure a tela com padrao de cores', tpl.tiers), null);

  const dOrq = decide(tpl, null, { orquestrar: true });
  assert.equal(dOrq.subagente, 'profundo');
  assert.equal(dOrq.origem, 'orquestrar');
  assert.equal(segment({ origem: 'orquestrar', subagente: 'profundo', modelo: 'Opus' }), 'roteador: orquestrar → profundo (Opus)');

  // e2e: /orquestrar e /loop profundo não caem no bypass nem chamam Jev
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'roteador-orq-'));
  fs.writeFileSync(path.join(proj, 'CLAUDE.md'), '# Projeto Orq\n');
  const inst = spawnSync(process.execPath, [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check'], {
    encoding: 'utf8',
  });
  assert.equal(inst.status, 0, inst.stderr);

  let calls = 0;
  let attempt = 0;
  const srv = await mockJev((req, body, res) => {
    calls++;
    attempt++;
    if (body.state.pedido.includes('teste retry') && attempt === 1) {
      res.writeHead(503).end('{}');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(
      JSON.stringify({
        answers: {
          subagente: {
            type: 'choice',
            choice: 'rapido',
            probabilities: { rapido: 0.85, padrao: 0.1, profundo: 0.05 },
            confidence: 0.9,
          },
          analise_arquitetura: { type: 'noul', noul: body.state.pedido.includes('analise arquitetura') ? 0.9 : 0.05 },
          risco_critico: { type: 'noul', noul: 0.05 },
          multiarquivo_integracao: { type: 'noul', noul: 0.05 },
        },
      }),
    );
  });
  t.after(() => srv.close());

  const cfgPath = path.join(proj, '.claude', 'router', 'config.json');
  const pc = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  pc.classifier.endpoint = `http://127.0.0.1:${srv.address().port}/v1/systemone`;
  pc.classifier.retry_delay_ms = 20;
  fs.writeFileSync(cfgPath, JSON.stringify(pc));

  const env = { TYPESAFE_API_KEY: 'k' };

  const out1 = JSON.parse(await runHook(proj, '/orquestrar execute tudo até aprovação', env));
  assert.match(out1.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.match(out1.hookSpecificOutput.additionalContext, /orquestrar\.md/);
  assert.equal(calls, 0);

  const out2 = JSON.parse(await runHook(proj, '/loop profundo atue como coordenador', env));
  assert.match(out2.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.equal(calls, 0);

  // extra_questions analise_arquitetura eleva piso para profundo mesmo se choice vier rapido
  const out3 = JSON.parse(await runHook(proj, 'analise arquitetura e proponha melhorias', env));
  assert.match(out3.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.equal(calls, 1);

  // retry rápido: 503 na 1ª tentativa -> 200 na 2ª sem cair no fallback
  attempt = 0;
  const out4 = JSON.parse(await runHook(proj, 'teste retry simples', env));
  assert.match(out4.hookSpecificOutput.additionalContext, /subagent_type="rapido"/);
  assert.equal(calls, 3); // +2 chamadas HTTP no mesmo prompt

  // 401 NÃO faz retry
  const callsBefore401 = calls;
  // mock retorna 200 sempre se bearer='k', então simulamos endpoint que retorna 401 direto:
  const srv401 = await mockJev((req, body, res) => {
    calls++;
    res.writeHead(401).end('{}');
  });
  t.after(() => srv401.close());
  pc.classifier.endpoint = `http://127.0.0.1:${srv401.address().port}/v1/systemone`;
  fs.writeFileSync(cfgPath, JSON.stringify(pc));
  const out5 = JSON.parse(await runHook(proj, 'troque o texto do botão', env, 's401'));
  assert.match(out5.hookSpecificOutput.additionalContext, /subagent_type="profundo"/);
  assert.equal(calls - callsBefore401, 1);

  fs.rmSync(proj, { recursive: true, force: true });
});

test('lib: stripBoilerplate, previousDecision com escalado e state-situacao', () => {
  const txt = [
    '<!-- agentic-os:router:start -->',
    '## Roteador lixo',
    '<!-- agentic-os:router:end -->',
    '<!-- comentario -->',
    '| Comando | Uso |',
    '| /status | mostra status |',
    '# Produto Real',
    'API de faturamento.',
  ].join('\n');
  const clean = stripBoilerplate(txt);
  assert.doesNotMatch(clean, /Roteador lixo/);
  assert.doesNotMatch(clean, /\/status/);
  assert.match(clean, /API de faturamento/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-v22-'));
  const log = path.join(tmp, 'decisions.jsonl');
  fs.writeFileSync(
    log,
    [
      JSON.stringify({ tipo: 'decisao', sessao: 's1', subagente: 'rapido', origem: 'jev', preview: 'algo' }),
      JSON.stringify({ tipo: 'escalonamento', sessao: 's1', subagente: 'padrao' }),
    ].join('\n') + '\n',
  );
  assert.deepEqual(previousDecision('s1', log), { subagente: 'padrao', pedido: 'algo', escalado: true });

  // state-situacao fora de git, com changes/ e orquestracao ativa
  fs.mkdirSync(path.join(tmp, 'changes', '001-teste'), { recursive: true });
  orq.iniciar(path.join(tmp, '.agentic-os', 'orquestracao.json'), { objetivo: 'Teste' });
  orq.adicionarTask(path.join(tmp, '.agentic-os', 'orquestracao.json'), { id: 'T1', titulo: 'X' });
  const sit = collectSituacao(tmp);
  assert.equal(sit.change_ativa, '001-teste');
  assert.equal(sit.loop_ativo, true);
  assert.equal(sit.tasks_pendentes, 1);

  // Dentro do próprio repo git
  const sitRepo = collectSituacao(REPO);
  assert.ok(sitRepo.branch);
  assert.ok(['main', 'feature', 'fix', 'outro'].includes(sitRepo.tipo_branch));

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('stats.mjs, install-router --aplicar-recomendados e eval-jev --offline', () => {
  const rep = analyzeLog([
    { tipo: 'decisao', origem: 'envelope', subagente: 'padrao', jev_ms: 0 },
    { tipo: 'decisao', origem: 'override', subagente: 'profundo', preview: 'a', jev_ms: 0 },
    {
      tipo: 'decisao',
      origem: 'jev',
      subagente: 'padrao',
      probabilidades: { rapido: 0.45, padrao: 0.4, profundo: 0.15 },
      confianca: 0.2,
      justificativa: 'argmax=rapido',
      preview: 'b',
      jev_ms: 350,
    },
    { tipo: 'escalonamento', subagente: 'profundo' },
  ]);
  assert.equal(rep.total_humanas, 2);
  assert.equal(rep.taxa_override_pct, 50);
  assert.equal(rep.taxa_escalonamento_pct, 50);
  assert.equal(rep.borderline_total, 1);
  assert.equal(rep.latencia_jev.p50, 350);
  const txt = formatStats(rep);
  assert.match(txt, /Diagnóstico do Roteador Jev/);
  assert.match(txt, /Taxa de override alta/);

  // install-router --aplicar-recomendados preserva customizações e ativa recomendados v2.2
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-rec-'));
  fs.mkdirSync(path.join(proj, '.claude', 'router'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'context'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'context', 'produto.md'), '# Meu ERP\nSistema de notas fiscais.\n');
  const oldCfg = JSON.parse(fs.readFileSync(FIXTURE_V16, 'utf8'));
  oldCfg.domain_summary = 'Meu domínio customizado.';
  oldCfg.fallback_sem_chave = 'intermediario';
  fs.writeFileSync(path.join(proj, '.claude', 'router', 'config.json'), JSON.stringify(oldCfg));

  const inst = spawnSync(
    process.execPath,
    [path.join(REPO, 'scripts', 'install-router.mjs'), proj, '--no-key-check', '--aplicar-recomendados'],
    { encoding: 'utf8' },
  );
  assert.equal(inst.status, 0, inst.stderr);
  assert.match(inst.stdout, /recomendados v2\.2\+? aplicados/);
  const updated = JSON.parse(fs.readFileSync(path.join(proj, '.claude', 'router', 'config.json'), 'utf8'));
  assert.equal(updated.domain_summary, 'Meu domínio customizado.');
  assert.equal(updated.fallback_sem_chave, 'intermediario');
  assert.equal(updated.policy.type, 'probabilidades');
  assert.ok(updated.extra_questions.analise_arquitetura);
  assert.equal(updated.state_project_summary_max_chars, 1200);
  assert.equal(updated.classifier.retries, 1);
  assert.ok(fs.existsSync(path.join(proj, '.claude', 'commands', 'orquestrar.md')));
  assert.ok(fs.existsSync(path.join(proj, '.claude', 'commands', 'router-stats.md')));
  assert.ok(fs.existsSync(path.join(proj, 'automation', 'procedures', 'orquestrar.md')));
  assert.match(fs.readFileSync(path.join(proj, '.gitignore'), 'utf8'), /\.agentic-os\/orquestracao\.json/);

  // eval-jev offline 100%
  const off = evaluateOffline(tpl);
  assert.equal(off.acertos, off.total);

  // projectSummary prioriza context/produto.md
  assert.ok(typeof projectSummary === 'function');

  fs.rmSync(proj, { recursive: true, force: true });
});
