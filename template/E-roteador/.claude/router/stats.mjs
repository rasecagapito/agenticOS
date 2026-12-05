#!/usr/bin/env node
// Diagnóstico de qualidade do roteador Jev a partir de .claude/router/decisions.jsonl.
// Uso: node .claude/router/stats.mjs [caminho-do-jsonl] [--json]
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { LOG_FILE } from './lib.mjs';

function pct(num, den) {
  if (!den) return 0;
  return Number(((num / den) * 100).toFixed(1));
}

function quantil(sorted, q) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * q));
  return sorted[idx];
}

export function analyzeLog(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const decisoes = list.filter((e) => (e?.tipo || 'decisao') === 'decisao');
  const escalonamentosList = list.filter((e) => e?.tipo === 'escalonamento');
  const humanas = decisoes.filter((e) => e.origem !== 'envelope');

  const por_origem = {};
  const por_subagente_total = {};
  const por_subagente_humano = {};
  const erros = {};
  const politicas = {};
  const jevMs = [];
  const borderline = [];
  let stateFalhas = 0;

  for (const e of decisoes) {
    const origem = e.origem || 'desconhecida';
    por_origem[origem] = (por_origem[origem] || 0) + 1;
    const sub = e.subagente || 'nulo';
    por_subagente_total[sub] = (por_subagente_total[sub] || 0) + 1;

    if (e.origem !== 'envelope') {
      por_subagente_humano[sub] = (por_subagente_humano[sub] || 0) + 1;
    }
    if (e.politica) politicas[e.politica] = (politicas[e.politica] || 0) + 1;
    if (e.erro) erros[e.erro] = (erros[e.erro] || 0) + 1;
    if (e.state_command_falhou) stateFalhas += 1;
    if (typeof e.jev_ms === 'number' && e.jev_ms > 0) jevMs.push(e.jev_ms);

    if (e.origem === 'jev' && e.probabilidades && typeof e.probabilidades === 'object') {
      const vals = Object.values(e.probabilidades).filter((n) => typeof n === 'number');
      const topProb = vals.length ? Math.max(...vals) : null;
      if (topProb != null && topProb < 0.7) {
        borderline.push({
          preview: e.preview || '',
          subagente: e.subagente,
          top_prob: topProb,
          probs: e.probabilidades,
          confianca: e.confianca ?? null,
          justificativa: e.justificativa || '',
        });
      }
    }
  }

  jevMs.sort((a, b) => a - b);
  const overrides = por_origem.override || 0;
  const continuacoes = por_origem.continuacao || 0;
  const jevCount = por_origem.jev || 0;
  const escalonamentos = escalonamentosList.length;

  const taxa_override_pct = pct(overrides, humanas.length);
  const taxa_escalonamento_pct = pct(escalonamentos, humanas.length);
  const taxa_continuacao_pct = pct(continuacoes, humanas.length);
  const taxa_borderline_pct = pct(borderline.length, jevCount);

  const diag = [];
  if (humanas.length === 0) {
    diag.push('Sem decisões humanas registradas ainda.');
  } else {
    if (taxa_override_pct >= 20) {
      diag.push(
        `Taxa de override alta (${taxa_override_pct}% — ${overrides}/${humanas.length}): revisar agent_criteria, extra_questions e rules.`,
      );
    }
    if (taxa_escalonamento_pct >= 15) {
      diag.push(
        `Taxa de escalonamento alta (${taxa_escalonamento_pct}%): considerar subir limiares ou ativar perguntas noul paralelas.`,
      );
    }
    if (jevCount >= 5 && taxa_borderline_pct >= 40) {
      diag.push(
        `Muitas decisões na zona cinzenta (${borderline.length}/${jevCount} = ${taxa_borderline_pct}% com top prob < 0.70): enriquecer domain_summary e state_command.`,
      );
    }
    if (Object.keys(erros).length > 0) {
      const totalErros = Object.values(erros).reduce((a, b) => a + b, 0);
      diag.push(`Falhas do Jev registradas (${totalErros}): verificar chave/rede ou retries.`);
    }
    if (stateFalhas > 0) {
      diag.push(`state_command falhou ${stateFalhas}x: verificar timeout ou JSON de saída.`);
    }
    if (jevMs.length && quantil(jevMs, 0.95) > 1500) {
      diag.push(`Latência p95 elevada (${quantil(jevMs, 0.95)}ms): avaliar reduzir state_project_summary_max_chars.`);
    }
    if (!diag.length) {
      diag.push('Roteador saudável: sem anomalias de calibração detectadas.');
    }
  }

  return {
    total_linhas: list.length,
    total_decisoes: decisoes.length,
    total_humanas: humanas.length,
    por_origem,
    por_subagente_total,
    por_subagente_humano,
    politicas,
    overrides,
    escalonamentos,
    continuacoes,
    taxa_override_pct,
    taxa_escalonamento_pct,
    taxa_continuacao_pct,
    taxa_borderline_pct,
    erros,
    state_command_falhas: stateFalhas,
    latencia_jev: {
      count: jevMs.length,
      p50: quantil(jevMs, 0.5),
      p95: quantil(jevMs, 0.95),
      max: jevMs.length ? jevMs[jevMs.length - 1] : 0,
    },
    borderline: borderline.slice(0, 10),
    borderline_total: borderline.length,
    diagnosticos: diag,
  };
}

export function formatStats(r) {
  const fmtMap = (obj) =>
    Object.entries(obj)
      .map(([k, v]) => `${k}=${v}`)
      .join(', ') || '(nenhum)';

  const lines = [
    `Diagnóstico do Roteador Jev`,
    `Registros: ${r.total_linhas} linhas (${r.total_decisoes} decisões | ${r.total_humanas} humanas | ${r.por_origem.envelope || 0} envelopes)`,
    `Origens: ${fmtMap(r.por_origem)}`,
    `Subagentes (humano): ${fmtMap(r.por_subagente_humano)}`,
    `Subagentes (total):  ${fmtMap(r.por_subagente_total)}`,
    `Taxas: override=${r.taxa_override_pct}% | escalonamento=${r.taxa_escalonamento_pct}% | continuação=${r.taxa_continuacao_pct}% | borderline(<0.70)=${r.taxa_borderline_pct}% (${r.borderline_total})`,
    `Latência Jev (n=${r.latencia_jev.count}): p50=${r.latencia_jev.p50}ms | p95=${r.latencia_jev.p95}ms | max=${r.latencia_jev.max}ms`,
  ];

  if (Object.keys(r.erros).length) {
    lines.push(`Erros: ${fmtMap(r.erros)}`);
  }
  if (r.borderline.length) {
    lines.push('', `Casos borderline (top ${r.borderline.length} de ${r.borderline_total}):`);
    for (const b of r.borderline) {
      lines.push(`- [${b.subagente} | top=${b.top_prob}] "${b.preview}" → ${b.justificativa}`);
    }
  }
  lines.push('', 'Diagnósticos:');
  for (const d of r.diagnosticos) lines.push(`- ${d}`);
  return lines.join('\n');
}

export function readJsonl(filePath = LOG_FILE) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (!raw) return [];
  const items = [];
  for (const l of raw.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try {
      items.push(JSON.parse(l));
    } catch {
      /* ignora linha inválida */
    }
  }
  return items;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const fileArg = args.find((a) => !a.startsWith('--')) || LOG_FILE;
  const rep = analyzeLog(readJsonl(fileArg));
  console.log(asJson ? JSON.stringify(rep, null, 2) : formatStats(rep));
}
