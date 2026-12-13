#!/usr/bin/env node
// Motor leve de Spec-Driven Development (SDD) em pasta dedicada `specs/`.
// Sem dependências externas. Mantém sincronismo bidirecional com orquestrar-estado.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function slugify(txt) {
  return String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function proximoId(cwd) {
  const dir = path.join(cwd, 'specs');
  if (!fs.existsSync(dir)) return '001';
  let max = 0;
  for (const name of fs.readdirSync(dir)) {
    const m = name.match(/^(\d+)-.*\.md$/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return String(max + 1).padStart(3, '0');
}

export function criarSpec(
  cwd,
  { id = null, slug = null, titulo = '', objetivo = '', tipo = 'feature', entra = [], naoEntra = [], criterios = [], tasks = [] } = {},
) {
  const num = id ? String(id).padStart(3, '0') : proximoId(cwd);
  const sl = slug ? slugify(slug) : slugify(titulo) || 'spec';
  const nome = `${num}-${sl}.md`;
  const rel = `specs/${nome}`;
  const abs = path.join(cwd, 'specs', nome);
  fs.mkdirSync(path.dirname(abs), { recursive: true });

  const titleLine = `# SPEC-${num}: ${titulo || sl}`;
  const blocoEntra = entra.length ? entra.map((x) => `- ${x}`) : ['- Implementar o fluxo principal da SPEC'];
  const blocoNaoEntra = naoEntra.length ? naoEntra.map((x) => `- ${x}`) : ['- Itens fora deste escopo'];
  const blocoCriterios = criterios.length ? criterios.map((c) => `- [ ] ${c}`) : [`- [ ] Testes e build passam após implementar ${titulo || sl}`];
  const blocoTasks = tasks.length
    ? tasks.map((t, i) => {
        if (typeof t === 'string') return `- [ ] T${i + 1} [padrao] ${t}`;
        const tid = t.id || `T${i + 1}`;
        const resp = t.responsavel || 'padrao';
        const dep = Array.isArray(t.dependencias) && t.dependencias.length ? ` (dep: ${t.dependencias.join(', ')})` : '';
        const arqs = Array.isArray(t.arquivos_alvo) && t.arquivos_alvo.length ? ` | arquivos: ${t.arquivos_alvo.join(', ')}` : '';
        return `- [ ] ${tid} [${resp}] ${t.titulo || t.descricao || tid}${dep}${arqs}`;
      })
    : [`- [ ] T1 [padrao] Implementar ${titulo || sl}`, `- [ ] T2 [profundo] Validar critérios integrados de ${titulo || sl} (dep: T1)`];

  const md = [
    titleLine,
    '',
    '- **Status:** pendente',
    `- **Tipo:** ${tipo === 'fix' ? 'fix' : 'feature'}`,
    '- **Cartão GitHub:** (nenhum)',
    '- **Branch:** (pendente)',
    '',
    '## Objetivo',
    objetivo || `Entregar ${titulo || sl} de ponta a ponta até validação final.`,
    '',
    '## Escopo',
    '### Entra',
    ...blocoEntra,
    '',
    '### Não entra',
    ...blocoNaoEntra,
    '',
    '## Critérios de aceite',
    ...blocoCriterios,
    '',
    '## Tasks',
    ...blocoTasks,
    '',
  ].join('\n');

  fs.writeFileSync(abs, md, 'utf8');
  return { id: num, slug: sl, arquivo: rel, caminho: abs };
}

function parseMeta(raw, label) {
  const m = raw.match(new RegExp(`^-\\s*\\*\\*${label}:\\*\\*\\s*(.+)$`, 'im'));
  return m ? m[1].trim() : null;
}

function parseTaskLine(texto, checked, idx) {
  // Formatos aceitos:
  //   T1 [rapido] Descrição (dep: T0, T2) | arquivos: a.js, b.js
  //   Descrição simples (vira T<idx+1> [padrao])
  let rest = texto.trim();
  let id = `T${idx + 1}`;
  let responsavel = 'padrao';
  let dependencias = [];
  let arquivos_alvo = [];

  const mId = rest.match(/^(T\d+|[A-Za-z]+-\d+)\s+(.*)$/);
  if (mId) {
    id = mId[1];
    rest = mId[2].trim();
  }
  const mResp = rest.match(/^\[(rapido|padrao|profundo|arquiteto|fable)\]\s*(.*)$/i);
  if (mResp) {
    const r = mResp[1].toLowerCase();
    responsavel = r === 'fable' ? 'arquiteto' : r;
    rest = mResp[2].trim();
  }
  const mArqs = rest.match(/\|\s*arquivos:\s*(.+)$/i);
  if (mArqs) {
    arquivos_alvo = mArqs[1].split(',').map((s) => s.trim()).filter(Boolean);
    rest = rest.slice(0, mArqs.index).trim();
  }
  const mDep = rest.match(/\(dep:\s*([^)]+)\)\s*$/i);
  if (mDep) {
    dependencias = mDep[1].split(',').map((s) => s.trim()).filter(Boolean);
    rest = rest.slice(0, mDep.index).trim();
  }
  return { id, titulo: rest, responsavel, dependencias, arquivos_alvo, ok: checked };
}

export function parseSpec(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const h1 = raw.match(/^#\s+(?:SPEC-([A-Za-z0-9_-]+):\s*)?(.+)$/m);
  const id = h1?.[1] || path.basename(filePath).match(/^(\d+)-/)?.[1] || null;
  const titulo = h1 ? h1[2].trim() : path.basename(filePath, '.md');
  const status = (parseMeta(raw, 'Status') || 'pendente').toLowerCase();
  const tipoRaw = (parseMeta(raw, 'Tipo') || 'feature').toLowerCase();
  const tipo = tipoRaw === 'fix' ? 'fix' : 'feature';
  const cardRaw = parseMeta(raw, 'Cart[aã]o GitHub') || '';
  const cardMatch = cardRaw.match(/#?(\d+)/);
  const card_id = cardMatch ? Number(cardMatch[1]) : null;
  const branchRaw = parseMeta(raw, 'Branch') || '';
  const branch = branchRaw && !/^\(pendente\)$/i.test(branchRaw) ? branchRaw : null;

  let secao = '';
  const objetivoLinhas = [];
  const criterios = [];
  const tasks = [];
  let cerca = false;

  for (const linha of raw.split('\n')) {
    if (/^\s*```/.test(linha)) {
      cerca = !cerca;
      continue;
    }
    if (cerca) continue;
    const h2 = linha.match(/^##\s+(.+)$/);
    if (h2) {
      secao = h2[1].trim().toLowerCase();
      continue;
    }
    if (secao.startsWith('objetivo') && linha.trim()) {
      objetivoLinhas.push(linha.trim());
      continue;
    }
    const chk = linha.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+?)\s*$/);
    if (!chk) continue;
    const ok = chk[1].toLowerCase() === 'x';
    if (secao.includes('crit')) {
      criterios.push({ texto: chk[2].trim(), ok });
    } else if (secao.includes('task') || secao.includes('tarefa') || secao.includes('subativ')) {
      tasks.push(parseTaskLine(chk[2], ok, tasks.length));
    }
  }

  return {
    id,
    titulo,
    status,
    tipo,
    card_id,
    branch,
    objetivo: objetivoLinhas.join(' '),
    criterios,
    tasks,
  };
}

export function listarSpecs(cwd) {
  const dir = path.join(cwd, 'specs');
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  return files.map((f) => {
    const p = parseSpec(path.join(dir, f));
    const tasks_total = p.tasks.length;
    const tasks_ok = p.tasks.filter((t) => t.ok).length;
    const criterios_total = p.criterios.length;
    const criterios_ok = p.criterios.filter((c) => c.ok).length;
    const total = tasks_total || criterios_total;
    const ok = tasks_total ? tasks_ok : criterios_ok;
    return {
      arquivo: `specs/${f}`,
      id: p.id,
      titulo: p.titulo,
      status: p.status,
      tipo: p.tipo,
      card_id: p.card_id,
      branch: p.branch,
      tasks_ok,
      tasks_total,
      criterios_ok,
      criterios_total,
      percentual: total ? Math.round((ok / total) * 100) : 0,
    };
  });
}

function setMetaLine(lines, labelRegex, replacementValue) {
  const re = new RegExp(`^(-\\s*\\*\\*[^*]+:\\*\\*\\s*)(.+)$`, 'i');
  for (let i = 0; i < lines.length; i++) {
    if (labelRegex.test(lines[i])) {
      const m = lines[i].match(re);
      if (m) {
        lines[i] = `${m[1]}${replacementValue}`;
        return true;
      }
    }
  }
  return false;
}

export function atualizarSpecNoDisco(
  filePath,
  { status, card_id, branch, tasksOkIds = null, criteriosOkIndices = null, adicionarTasks = null } = {},
) {
  if (!fs.existsSync(filePath)) return false;
  const rawOriginal = fs.readFileSync(filePath, 'utf8');
  const eol = rawOriginal.includes('\r\n') ? '\r\n' : '\n';
  const lines = rawOriginal.replace(/\r\n/g, '\n').split('\n');

  if (status != null) setMetaLine(lines, /^-\s*\*\*Status:\*\*/i, status);
  if (card_id !== undefined) setMetaLine(lines, /^-\s*\*\*Cart[aã]o GitHub:\*\*/i, card_id ? `#${card_id}` : '(nenhum)');
  if (branch !== undefined) setMetaLine(lines, /^-\s*\*\*Branch:\*\*/i, branch || '(pendente)');

  const taskSet = Array.isArray(tasksOkIds) ? new Set(tasksOkIds.map(String)) : null;
  const critSet = Array.isArray(criteriosOkIndices) ? new Set(criteriosOkIndices.map(Number)) : null;

  let secao = '';
  let critIdx = 0;
  let taskIdx = 0;
  let lastTaskLine = -1;
  const existingTaskIds = new Set();

  for (let i = 0; i < lines.length; i++) {
    const h2 = lines[i].match(/^##\s+(.+)$/);
    if (h2) {
      secao = h2[1].trim().toLowerCase();
      continue;
    }
    const chk = lines[i].match(/^(\s*[-*]\s+\[)([ xX])(\]\s+(.+?)\s*)$/);
    if (!chk) continue;

    if (secao.includes('crit')) {
      if (critSet) {
        lines[i] = `${chk[1]}${critSet.has(critIdx) ? 'x' : ' '}${chk[3]}`;
      }
      critIdx++;
    } else if (secao.includes('task') || secao.includes('tarefa') || secao.includes('subativ')) {
      const parsed = parseTaskLine(chk[4], chk[2].toLowerCase() === 'x', taskIdx);
      existingTaskIds.add(parsed.id);
      if (taskSet) {
        lines[i] = `${chk[1]}${taskSet.has(parsed.id) ? 'x' : ' '}${chk[3]}`;
      }
      lastTaskLine = i;
      taskIdx++;
    }
  }

  if (Array.isArray(adicionarTasks) && adicionarTasks.length) {
    const novas = adicionarTasks
      .filter((t) => t?.id && !existingTaskIds.has(String(t.id)))
      .map((t) => {
        const resp = t.responsavel || 'padrao';
        const dep = Array.isArray(t.dependencias) && t.dependencias.length ? ` (dep: ${t.dependencias.join(', ')})` : '';
        return `- [ ] ${t.id} [${resp}] ${t.titulo || t.id}${dep}`;
      });
    if (novas.length) {
      if (lastTaskLine !== -1) lines.splice(lastTaskLine + 1, 0, ...novas);
      else lines.push('', '## Tasks', ...novas);
    }
  }

  fs.writeFileSync(filePath, lines.join(eol), 'utf8');
  return true;
}

export function detectarGithubHabilitado(cwd) {
  const govPath = path.join(cwd, '.agentic-os', 'governanca.json');
  if (!fs.existsSync(govPath)) return false;
  try {
    const gov = JSON.parse(fs.readFileSync(govPath, 'utf8'));
    return gov?.github_habilitado !== false;
  } catch {
    return false;
  }
}

export function detectarClaudeMax(cwd) {
  const cfgPath = path.join(cwd, '.claude', 'router', 'config.json');
  if (!fs.existsSync(cfgPath)) return false;
  try {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (cfg?.plan_tier === 'max') return true;
    return Array.isArray(cfg?.tiers) && cfg.tiers.some((t) => t.id === 'supremo' || t.agent === 'arquiteto');
  } catch {
    return false;
  }
}

export async function carregarSpecNoOrquestrador(
  cwd,
  specRel,
  estadoFile = path.join(cwd, '.agentic-os', 'orquestracao.json'),
  { github_habilitado = null, claude_max = null } = {},
) {
  const absSpec = path.isAbsolute(specRel) ? specRel : path.resolve(cwd, specRel);
  if (!fs.existsSync(absSpec)) throw new Error(`SPEC não encontrada: ${specRel}`);
  const relNorm = path.relative(cwd, absSpec).replace(/\\/g, '/');
  const spec = parseSpec(absSpec);
  const gh = github_habilitado === null ? detectarGithubHabilitado(cwd) : Boolean(github_habilitado);
  const max = claude_max === null ? detectarClaudeMax(cwd) : Boolean(claude_max);

  const orqMod = await import('./orquestrar-estado.mjs');
  const estado = orqMod.iniciar(estadoFile, {
    objetivo: `${spec.titulo}${spec.objetivo ? ` — ${spec.objetivo}` : ''}`,
    spec_arquivo: relNorm,
    modo_validacao: 'final_spec',
    github_habilitado: gh,
    card_id: spec.card_id,
    branch: spec.branch,
    claude_max: max,
  });

  const criteriosTextos = spec.criterios.map((c) => c.texto);
  const tasksBase = spec.tasks.length
    ? spec.tasks
    : [{ id: 'T1', titulo: `Executar ${spec.titulo}`, responsavel: 'padrao', dependencias: [], arquivos_alvo: [], ok: false }];

  let adicionadas = 0;
  for (const t of tasksBase) {
    const r = orqMod.adicionarTask(estadoFile, {
      id: t.id,
      titulo: t.titulo,
      responsavel: t.responsavel,
      resultado_esperado: spec.objetivo || spec.titulo,
      dependencias: t.dependencias || [],
      criterios: criteriosTextos.length ? criteriosTextos : [t.titulo],
      arquivos_alvo: t.arquivos_alvo || [],
      etapa: t.ok ? 'aguardando_validacao' : 'pendente',
    });
    if (r.adicionada) adicionadas++;
  }

  atualizarSpecNoDisco(absSpec, { status: 'em_andamento' });
  return { estado, spec, spec_arquivo: relNorm, tasks_adicionadas: adicionadas, github_habilitado: gh, claude_max: max };
}

function parseArgs(argv) {
  const out = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq !== -1) flags[a.slice(2, eq)] = a.slice(eq + 1);
      else if (argv[i + 1] != null && !argv[i + 1].startsWith('--')) flags[a.slice(2)] = argv[++i];
      else flags[a.slice(2)] = true;
    } else {
      out.push(a);
    }
  }
  return { cmd: out[0], rest: out.slice(1), flags };
}

async function runCli() {
  const cwd = process.cwd();
  const { cmd, rest, flags } = parseArgs(process.argv.slice(2));
  if (!cmd) {
    console.error('Uso: spec-engine.mjs <new|list|parse|load|status> [args]');
    process.exit(1);
  }
  if (cmd === 'new') {
    const titulo = rest.join(' ') || flags.titulo || '';
    const r = criarSpec(cwd, {
      id: flags.id || null,
      slug: flags.slug || null,
      titulo,
      objetivo: flags.objetivo || '',
      tipo: flags.tipo || 'feature',
      criterios: flags.criterios ? String(flags.criterios).split('|') : [],
    });
    console.log(JSON.stringify(r, null, 2));
    return;
  }
  if (cmd === 'list' || cmd === 'status') {
    console.log(JSON.stringify(listarSpecs(cwd), null, 2));
    return;
  }
  if (cmd === 'parse') {
    const target = rest[0] || flags.file;
    if (!target) throw new Error('Informe o arquivo da SPEC');
    console.log(JSON.stringify(parseSpec(path.resolve(cwd, target)), null, 2));
    return;
  }
  if (cmd === 'load') {
    const target = rest[0] || flags.file;
    if (!target) throw new Error('Informe o arquivo da SPEC');
    const gh = flags['sem-github'] ? false : flags['com-github'] ? true : null;
    const max = flags['claude-max'] ? true : flags['sem-claude-max'] ? false : null;
    const estadoFile = flags.estado ? path.resolve(cwd, flags.estado) : path.join(cwd, '.agentic-os', 'orquestracao.json');
    const r = await carregarSpecNoOrquestrador(cwd, target, estadoFile, { github_habilitado: gh, claude_max: max });
    console.log(JSON.stringify(r, null, 2));
    return;
  }
  console.error(`Subcomando desconhecido: ${cmd}`);
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}
