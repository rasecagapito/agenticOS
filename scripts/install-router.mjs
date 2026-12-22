#!/usr/bin/env node
// Instala/atualiza o Roteador de Modelos (template/E-roteador) num projeto. Idempotente.
// Uso: node scripts/install-router.mjs <pasta-do-projeto> [--dry-run]
//  - Sobrescreve código do plugin (scripts do roteador, procedimento, agentes gerados, comando).
//  - Preserva config.json local (só acrescenta chaves novas) e decisions.jsonl.
//  - Faz merge de .claude/settings.json (model + hook) e .claude/settings.local.json (statusLine),
//    sem apagar hooks/permissões existentes. Upsert do bloco do roteador no CLAUDE.md.
//  - Se um gancho global do usuário já roda o route.mjs do projeto, não duplica (e remove o do projeto).
//  - Se o destino é a pasta do usuário, não toca em settings.json nem settings.local.json (ali são globais).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(REPO, 'template', 'E-roteador');
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const APLICAR_REC = args.includes('--aplicar-recomendados');
const CLAUDE_MAX = args.includes('--claude-max');
const SEM_CLAUDE_MAX = args.includes('--sem-claude-max');
const DEST = path.resolve(args.find((a) => !a.startsWith('--')) || process.cwd());
const { aplicarPerfilClaudeMax, removerPerfilClaudeMax } = await import(
  new URL('./claude-max.mjs', new URL('../template/E-roteador/.claude/router/', import.meta.url)).href
);
const { PRAZO_GANCHO_MS, readEnvKey } = await import(
  new URL('./lib.mjs', new URL('../template/E-roteador/.claude/router/', import.meta.url)).href
);
const VERSION = JSON.parse(fs.readFileSync(path.join(REPO, '.claude-plugin', 'plugin.json'), 'utf8')).version;
const START = '<!-- agentic-os:router:start';
const END = '<!-- agentic-os:router:end -->';
const log = [];
const note = (m) => log.push(m);

const readJson = (f, dflt) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return dflt;
  }
};
function write(rel, content) {
  const f = path.join(DEST, rel);
  const old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
  if (old === content) return;
  note(`${old == null ? 'criado' : 'atualizado'}: ${rel}`);
  if (DRY) return;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content, 'utf8');
}
const copy = (rel) => write(rel, fs.readFileSync(path.join(SRC, rel), 'utf8'));

if (!fs.existsSync(DEST) || !fs.statSync(DEST).isDirectory()) {
  console.error(`Pasta do projeto não existe: ${DEST}`);
  process.exit(1);
}

// Destino = pasta do usuário? Compara caminhos reais (links, nomes curtos, barras) e, no Windows, sem caixa.
const caminhoReal = (p) => {
  let r = path.resolve(p);
  try {
    r = fs.realpathSync.native(r);
  } catch {}
  return process.platform === 'win32' ? r.toLowerCase() : r;
};
const DEST_E_HOME = caminhoReal(DEST) === caminhoReal(os.homedir());

// 0. Aviso antes de tudo: sem a chave do Jev, a decisão vai para o fallback (padrão: Opus).
{
  const pre = readJson(path.join(DEST, '.claude', 'router', 'config.json'), null) ||
    readJson(path.join(SRC, '.claude', 'router', 'config.json'), {});
  const env = pre.classifier?.api_key_env || 'TYPESAFE_API_KEY';
  if (!readEnvKey(env)) {
    const id = pre.fallback_sem_chave || pre.fallback_tier;
    const t = pre.tiers?.find((x) => x.id === id || x.agent === id);
    const destino = t ? `${t.agent} (${t.model_label})` : id || 'profundo (Opus)';
    console.log('==================================================================');
    console.log(` ATENÇÃO: ${env} não está definida.`);
    console.log(` Sem a chave do Jev, TODOS os pedidos vão para ${destino}${t?.model === 'opus' ? ', o modelo mais caro' : ''},`);
    console.log(' até você configurar a sua chave (https://console.typesafe.ai/keys).');
    console.log(' Para usar Sonnet enquanto isso: "fallback_sem_chave": "intermediario" no config.json.');
    console.log('==================================================================\n');
  }
}

// 1. Código do plugin (sempre sobrescreve)
for (const f of fs.readdirSync(path.join(SRC, '.claude', 'router'))) {
  if (f === 'config.json' || f === 'decisions.jsonl') continue;
  copy(path.join('.claude', 'router', f));
}
copy(path.join('automation', 'procedures', 'route.md'));
copy(path.join('automation', 'procedures', 'orquestrar.md'));
copy(path.join('.claude', 'commands', 'router-update.md'));
copy(path.join('.claude', 'commands', 'router-stats.md'));
copy(path.join('.claude', 'commands', 'orquestrar.md'));
copy(path.join('.claude', 'commands', 'spec.md'));
write(path.join('.claude', 'router', 'VERSION'), VERSION + '\n');

// 2. config.json: preserva o local, só acrescenta chaves novas do template
const tplCfg = readJson(path.join(SRC, '.claude', 'router', 'config.json'), {});
const cfgRel = path.join('.claude', 'router', 'config.json');
const localCfg = readJson(path.join(DEST, cfgRel), null);
// Chaves da v1.7 que mudam o comportamento: só entram em instalações novas. Num config existente
// ficam de fora (ausentes = comportamento da v1.6.0); o usuário ativa quando quiser (docs/ROUTER.md).
const OPT_IN = [
  'instructions_choice',
  'policy',
  'rules',
  'continuacao',
  'extra_questions',
  'escalate_on',
  'risk_question',
  'state_project_summary_max_chars',
  'domain_summary',
  'state_command',
];
const tplBase = localCfg ? Object.fromEntries(Object.entries(tplCfg).filter(([k]) => !OPT_IN.includes(k))) : tplCfg;
let merged = localCfg ? { ...tplBase, ...localCfg } : { ...tplCfg };
if (localCfg && APLICAR_REC) {
  const REC_KEYS = [
    'instructions_choice',
    'policy',
    'risk_question',
    'agent_criteria',
    'extra_questions',
    'escalate_on',
    'continuacao',
    'rules',
    'preview_chars',
    'project_summary_sources',
    'state_project_summary_max_chars',
    'state_command',
  ];
  for (const k of REC_KEYS) {
    if (k in tplCfg) merged[k] = tplCfg[k];
  }
  merged.classifier = {
    ...(merged.classifier || {}),
    retries: tplCfg.classifier?.retries ?? 1,
    retry_delay_ms: tplCfg.classifier?.retry_delay_ms ?? 250,
  };
  if (tplCfg.tiers) {
    const porAgente = new Map(tplCfg.tiers.map((t) => [t.agent, t]));
    merged.tiers = (merged.tiers || tplCfg.tiers).map((t) => {
      const ref = porAgente.get(t.agent);
      return ref ? { ...t, effort: t.effort ?? ref.effort } : t; // rótulo: ver ROTULOS_PUBLICADOS
    });
  }
  note('config.json: recomendados v2.2+ aplicados (critérios, noul paralelos, rules, state_command, retries, effort)');
}
if (SEM_CLAUDE_MAX) {
  merged = removerPerfilClaudeMax(merged);
  note('config.json: perfil Claude Max desativado (3 tiers padrão)');
} else if (CLAUDE_MAX || (APLICAR_REC && merged.plan_tier === 'max')) {
  merged = aplicarPerfilClaudeMax(merged);
  if (CLAUDE_MAX) note('config.json: perfil Claude Max ativado (4º tier arquiteto / Fable)');
}
// Rótulo = só a família do modelo, que não envelhece. Troca apenas rótulo que o template já publicou (ou
// ausente), sempre pela família do modelo em uso. Rótulo personalizado e modelo com ID completo ficam.
const FAMILIA = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus', fable: 'Fable' };
const ROTULOS_PUBLICADOS = ['Haiku', 'Haiku 5.5', 'Sonnet', 'Sonnet 5', 'Opus', 'Opus 5.5', 'Fable', 'Fable 5.2'];
const rotulosNovos = [];
merged.tiers = merged.tiers.map((t) => {
  const familia = FAMILIA[t.model];
  if (!familia || t.model_label === familia) return t;
  if (t.model_label && !ROTULOS_PUBLICADOS.includes(t.model_label)) return t;
  rotulosNovos.push(`${t.agent}: ${t.model_label ?? '(sem rótulo)'} → ${familia}`);
  return { ...t, model_label: familia };
});
if (rotulosNovos.length) note(`config.json: rótulos de modelo ${rotulosNovos.join(', ')}`);
if (!localCfg && (!merged.domain_summary || !String(merged.domain_summary).trim())) {
  for (const rel of ['context/produto.md', 'context/stack.md']) {
    const p = path.join(DEST, rel);
    if (!fs.existsSync(p)) continue;
    const raw = fs
      .readFileSync(p, 'utf8')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/^#+\s*/gm, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (raw) {
      merged.domain_summary = raw.slice(0, 400);
      note(`config.json: domain_summary extraído de ${rel}`);
      break;
    }
  }
}
const added = localCfg ? Object.keys(tplBase).filter((k) => !(k in localCfg)) : [];
if (added.length) note(`config.json: chaves novas ${added.join(', ')}`);
const optional = localCfg && !APLICAR_REC ? OPT_IN.filter((k) => k in tplCfg && !(k in localCfg)) : [];
if (optional.length) note(`config.json: opcionais da v1.7 não ativadas (ver docs/ROUTER.md): ${optional.join(', ')}`);
write(cfgRel, JSON.stringify(merged, null, 2) + '\n');

// 3. Agentes gerados do config do projeto (fonte única agent-body.md)
if (!DRY) {
  const r = spawnSync(process.execPath, [path.join(DEST, '.claude', 'router', 'emit-agents.mjs')], {
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    process.exit(1);
  }
  note(`agentes: ${merged.tiers.map((t) => `${t.agent}(${t.model}${t.effort ? `:${t.effort}` : ''})`).join(', ')}`);
  const arqMd = path.join(DEST, '.claude', 'agents', 'arquiteto.md');
  if (!merged.tiers.some((t) => t.agent === 'arquiteto') && fs.existsSync(arqMd)) {
    fs.rmSync(arqMd, { force: true });
  }
} else note(`agentes (dry-run): ${merged.tiers.map((t) => t.agent).join(', ')}`);

const ehRota = (h) => JSON.stringify(h).replace(/\\\\/g, '/').includes('router/route.mjs');
// Gancho global de usuário que já roda o route.mjs de qualquer projeto.
// Com ele, o gancho do projeto faria cada mensagem rodar o roteador 2x (log e chamadas ao Jev em dobro).
const globalHook = ['settings.json', 'settings.local.json']
  .flatMap((f) => readJson(path.join(os.homedir(), '.claude', f), {}).hooks?.UserPromptSubmit ?? [])
  .flatMap((g) => g.hooks ?? [])
  .find((h) => {
    const t = JSON.stringify(h).replace(/\\\\/g, '/');
    return t.includes('CLAUDE_PROJECT_DIR') && t.includes('router/route.mjs');
  });

// Limite do gancho no settings menor que o prazo interno: o Claude Code cancela antes de o roteador responder.
const ganchoEmUso =
  globalHook ??
  (readJson(path.join(DEST, '.claude', 'settings.json'), {}).hooks?.UserPromptSubmit ?? []).flatMap((g) => g.hooks ?? []).find(ehRota);
const prazoGancho = Number(merged.prazo_gancho_ms) || PRAZO_GANCHO_MS;
if (ganchoEmUso?.timeout && ganchoEmUso.timeout * 1000 < prazoGancho + 2000) {
  note(
    `settings: o gancho do roteador tem limite de ${ganchoEmUso.timeout} s, curto para o prazo interno de ${prazoGancho} ms. ` +
      'Aumente o limite no settings ou reduza prazo_gancho_ms no config.json.',
  );
}

if (DEST_E_HOME) {
  // Na home, o "gancho do projeto" É o gancho global e o model vale para todas as sessões: não mexer (seções 4 e 5).
  note('settings: o destino é a pasta do usuário; model, ganchos e statusLine globais mantidos como estão');
  if (!globalHook) {
    note('settings: nenhum gancho global do roteador (com CLAUDE_PROJECT_DIR) encontrado; nada foi acrescentado');
  }
} else {
  // 4. settings.json (compartilhado): sessão principal em haiku + hook UserPromptSubmit
  const setRel = path.join('.claude', 'settings.json');
  const settings = readJson(path.join(DEST, setRel), {});
  const recepcao = merged.tiers[0].model;
  if (settings.model !== recepcao) {
    note(`settings.json: model ${settings.model ?? '(padrão)'} → ${recepcao} (sessão principal = recepção)`);
    settings.model = recepcao;
  }
  const ups = settings.hooks?.UserPromptSubmit ?? [];
  if (globalHook) {
    if (ups.some((g) => (g.hooks ?? []).some(ehRota))) {
      settings.hooks.UserPromptSubmit = ups
        .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !ehRota(h)) }))
        .filter((g) => g.hooks.length);
      if (!settings.hooks.UserPromptSubmit.length) delete settings.hooks.UserPromptSubmit;
      if (!Object.keys(settings.hooks).length) delete settings.hooks;
      note('settings.json: gancho do projeto removido (duplicava o gancho global do usuário)');
    } else note('settings.json: gancho não adicionado (o gancho global do usuário já roda o roteador)');
  } else if (!ups.some((g) => (g.hooks ?? []).some(ehRota))) {
    settings.hooks ??= {};
    settings.hooks.UserPromptSubmit = [
      ...ups,
      {
        hooks: [
          {
            type: 'command',
            command: 'node',
            args: ['${CLAUDE_PROJECT_DIR}/.claude/router/route.mjs'],
            timeout: 10,
          },
        ],
      },
    ];
  }
  write(setRel, JSON.stringify(settings, null, 2) + '\n');

  // 5. settings.local.json (máquina): statusLine com caminho absoluto (barras normais p/ Git Bash)
  const locRel = path.join('.claude', 'settings.local.json');
  const local = readJson(path.join(DEST, locRel), {});
  const shared = settings.statusLine?.command;
  const slCmd = `node "${path.join(DEST, '.claude', 'router', 'statusline.mjs').replace(/\\/g, '/')}"`;
  if (shared && !shared.includes('router/statusline.mjs')) {
    note(`statusLine: projeto já tem uma própria em settings.json — mantida. Para o indicador, use: ${slCmd}`);
  } else if (local.statusLine?.command && !local.statusLine.command.includes('router/statusline.mjs')) {
    note(`statusLine: settings.local.json já tem uma própria — mantida. Para o indicador, use: ${slCmd}`);
  } else {
    local.statusLine = { type: 'command', command: slCmd };
    write(locRel, JSON.stringify(local, null, 2) + '\n');
  }
}

// 6. CLAUDE.md: upsert do bloco do roteador entre marcadores.
// Em projetos multi-provedor (AGENTS.md + ponteiro @AGENTS.md), preserva CLAUDE.md como ponteiro fino (M2/D2).
const rawBlock = fs.readFileSync(path.join(SRC, 'CLAUDE.router.md'), 'utf8').trim();
const cmdPath = path.join(DEST, 'CLAUDE.md');
let brain = fs.existsSync(cmdPath) ? fs.readFileSync(cmdPath, 'utf8') : '';
const multiProvedor = fs.existsSync(path.join(DEST, 'AGENTS.md')) && /^@AGENTS\.md/m.test(brain);
let block = rawBlock;
if (multiProvedor) {
  write(path.join('.claude', 'router', 'CLAUDE.router.md'), rawBlock + '\n');
  block = `${START} (multi-provedor — não editar entre os marcadores) -->\n@.claude/router/CLAUDE.router.md\n${END}`;
}
const s = brain.indexOf(START);
const e = brain.indexOf(END);
brain =
  s !== -1 && e !== -1
    ? brain.slice(0, s) + block + brain.slice(e + END.length)
    : (brain.trimEnd() ? brain.trimEnd() + '\n\n' : '') + block + '\n';
write('CLAUDE.md', brain);

// 7. .gitignore: log e estado de orquestração são locais
const giRel = '.gitignore';
let gi = fs.existsSync(path.join(DEST, giRel)) ? fs.readFileSync(path.join(DEST, giRel), 'utf8') : '';
if (!gi.includes('.claude/router/decisions.jsonl')) {
  gi = (gi.trimEnd() ? gi.trimEnd() + '\n\n' : '') + '# Roteador de modelos (log local)\n.claude/router/decisions.jsonl\n';
}
if (!gi.includes('.agentic-os/orquestracao.json')) {
  gi = (gi.trimEnd() ? gi.trimEnd() + '\n\n' : '') + '# Estado local do /orquestrar\n.agentic-os/orquestracao.json\n';
}
write(giRel, gi);

console.log(`Roteador de modelos v${VERSION} ${DRY ? '(dry-run) ' : ''}→ ${DEST}`);
console.log(log.length ? log.map((l) => '  - ' + l).join('\n') : '  - nada a mudar (já atualizado)');
// Chave do Jev: cada pessoa usa a sua (variável de ambiente; nunca em arquivo do projeto).
const KEY_URL = 'https://console.typesafe.ai/keys';
const keyEnv = merged.classifier?.api_key_env || 'TYPESAFE_API_KEY';
const semChaveId = merged.fallback_sem_chave || merged.fallback_tier;
const semChaveTier = merged.tiers?.find((t) => t.id === semChaveId || t.agent === semChaveId);
const semChave = semChaveTier ? `${semChaveTier.agent} (${semChaveTier.model_label})` : semChaveId;
const comoDefinir = () => {
  console.log(`  1. Obtenha sua chave em ${KEY_URL}`);
  console.log(`  2. Windows: setx ${keyEnv} "<sua-chave>"   |   macOS/Linux: export ${keyEnv}=<sua-chave>`);
  console.log('  3. Reabra o terminal e o editor (variáveis novas só valem em processos novos).');
};
const keyVal = readEnvKey(keyEnv);
if (!keyVal) {
  console.log(`\nAtenção: ${keyEnv} não definida. Sem ela todo pedido vai para ${semChave} e o Claude avisa uma vez por sessão.`);
  comoDefinir();
} else if (!DRY && !args.includes('--no-key-check')) {
  // Chamada mínima ao classificador para validar a chave (custo desprezível; desligue com --no-key-check).
  const r = await checkKey(merged.classifier, keyVal);
  if (r === 'ok') console.log(`\nChave do Jev (${keyEnv}): OK.`);
  else if (r === 'recusada') {
    console.log(`\nAtenção: a chave em ${keyEnv} foi RECUSADA pelo Jev. Pedidos irão para ${semChave} até corrigir.`);
    comoDefinir();
  } else console.log(`\nNão foi possível testar a chave agora (${r}). O roteador tenta de novo a cada pedido.`);
}
console.log('Reinicie o Claude Code no projeto para carregar hook, agentes e statusline.');

async function checkKey(c, key) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), c?.timeout_ms || 5000);
  try {
    const res = await fetch(c.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: c.model,
        state: 'teste de chave do instalador',
        questions: { ok: { type: 'noul', instructions: 'Este texto é um teste?' } },
      }),
      signal: ctrl.signal,
    });
    if (res.status === 401 || res.status === 403) return 'recusada';
    return res.ok ? 'ok' : `HTTP ${res.status}`;
  } catch (e) {
    return e.name === 'AbortError' ? 'timeout' : 'sem conexão';
  } finally {
    clearTimeout(timer);
  }
}
