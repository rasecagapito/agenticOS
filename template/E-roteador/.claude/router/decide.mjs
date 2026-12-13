// Lógica pura de roteamento — sem I/O, testável (scripts/tests/router.test.mjs).
// O classificador (Jev) só opina; quem decide o nível é este código.
//
// Ordem de decisão (route.mjs): bypass → override → rules → continuação → Jev + policy
// → escalate_on (só eleva o piso) → teto. Sem as chaves da v1.7, o resultado é o da v1.6.0.

const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Índice do tier inicial a partir da classe devolvida pelo classificador.
export function baseIndex(tiers, nivel) {
  const i = tiers.findIndex((t) => t.nivel === nivel);
  return i === -1 ? tiers.length - 1 : i; // classe desconhecida → mais forte
}

// Índice de um tier por id, agente ou aliases (-1 se não existir).
export function tierIndex(tiers, ref) {
  if (ref == null) return -1;
  const r = strip(String(ref));
  return tiers.findIndex(
    (t) =>
      strip(t.id) === r ||
      strip(t.agent) === r ||
      (Array.isArray(t.aliases) && t.aliases.some((a) => strip(String(a)) === r)),
  );
}

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Override explícito do usuário: "nivel:avancado <pedido>" ou diretiva natural ("usar o profundo", "use o arquiteto...").
// Retorna { tierIndex, prompt } ou null.
export function parseOverride(prompt, tiers, prefix = 'nivel:') {
  const nfc = String(prompt || '').trimStart().normalize('NFC');
  const stripped = strip(nfc);
  const m = stripped.match(new RegExp('^' + escRe(strip(prefix)) + '([a-z]+)\\b'));
  if (m) {
    const i = tierIndex(tiers, m[1]);
    if (i !== -1) {
      const rest = nfc.slice(m[0].length).trimStart();
      return { tierIndex: i, prompt: rest };
    }
    return null;
  }

  // Diretiva natural inequívoca no início ou fim da frase, ou menção explícita a "agente|subagente|modelo <tier>".
  const verbos = '(?:usar|use|rode(?:\\s+(?:no|com))?|rodar\\s+(?:no|com)|com)';
  const papel = '(?:(?:agente|subagente|modelo|nivel)\\s+)?';
  const inicio = stripped.match(new RegExp(`^${verbos}\\s+(?:o\\s+)?${papel}([a-z]+)\\b[\\s,:;-]*(?:para\\s+)?`));
  if (inicio) {
    const i = tierIndex(tiers, inicio[1]);
    if (i !== -1) {
      const rest = nfc.slice(inicio[0].length).trimStart() || nfc;
      return { tierIndex: i, prompt: rest };
    }
  }
  const fim = stripped.match(new RegExp(`[\\s,;.-]*${verbos}\\s+(?:o\\s+)?${papel}([a-z]+)[\\s.!?]*$`));
  if (fim) {
    const i = tierIndex(tiers, fim[1]);
    if (i !== -1) {
      const rest = nfc.slice(0, fim.index).trimEnd() || nfc;
      return { tierIndex: i, prompt: rest };
    }
  }
  const meioPapel = stripped.match(
    /(?:^|[\s,;.-])(?:(?:usar|use|rode(?:\s+(?:no|com))?|rodar\s+(?:no|com)|com|no|pelo|pro|para)\s+)?(?:o\s+)?(?:agente|subagente|modelo)\s+([a-z]+)\b/,
  );
  if (meioPapel) {
    const i = tierIndex(tiers, meioPapel[1]);
    if (i !== -1) {
      return { tierIndex: i, prompt: nfc };
    }
  }
  const meioDireto = stripped.match(
    /(?:^|[\s,;.-])(?:(?:(?:usar|use|rode|rodar\s+com|com)\s+o|(?:rode\s+|rodar\s+)?no|pelo|pro)\s+(arquiteto|fable|supremo|profundo)|(?:usar|use|rode|com)\s+(fable|arquiteto))\b/,
  );
  if (meioDireto) {
    const i = tierIndex(tiers, meioDireto[1] || meioDireto[2]);
    if (i !== -1) {
      return { tierIndex: i, prompt: nfc };
    }
  }
  return null;
}

// Reconhece comando /orquestrar, /agentic-os:orquestrar ou /loop <profundo|arquiteto|fable>.
export function isOrquestrarCommand(prompt) {
  return /^\s*\/(?:(?:agentic-os:)?orquestrar|loop\s+(?:profundo|arquiteto|fable))\b/i.test(String(prompt || ''));
}

// Determina o tier coordenador de /orquestrar: padrão é "profundo" (Opus) para proteger cota do Fable;
// só sobe para "arquiteto" se o usuário pedir explicitamente no comando e o tier existir.
export function orquestrarTarget(prompt, tiers) {
  if (/^\s*\/(?:(?:agentic-os:)?orquestrar|loop)\s+(?:arquiteto|fable)\b/i.test(String(prompt || ''))) {
    const arqIdx = tierIndex(tiers, 'arquiteto');
    if (arqIdx !== -1) return arqIdx;
  }
  const profIdx = tierIndex(tiers, 'profundo');
  return profIdx !== -1 ? profIdx : Math.max(0, tiers.length - 1);
}

// Mensagens que o próprio Claude Code injeta como prompt (ex.: aviso de subagente em segundo
// plano concluído) — nunca são pedidos do usuário, logo nunca são roteadas.
const SYSTEM_PREFIXES = ['<task-notification>', '<command-name>', '<command-message>', '<local-command-'];

export function isBypass(prompt, prefixes = ['!', '/']) {
  const p = prompt.trimStart();
  return [...SYSTEM_PREFIXES, ...prefixes].some((x) => p.startsWith(x));
}

// Envelopes do harness (retorno de subagente, notificações, lembretes do sistema): não são pedidos do
// humano. Default ligado (seguro: só casa texto que começa com esses envelopes). `bypass_patterns: []` desliga.
export const DEFAULT_BYPASS_PATTERNS = [
  '^\\s*<agent-message\\b',
  '^\\s*<task-notification\\b',
  '^\\s*<system-reminder\\b',
  '^\\s*<browser_instruction\\b',
  '^\\s*<user-prompt-submit-hook\\b',
  '^\\s*\\[SYSTEM NOTIFICATION',
];

// O harness pode pôr blocos de sistema ANTES do texto do humano na mesma mensagem (ex.: instruções do
// Chrome, lembretes). Remove os blocos fechados do início; o que sobrar é o pedido. Bloco sem fechamento
// fica como está (continua caindo em isEnvelope). Resultado vazio = a mensagem era só sistema.
const LEADING_BLOCK = /^\s*<(browser_instruction|system-reminder|user-prompt-submit-hook)\b[^>]*>[\s\S]*?<\/\1>/i;

export function extractPedido(prompt) {
  let p = prompt;
  for (let m = LEADING_BLOCK.exec(p); m; m = LEADING_BLOCK.exec(p)) p = p.slice(m[0].length);
  return p.trimStart();
}

// true se o prompt casar algum bypass_patterns (regex, flag i). Avaliado antes de tudo.
export function isEnvelope(cfg, prompt) {
  const list = Array.isArray(cfg.bypass_patterns) ? cfg.bypass_patterns : DEFAULT_BYPASS_PATTERNS;
  return list.some((src) => safeRegex(src)?.test(prompt));
}

const safeRegex = (src) => {
  if (typeof src !== 'string' || !src) return null;
  try {
    return new RegExp(src, 'i');
  } catch {
    return null; // regex inválida → ignorada (nunca derruba o hook)
  }
};

// rules: [{ nome, match, tier }] avaliadas no pedido antes do Jev. Primeira que casar decide.
// Retorna { tierIndex, nome } ou null. Regra com regex inválida ou tier inexistente é pulada.
export function matchRule(cfg, pedido) {
  for (const r of Array.isArray(cfg.rules) ? cfg.rules : []) {
    const re = safeRegex(r?.match);
    const i = tierIndex(cfg.tiers, r?.tier);
    if (!re || i === -1) continue;
    if (re.test(pedido)) return { tierIndex: i, nome: String(r.nome || r.match) };
  }
  return null;
}

// continuacao: { match, max_chars } — confirmação curta herda o tier da decisão anterior da sessão.
// anterior = { subagente, pedido? } (lib.previousDecision). Retorna { tierIndex } ou null.
export function matchContinuacao(cfg, pedido, anterior) {
  const c = cfg.continuacao;
  if (!c || !anterior?.subagente) return null;
  const re = safeRegex(c.match);
  const max = c.max_chars ?? 40;
  const p = pedido.trim();
  if (!re || p.length > max || !re.test(p)) return null;
  const i = tierIndex(cfg.tiers, anterior.subagente);
  return i === -1 ? null : { tierIndex: i };
}

// Política do modo jev. Retorna { i, trail[] } a partir da classificação.
//  - { type: "confianca" } (padrão/legado): vale a escolha; confiança < limiar sobe 1.
//  - { type: "probabilidades", subir_se_prob_acima: { <agent>: limiar } }: argmax das
//    probabilidades; para cada tier acima (do topo para baixo), se P(tier) + P(tiers acima) ≥
//    limiar do tier → sobe até ele. Confiança não sobe nada (só vai para o log).
//    Sem probabilidades na resposta → vale a escolha do Jev, sem subida.
function jevPolicy(cfg, cls, fmt) {
  const { tiers, thresholds } = cfg;
  const top = tiers.length - 1;
  const policy = cfg.policy || { type: 'confianca' };
  const trail = [];
  const { escolha, confianca, probabilidades } = cls;

  if (policy.type === 'probabilidades') {
    const p = probabilidades && typeof probabilidades === 'object' ? probabilidades : null;
    const prob = (t) => (p && typeof p[t.agent] === 'number' ? p[t.agent] : 0);
    let i;
    if (p && Object.keys(p).length) {
      i = 0;
      tiers.forEach((t, k) => {
        if (prob(t) > prob(tiers[i])) i = k;
      });
      trail.push(`argmax=${tiers[i].agent} ${fmt(prob(tiers[i]))}`);
    } else {
      i = tiers.findIndex((t) => t.agent === escolha);
      if (i === -1) i = top;
      trail.push(`jev=${escolha} (sem probabilidades)`);
      return { i, trail };
    }
    const lim = policy.subir_se_prob_acima || {};
    for (let k = top; k > i; k--) {
      const l = lim[tiers[k].agent] ?? lim[tiers[k].id];
      if (typeof l !== 'number') continue;
      let soma = 0;
      for (let j = k; j <= top; j++) soma += prob(tiers[j]);
      if (soma >= l) {
        trail.push(`P(>=${tiers[k].agent}) ${fmt(soma)}>=${fmt(l)} ↑`);
        i = k;
        break;
      }
    }
    return { i, trail };
  }

  let i = tiers.findIndex((t) => t.agent === escolha);
  if (i === -1) i = top; // escolha desconhecida → mais forte
  trail.push(`jev=${escolha}`);
  if (confianca != null && confianca < thresholds.confidence_below) {
    i += 1;
    trail.push(`conf ${fmt(confianca)}<${fmt(thresholds.confidence_below)} +1`);
  }
  return { i, trail };
}

// escalate_on: [{ question, noul_acima, tier_minimo }] — Noul extra acima do limiar eleva o piso.
function applyEscalateOn(cfg, i, extras, fmt, trail) {
  for (const r of Array.isArray(cfg.escalate_on) ? cfg.escalate_on : []) {
    const v = extras?.[r?.question]?.noul;
    const min = tierIndex(cfg.tiers, r?.tier_minimo);
    if (typeof v !== 'number' || min === -1 || typeof r.noul_acima !== 'number') continue;
    if (v > r.noul_acima && i < min) {
      trail.push(`${r.question} ${fmt(v)}>${fmt(r.noul_acima)} → min ${cfg.tiers[min].agent}`);
      i = min;
    }
  }
  return i;
}

// Decide o tier. classification | null (falha):
//  - modo "jev":    { escolha, confianca, probabilidades?, risco, extras? } → policy (confianca|probabilidades).
//  - modo "regras": { nivel, confianca, risco, extras? } → classe define o tier; risco e confiança sobem.
// opts: { override: tierIndex, orquestrar: boolean, orquestrarTierIndex: number|null, regra: {tierIndex, nome}, continuacao: {tierIndex}, erro }
export function decide(
  cfg,
  classification,
  { override = null, orquestrar = false, orquestrarTierIndex = null, regra = null, continuacao = null, erro = null } = {},
) {
  const { tiers, thresholds } = cfg;
  const top = tiers.length - 1;
  const fmt = (n) => (n == null ? '?' : n.toFixed(2).replace(/^0/, ''));

  if (override != null) {
    return pack(tiers[override], 'override', `override do usuario → ${tiers[override].agent}`);
  }
  if (orquestrar) {
    const profIdx = tierIndex(tiers, 'profundo');
    const idx =
      orquestrarTierIndex != null && orquestrarTierIndex >= 0 && orquestrarTierIndex < tiers.length
        ? orquestrarTierIndex
        : profIdx !== -1
          ? profIdx
          : top;
    return pack(tiers[idx], 'orquestrar', `comando /orquestrar → ${tiers[idx].agent}`);
  }
  if (regra) {
    const t = tiers[regra.tierIndex];
    return pack(t, `regra:${regra.nome}`, `regra ${regra.nome} → ${t.agent}`);
  }
  if (continuacao) {
    const t = tiers[continuacao.tierIndex];
    return pack(t, 'continuacao', `continuação da tarefa anterior → ${t.agent}`);
  }
  if (!classification || erro) {
    const fb = tiers.findIndex((t) => t.id === cfg.fallback_tier);
    const i = fb === -1 ? top : fb;
    return pack(tiers[i], 'fallback', `classificador falhou (${erro || 'sem resposta'}) → ${tiers[i].agent}`);
  }

  const { nivel, escolha, confianca, risco, extras } = classification;
  let i;
  let trail = [];
  if (escolha != null) {
    ({ i, trail } = jevPolicy(cfg, classification, fmt));
  } else {
    i = baseIndex(tiers, nivel);
    trail.push(`base=${nivel}`);
    if (risco != null && risco > thresholds.risk_above) {
      i += 1;
      trail.push(`risco ${fmt(risco)}>${fmt(thresholds.risk_above)} +1`);
    }
    if (confianca != null && confianca < thresholds.confidence_below) {
      i += 1;
      trail.push(`conf ${fmt(confianca)}<${fmt(thresholds.confidence_below)} +1`);
    }
  }
  i = applyEscalateOn(cfg, i, extras, fmt, trail);
  if (i > top) {
    i = top;
    trail.push('teto');
  }
  return pack(tiers[i], 'jev', `${trail.join('; ')} → ${tiers[i].agent}`);
}

function pack(tier, origem, justificativa) {
  return { tier: tier.id, subagente: tier.agent, modelo: tier.model_label, origem, justificativa };
}

// Próximo tier para escalonamento (null se já no topo).
export function nextTier(tiers, agent) {
  const i = tiers.findIndex((t) => t.agent === agent);
  return i === -1 || i === tiers.length - 1 ? null : tiers[i + 1];
}
