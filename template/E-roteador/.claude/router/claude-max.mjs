// Perfil opt-in Claude Max: adiciona o 4º tier superior "arquiteto" (id: supremo, model: fable).
// Protege a cota do Claude Max mantendo fallback_tier em "avancado" (profundo / Opus) e piso rigoroso.

export const CLAUDE_MAX_TIER = {
  id: 'supremo',
  nivel: 'fronteira',
  agent: 'arquiteto',
  model: 'fable',
  model_label: 'Fable',
  effort: 'high',
  aliases: ['fable'],
};

export const CLAUDE_MAX_CRITERIA = {
  definicao:
    'Última instância e fronteira crítica: arquitetura cross-sistema de alto risco, SPEC fundacional complexa, auditoria crítica multi-módulo com alto impacto ou resgate quando o profundo falhou.',
  exemplos: [
    'redesenhar arquitetura distribuída entre vários serviços',
    'auditoria crítica de segurança e concorrência cross-sistema',
    'escrever SPEC fundacional de migração sem downtime',
    'resgate de bug crítico não resolvido pelo profundo',
  ],
  exclusoes: [
    'tarefas comuns, ajustes pontuais e features de rotina',
    'bugs ou análises arquiteturais localizadas que o profundo resolve bem',
  ],
};

export const CLAUDE_MAX_EXTRA_QUESTION = {
  type: 'noul',
  instructions:
    'O `pedido` exige fronteira crítica extrema (arquitetura cross-sistema, SPEC fundacional multi-serviço, auditoria crítica de alto impacto ou resgate que excede o Opus)?',
};

export function aplicarPerfilClaudeMax(cfg) {
  const next = JSON.parse(JSON.stringify(cfg || {}));
  next.plan_tier = 'max';
  next.fallback_tier = next.fallback_tier === 'supremo' || !next.fallback_tier ? 'avancado' : next.fallback_tier;
  next.max_escalations = Math.max(next.max_escalations ?? 1, 2);

  next.tiers = Array.isArray(next.tiers) ? next.tiers : [];
  const idx = next.tiers.findIndex((t) => t.id === 'supremo' || t.agent === 'arquiteto');
  if (idx === -1) next.tiers.push({ ...CLAUDE_MAX_TIER });
  else {
    // Reaplicar o perfil não desfaz a escolha do usuário (modelo, rótulo, esforço).
    const { id, nivel, agent } = CLAUDE_MAX_TIER;
    next.tiers[idx] = { ...CLAUDE_MAX_TIER, ...next.tiers[idx], id, nivel, agent };
  }

  next.agent_criteria = next.agent_criteria && typeof next.agent_criteria === 'object' ? next.agent_criteria : {};
  next.agent_criteria.arquiteto = { ...CLAUDE_MAX_CRITERIA };

  if (next.levels && typeof next.levels === 'object') {
    next.levels.fronteira =
      'Arquitetura cross-sistema crítica, SPEC fundacional multi-serviço, auditoria crítica de alto risco ou resgate acima do Opus.';
  }

  next.policy =
    next.policy && next.policy.type === 'probabilidades'
      ? next.policy
      : { type: 'probabilidades', subir_se_prob_acima: { padrao: 0.5, profundo: 0.35 } };
  next.policy.subir_se_prob_acima = {
    padrao: 0.5,
    profundo: 0.35,
    ...(next.policy.subir_se_prob_acima || {}),
    arquiteto: 0.6,
  };

  next.extra_questions = next.extra_questions && typeof next.extra_questions === 'object' ? next.extra_questions : {};
  next.extra_questions.fronteira_critica = { ...CLAUDE_MAX_EXTRA_QUESTION };

  next.escalate_on = Array.isArray(next.escalate_on) ? next.escalate_on : [];
  if (!next.escalate_on.some((r) => r?.question === 'fronteira_critica')) {
    next.escalate_on.push({ question: 'fronteira_critica', noul_acima: 0.75, tier_minimo: 'supremo' });
  }

  return next;
}

export function removerPerfilClaudeMax(cfg) {
  const next = JSON.parse(JSON.stringify(cfg || {}));
  next.plan_tier = 'pro';
  next.tiers = (Array.isArray(next.tiers) ? next.tiers : []).filter(
    (t) => t.id !== 'supremo' && t.agent !== 'arquiteto',
  );
  if (next.agent_criteria && typeof next.agent_criteria === 'object') {
    delete next.agent_criteria.arquiteto;
  }
  if (next.levels && typeof next.levels === 'object') {
    delete next.levels.fronteira;
  }
  if (next.policy?.subir_se_prob_acima) {
    delete next.policy.subir_se_prob_acima.arquiteto;
  }
  if (next.extra_questions && typeof next.extra_questions === 'object') {
    delete next.extra_questions.fronteira_critica;
  }
  if (Array.isArray(next.escalate_on)) {
    next.escalate_on = next.escalate_on.filter((r) => r?.question !== 'fronteira_critica');
  }
  if (next.fallback_tier === 'supremo') next.fallback_tier = 'avancado';
  return next;
}
