#!/usr/bin/env node
// Motor de estado e relatório horário do comando /orquestrar.
// Sem dependências externas. Estado padrão: .agentic-os/orquestracao.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { atualizarSpecNoDisco } from './spec-engine.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_STATE_FILE = path.resolve(SCRIPT_DIR, '..', '..', '.agentic-os', 'orquestracao.json');

const ETAPAS_VALIDAS = new Set([
  'pendente',
  'em_execucao',
  'em_teste',
  'aguardando_validacao',
  'aprovada',
  'bloqueada',
]);

function loadState(file) {
  const txt = fs.readFileSync(file, 'utf8');
  return JSON.parse(txt);
}

function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

function normCriterios(list) {
  if (!Array.isArray(list)) return [];
  return list.map((c) => {
    if (typeof c === 'string') return { texto: c, ok: false };
    return { texto: String(c?.texto || ''), ok: Boolean(c?.ok) };
  });
}

function normArquivos(list) {
  if (!Array.isArray(list)) return [];
  return list.map((a) => String(a || '').replace(/\\/g, '/').trim()).filter(Boolean);
}

export function iniciar(
  file = DEFAULT_STATE_FILE,
  {
    objetivo = '',
    cron_id = null,
    spec_arquivo = null,
    modo_validacao = null,
    github_habilitado = null,
    card_id = null,
    branch = null,
    claude_max = false,
  } = {},
) {
  const agora = new Date().toISOString();
  const state = {
    ativo: true,
    inicio_ts: agora,
    ultima_atualizacao_ts: agora,
    objetivo: String(objetivo || ''),
    cron_id: cron_id || null,
    spec_arquivo: spec_arquivo || null,
    modo_validacao: modo_validacao || (spec_arquivo ? 'final_spec' : 'por_task'),
    github_habilitado: github_habilitado === null ? null : Boolean(github_habilitado),
    card_id: card_id ?? null,
    branch: branch || null,
    claude_max: Boolean(claude_max),
    tasks: [],
  };
  saveState(file, state);
  return state;
}

function sincronizarSpec(file, state, { statusOverride = null } = {}) {
  if (!state?.spec_arquivo) return;
  const dir = path.dirname(file);
  const root = path.basename(dir) === '.agentic-os' ? path.resolve(dir, '..') : process.cwd();
  const absSpec = path.isAbsolute(state.spec_arquivo) ? state.spec_arquivo : path.resolve(root, state.spec_arquivo);
  if (!fs.existsSync(absSpec)) return;
  const tasksOkIds = (state.tasks || [])
    .filter((t) => t.etapa === 'aguardando_validacao' || t.etapa === 'aprovada')
    .map((t) => t.id);
  const todasTestadas = (state.tasks || []).length > 0 && tasksOkIds.length === state.tasks.length;
  const status = statusOverride || (todasTestadas ? 'aguardando_validacao' : 'em_andamento');
  atualizarSpecNoDisco(absSpec, {
    status,
    ...(state.card_id !== undefined ? { card_id: state.card_id } : {}),
    ...(state.branch !== undefined ? { branch: state.branch } : {}),
    tasksOkIds,
  });
}

export function adicionarTask(file = DEFAULT_STATE_FILE, task = {}) {
  if (!task || !task.id) throw new Error('task.id é obrigatório');
  const state = loadState(file);
  const id = String(task.id);
  const existente = state.tasks.find((t) => t.id === id);
  if (existente) {
    return { adicionada: false, task: existente };
  }
  const nova = {
    id,
    titulo: String(task.titulo || id),
    responsavel: String(task.responsavel || 'padrao'),
    resultado_esperado: String(task.resultado_esperado || ''),
    dependencias: Array.isArray(task.dependencias) ? task.dependencias.map(String) : [],
    criterios: normCriterios(task.criterios),
    arquivos_alvo: normArquivos(task.arquivos_alvo),
    max_tentativas: typeof task.max_tentativas === 'number' && task.max_tentativas > 0 ? task.max_tentativas : 3,
    etapa: ETAPAS_VALIDAS.has(task.etapa) ? task.etapa : 'pendente',
    tentativas: typeof task.tentativas === 'number' ? task.tentativas : 0,
    bloqueio: task.bloqueio ?? null,
    ultima_falha: task.ultima_falha ?? null,
    como_testar: Array.isArray(task.como_testar) ? task.como_testar.map(String) : [],
    resumo_entrega: String(task.resumo_entrega || ''),
    aprovada_usuario: Boolean(task.aprovada_usuario),
  };
  state.tasks.push(nova);
  state.ultima_atualizacao_ts = new Date().toISOString();
  saveState(file, state);
  return { adicionada: true, task: nova };
}

export function atualizarTask(file = DEFAULT_STATE_FILE, id, patch = {}) {
  const state = loadState(file);
  const task = state.tasks.find((t) => t.id === String(id));
  if (!task) throw new Error(`Task não encontrada: ${id}`);

  if (patch.titulo != null) task.titulo = String(patch.titulo);
  if (patch.responsavel != null) task.responsavel = String(patch.responsavel);
  if (patch.resultado_esperado != null) task.resultado_esperado = String(patch.resultado_esperado);
  if (Array.isArray(patch.dependencias)) task.dependencias = patch.dependencias.map(String);
  if (Array.isArray(patch.arquivos_alvo)) task.arquivos_alvo = normArquivos(patch.arquivos_alvo);
  if (Array.isArray(patch.criterios)) task.criterios = normCriterios(patch.criterios);
  if (Array.isArray(patch.criterios_ok)) {
    const allBools = patch.criterios_ok.length > 0 && patch.criterios_ok.every((v) => typeof v === 'boolean');
    if (allBools) {
      task.criterios.forEach((c, idx) => {
        if (idx < patch.criterios_ok.length) c.ok = patch.criterios_ok[idx];
      });
    } else {
      const okSet = new Set(patch.criterios_ok.map((n) => Number(n)));
      task.criterios.forEach((c, idx) => {
        c.ok = okSet.has(idx);
      });
    }
  }
  if (Array.isArray(patch.como_testar)) task.como_testar = patch.como_testar.map(String);
  if (patch.resumo_entrega != null) task.resumo_entrega = String(patch.resumo_entrega);
  if (patch.bloqueio !== undefined) task.bloqueio = patch.bloqueio;
  if (patch.aprovada_usuario !== undefined) {
    task.aprovada_usuario = Boolean(patch.aprovada_usuario);
    if (task.aprovada_usuario && !patch.etapa) task.etapa = 'aprovada';
  }
  if (patch.etapa != null) {
    if (!ETAPAS_VALIDAS.has(patch.etapa)) throw new Error(`Etapa inválida: ${patch.etapa}`);
    task.etapa = patch.etapa;
    if (patch.etapa === 'aprovada') task.aprovada_usuario = true;
    if (patch.etapa !== 'bloqueada' && patch.bloqueio === undefined) task.bloqueio = null;
  }

  let resExtra = {};
  if (typeof patch.falha === 'string' && patch.falha.trim()) {
    task.tentativas += 1;
    task.ultima_falha = patch.falha.trim();
    const limite = task.tentativas >= task.max_tentativas;
    if (limite && state.claude_max && task.responsavel !== 'arquiteto') {
      // Resgate automático pelo Fable 5.2 (1 tentativa final acima do Opus) antes de declarar bloqueio.
      task.responsavel = 'arquiteto';
      task.max_tentativas += 1;
      task.etapa = 'pendente';
      resExtra = { devolver: true, escalado_arquiteto: true, limite_atingido: false };
    } else if (limite) {
      task.etapa = 'bloqueada';
      if (!task.bloqueio) {
        task.bloqueio = `Limite de ${task.max_tentativas} tentativas atingido: ${task.ultima_falha}`;
      }
      resExtra = { devolver: false, limite_atingido: true };
    } else {
      task.etapa = 'pendente';
      resExtra = { devolver: true, limite_atingido: false };
    }
  }

  state.ultima_atualizacao_ts = new Date().toISOString();
  saveState(file, state);
  sincronizarSpec(file, state);
  return { task, ...resExtra };
}

export function proximasParalelas(estadoOuCaminho = DEFAULT_STATE_FILE) {
  const state = typeof estadoOuCaminho === 'string' ? loadState(estadoOuCaminho) : estadoOuCaminho;
  const prontas = new Set(
    (state.tasks || [])
      .filter((t) => t.etapa === 'aguardando_validacao' || t.etapa === 'aprovada')
      .map((t) => t.id),
  );
  const elegiveis = (state.tasks || []).filter(
    (t) => t.etapa === 'pendente' && (t.dependencias || []).every((dep) => prontas.has(dep)),
  );

  const executaveis_em_paralelo = [];
  const adiadas_por_conflito = [];
  const arquivosEmUso = new Set();

  for (const t of elegiveis) {
    const alvos = normArquivos(t.arquivos_alvo);
    const conflitos = alvos.filter((a) => arquivosEmUso.has(a));
    if (conflitos.length) {
      adiadas_por_conflito.push({ id: t.id, titulo: t.titulo, conflitos });
      continue;
    }
    for (const a of alvos) arquivosEmUso.add(a);
    executaveis_em_paralelo.push(t);
  }

  return { executaveis_em_paralelo, adiadas_por_conflito };
}

export function calcularProgresso(estado) {
  const tasks = Array.isArray(estado?.tasks) ? estado.tasks : [];
  const total = tasks.length;
  const testadas_validadas = tasks.filter(
    (t) => t.etapa === 'aguardando_validacao' || t.etapa === 'aprovada',
  ).length;
  const percentual_geral = total ? Math.round((testadas_validadas / total) * 100) : 0;

  const em_andamento = tasks
    .filter((t) => t.etapa === 'em_execucao' || t.etapa === 'em_teste')
    .map((t) => {
      const criterios = Array.isArray(t.criterios) ? t.criterios : [];
      const criterios_total = criterios.length;
      const criterios_ok = criterios.filter((c) => c.ok).length;
      const percentual = criterios_total ? Math.round((criterios_ok / criterios_total) * 100) : 0;
      return {
        id: t.id,
        titulo: t.titulo,
        responsavel: t.responsavel,
        etapa: t.etapa,
        criterios_ok,
        criterios_total,
        percentual,
      };
    });

  const bloqueadas = tasks
    .filter((t) => t.etapa === 'bloqueada')
    .map((t) => ({
      id: t.id,
      titulo: t.titulo,
      motivo: t.bloqueio || t.ultima_falha || 'sem motivo informado',
    }));

  const aguardando_validacao = tasks
    .filter((t) => t.etapa === 'aguardando_validacao')
    .map((t) => ({
      id: t.id,
      titulo: t.titulo,
      resumo_entrega: t.resumo_entrega || t.resultado_esperado || '',
      como_testar: t.como_testar || [],
    }));

  const aprovadas_usuario = tasks.filter((t) => t.aprovada_usuario || t.etapa === 'aprovada').length;
  const pronto_para_validacao_final = total > 0 && testadas_validadas === total && bloqueadas.length === 0;
  const pronto_para_encerrar = total > 0 && aprovadas_usuario === total;

  return {
    total,
    testadas_validadas,
    percentual_geral,
    em_andamento,
    bloqueadas,
    aguardando_validacao,
    aprovadas_usuario,
    pronto_para_validacao_final,
    pronto_para_encerrar,
  };
}

export function formatarRelatorio(estado, agora = new Date()) {
  const dt = agora instanceof Date ? agora : new Date(agora);
  const hhmm = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  const p = calcularProgresso(estado);
  const modo = estado.github_habilitado
    ? `GitHub${estado.card_id ? ` (Cartão #${estado.card_id})` : ''}`
    : estado.github_habilitado === false
      ? 'Local (sem GitHub)'
      : null;
  const linhas = [
    `Status /orquestrar — ${hhmm} (${dt.toISOString()})`,
    estado.objetivo ? `Objetivo: ${estado.objetivo}` : null,
    estado.spec_arquivo ? `SPEC: ${estado.spec_arquivo}${modo ? ` | Modo: ${modo}` : ''}${estado.branch ? ` | Branch: ${estado.branch}` : ''}` : null,
    '',
    `Progresso geral: ${p.testadas_validadas} de ${p.total} tasks testadas e validadas (${p.percentual_geral}%).`,
    '',
    'Progresso por atividade:',
  ].filter((x) => x !== null);

  if (p.em_andamento.length) {
    for (const a of p.em_andamento) {
      linhas.push(
        `- ${a.id} (${a.titulo}) | responsável: ${a.responsavel} | etapa: ${a.etapa} | ${a.criterios_ok} de ${a.criterios_total} critérios atendidos (${a.percentual}%)`,
      );
    }
  } else {
    linhas.push('- Nenhuma task em execução ou teste no momento.');
  }

  linhas.push('', 'Pendências:');
  if (p.bloqueadas.length) {
    for (const b of p.bloqueadas) {
      linhas.push(`- Bloqueada: ${b.id} (${b.titulo}) — motivo: ${b.motivo}`);
    }
  } else {
    linhas.push('- Bloqueadas: nenhuma.');
  }

  if (p.aguardando_validacao.length) {
    linhas.push(`- Aguardando sua validação (${p.aguardando_validacao.length}): ${p.aguardando_validacao.map((x) => `${x.id} (${x.titulo})`).join(', ')}`);
  } else {
    linhas.push('- Aguardando sua validação: nenhuma.');
  }

  linhas.push(`- Aprovadas por você: ${p.aprovadas_usuario} de ${p.total}.`);
  if (p.pronto_para_validacao_final && estado.modo_validacao === 'final_spec' && !p.pronto_para_encerrar) {
    linhas.push('- Validação final: 100% da SPEC testada — aguardando sua validação antes de subir na main.');
  }

  if (estado.ultima_atualizacao_ts) {
    const diffMs = dt.getTime() - new Date(estado.ultima_atualizacao_ts).getTime();
    if (diffMs >= 60 * 60 * 1000) {
      linhas.push('- Observação: sem avanço registrado na última hora.');
    }
  }

  return linhas.join('\n');
}

export function encerrar(file = DEFAULT_STATE_FILE) {
  const state = loadState(file);
  const agora = new Date().toISOString();
  state.ativo = false;
  state.encerrado_ts = agora;
  state.ultima_atualizacao_ts = agora;
  saveState(file, state);
  sincronizarSpec(file, state, { statusOverride: 'concluida' });
  return state;
}

function parseCli(argv) {
  const args = [...argv];
  let file = path.resolve(process.cwd(), '.agentic-os', 'orquestracao.json');
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--file' && args[i + 1]) {
      file = path.resolve(args[++i]);
    } else if (args[i].startsWith('--file=')) {
      file = path.resolve(args[i].slice(7));
    } else {
      out.push(args[i]);
    }
  }
  const cmd = out[0];
  const getFlag = (name) => {
    const idx = out.indexOf(name);
    if (idx !== -1 && out[idx + 1] != null) return out[idx + 1];
    const eq = out.find((x) => x.startsWith(`${name}=`));
    return eq ? eq.slice(name.length + 1) : null;
  };
  return { file, cmd, rest: out.slice(1), getFlag };
}

function runCli() {
  const { file, cmd, rest, getFlag } = parseCli(process.argv.slice(2));
  if (!cmd) {
    console.error('Uso: orquestrar-estado.mjs <init|add|update|next|relatorio|encerrar> [--file <caminho>]');
    process.exit(1);
  }
  if (cmd === 'init') {
    const ghFlag = getFlag('--github');
    const st = iniciar(file, {
      objetivo: getFlag('--objetivo') || '',
      cron_id: getFlag('--cron-id') || null,
      spec_arquivo: getFlag('--spec') || null,
      modo_validacao: getFlag('--modo-validacao') || null,
      github_habilitado: ghFlag == null ? null : ghFlag === 'true',
      card_id: getFlag('--card-id') ? Number(getFlag('--card-id')) : null,
      branch: getFlag('--branch') || null,
      claude_max: out.includes('--claude-max') || getFlag('--claude-max') === 'true',
    });
    console.log(JSON.stringify(st, null, 2));
    return;
  }
  if (cmd === 'add') {
    const raw = getFlag('--json');
    if (!raw) throw new Error('--json é obrigatório para add');
    console.log(JSON.stringify(adicionarTask(file, JSON.parse(raw)), null, 2));
    return;
  }
  if (cmd === 'update') {
    const id = rest[0] && !rest[0].startsWith('--') ? rest[0] : getFlag('--id');
    const raw = getFlag('--json');
    if (!id || !raw) throw new Error('uso: update <id> --json <patch>');
    console.log(JSON.stringify(atualizarTask(file, id, JSON.parse(raw)), null, 2));
    return;
  }
  if (cmd === 'next') {
    console.log(JSON.stringify(proximasParalelas(file), null, 2));
    return;
  }
  if (cmd === 'relatorio' || cmd === 'report') {
    const st = loadState(file);
    console.log(formatarRelatorio(st));
    return;
  }
  if (cmd === 'encerrar' || cmd === 'close') {
    console.log(JSON.stringify(encerrar(file), null, 2));
    return;
  }
  console.error(`Subcomando desconhecido: ${cmd}`);
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
