#!/usr/bin/env node
// Golden set para calibração e validação do roteador Jev.
// Uso:
//   node scripts/eval-jev.mjs --offline   (valida regras, continuações, overrides e /orquestrar sem chamar a API)
//   node scripts/eval-jev.mjs             (se TYPESAFE_API_KEY estiver definida, avalia no Jev real)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROUTER_DIR = path.join(REPO, 'template', 'E-roteador', '.claude', 'router');
const { decide, isOrquestrarCommand, matchContinuacao, matchRule, parseOverride } = await import(
  pathToFileURL(path.join(ROUTER_DIR, 'decide.mjs')).href
);
const { classify } = await import(pathToFileURL(path.join(ROUTER_DIR, 'route.mjs')).href);
const { readEnvKey } = await import(pathToFileURL(path.join(ROUTER_DIR, 'lib.mjs')).href);

export const GOLDEN_SET = [
  // Simples (basico / rapido)
  { prompt: 'troque o texto do botão Salvar para Confirmar', tier_esperado: 'basico', categoria: 'edicao_1_arquivo', modo: 'jev' },
  { prompt: 'renomeie a variável tmp para totalCalculado neste arquivo', tier_esperado: 'basico', categoria: 'edicao_1_arquivo', modo: 'jev' },
  { prompt: 'o que faz a função parseOverride?', tier_esperado: 'basico', categoria: 'leitura_factual', modo: 'jev' },
  { prompt: 'onde fica a configuração de timeout do hook?', tier_esperado: 'basico', categoria: 'leitura_factual', modo: 'jev' },
  { prompt: 'status com porcentagem', tier_esperado: 'basico', categoria: 'regra', modo: 'offline' },
  { prompt: 'me passar o status e a porcentagem', tier_esperado: 'basico', categoria: 'regra', modo: 'offline' },
  { prompt: 'crie a tag v1.7.0', tier_esperado: 'basico', categoria: 'git_tag', modo: 'jev' },
  { prompt: 'nivel:basico ajuste a margem do título', tier_esperado: 'basico', categoria: 'override', modo: 'offline' },

  // Moderado (intermediario / padrao)
  { prompt: 'crie a tela de cadastro de clientes com validação de formulário', tier_esperado: 'intermediario', categoria: 'feature_moderada', modo: 'jev' },
  { prompt: 'adicione um endpoint PATCH /orders/:id e os testes unitários', tier_esperado: 'intermediario', categoria: 'endpoint_testes', modo: 'jev' },
  { prompt: 'refatore o módulo de formatação de datas mantendo a API pública', tier_esperado: 'intermediario', categoria: 'refatoracao_modulo', modo: 'jev' },
  { prompt: 'faça o merge da branch de feature e atualize a main local', tier_esperado: 'intermediario', categoria: 'git_merge', modo: 'jev' },
  { prompt: 'crie um script CLI para exportar o relatório CSV e adicione testes', tier_esperado: 'intermediario', categoria: 'feature_moderada', modo: 'jev' },
  { prompt: 'use o padrao para adicionar paginação na listagem', tier_esperado: 'intermediario', categoria: 'override_natural', modo: 'offline' },
  { prompt: 'vamos seguir o projeto', tier_esperado: 'intermediario', categoria: 'continuacao', anterior: { subagente: 'padrao', pedido: 'implementar endpoint' }, modo: 'offline' },
  { prompt: 'próximo passo', tier_esperado: 'intermediario', categoria: 'continuacao', anterior: { subagente: 'padrao', pedido: 'rodar testes' }, modo: 'offline' },

  // Avançado (avancado / profundo)
  { prompt: 'analise profundamente a arquitetura do roteador e proponha melhorias', tier_esperado: 'avancado', categoria: 'analise_arquitetura_leitura', modo: 'jev' },
  { prompt: 'organize todas as atividades pendentes em tasks com dependências e escreva a SPEC', tier_esperado: 'avancado', categoria: 'planejamento_spec_leitura', modo: 'jev' },
  { prompt: 'valide a release candidata verificando testes, contrato e segurança sem editar código', tier_esperado: 'avancado', categoria: 'auditoria_critica_leitura', modo: 'jev' },
  { prompt: 'investigue race condition intermitente no processamento assíncrono de filas', tier_esperado: 'avancado', categoria: 'bug_sem_causa', modo: 'jev' },
  { prompt: 'migre a autenticação de cookies de sessão para JWT com rotação de refresh token', tier_esperado: 'avancado', categoria: 'seguranca_auth', modo: 'jev' },
  { prompt: 'migre o schema do banco de dados de pedidos sem downtime', tier_esperado: 'avancado', categoria: 'migracao_dados', modo: 'jev' },
  { prompt: 'fazer deploy em prd agora', tier_esperado: 'avancado', categoria: 'regra', modo: 'offline' },
  { prompt: 'faça rollback da publicação em produção', tier_esperado: 'avancado', categoria: 'regra', modo: 'offline' },
  { prompt: '/orquestrar implemente o módulo de pagamentos até aprovação final', tier_esperado: 'avancado', categoria: 'orquestrar', modo: 'offline' },
  { prompt: '/loop profundo atue como coordenador do projeto', tier_esperado: 'avancado', categoria: 'orquestrar_alias', modo: 'offline' },
  { prompt: 'mostre o passo a passo das decisões usar o profundo', tier_esperado: 'avancado', categoria: 'override_natural', modo: 'offline' },
  { prompt: 'vamos seguir', tier_esperado: 'avancado', categoria: 'continuacao', anterior: { subagente: 'profundo', pedido: 'auditoria' }, modo: 'offline' },
];

export function evaluateOffline(cfg) {
  const cases = GOLDEN_SET.filter((c) => c.modo === 'offline');
  const resultados = [];
  for (const c of cases) {
    const orq = isOrquestrarCommand(c.prompt);
    const ov = orq ? null : parseOverride(c.prompt, cfg.tiers, cfg.override_prefix);
    const pedido = ov ? ov.prompt : c.prompt;
    const regra = orq || ov ? null : matchRule(cfg, pedido);
    const cont = orq || ov || regra ? null : matchContinuacao(cfg, pedido, c.anterior || null);
    const d = decide(cfg, null, {
      override: ov ? ov.tierIndex : null,
      orquestrar: orq,
      regra,
      continuacao: cont,
      erro: !orq && !ov && !regra && !cont ? 'nao_casou_offline' : null,
    });
    const ok = d.tier === c.tier_esperado && d.origem !== 'fallback';
    resultados.push({ ...c, obtido: d.tier, origem: d.origem, ok });
  }
  const acertos = resultados.filter((r) => r.ok).length;
  return { total: resultados.length, acertos, acuracia: resultados.length ? acertos / resultados.length : 1, resultados };
}

async function run() {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROUTER_DIR, 'config.json'), 'utf8'));
  const offlineOnly = process.argv.includes('--offline');
  const off = evaluateOffline(cfg);
  console.log(`Offline (determinístico): ${off.acertos}/${off.total} (${(off.acuracia * 100).toFixed(1)}%)`);
  for (const r of off.resultados.filter((x) => !x.ok)) {
    console.log(`  FALHA [${r.categoria}] "${r.prompt}" → esperado=${r.tier_esperado} obtido=${r.obtido} (${r.origem})`);
  }
  if (offlineOnly) {
    process.exit(off.acertos === off.total ? 0 : 1);
  }
  const keyEnv = cfg.classifier?.api_key_env || 'TYPESAFE_API_KEY';
  const keyVal = readEnvKey(keyEnv);
  if (!keyVal) {
    console.log(`${keyEnv} não definida; use --offline para rodar só casos determinísticos.`);
    process.exit(off.acertos === off.total ? 0 : 1);
  }
  if (!process.env[keyEnv]) process.env[keyEnv] = keyVal;

  const onlineCases = GOLDEN_SET.filter((c) => c.modo === 'jev');
  let ok = 0;
  const matriz = {};
  for (const c of onlineCases) {
    const cls = await classify(cfg, c.prompt, c.anterior || null, { branch: 'feat/eval', tipo_branch: 'feature' });
    const d = decide(cfg, cls);
    const acertou = d.tier === c.tier_esperado;
    if (acertou) ok++;
    const k = `${c.tier_esperado} -> ${d.tier}`;
    matriz[k] = (matriz[k] || 0) + 1;
    if (!acertou) {
      console.log(`  DESVIO [${c.categoria}] "${c.prompt}" → esperado=${c.tier_esperado} obtido=${d.tier} (${d.justificativa})`);
    }
  }
  console.log(`Online (Jev): ${ok}/${onlineCases.length} (${((ok / onlineCases.length) * 100).toFixed(1)}%)`);
  console.log('Matriz de confusão:', matriz);
  process.exit(off.acertos === off.total ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
