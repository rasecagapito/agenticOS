// Ficha de governança do projeto (.agentic-os/governanca.json). Nunca guarda segredo.
import fs from 'node:fs';
import path from 'node:path';
import { COLUNAS_COMPLETAS, COLUNAS_SCRUM, colunasParaModo } from './colunas.mjs';
import { ErroGov } from './erros.mjs';

export const ARQ_FICHA = '.agentic-os/governanca.json';
const SEGREDO = /token|secret|senha|password|api_?key|credencial/i;

export const ehModoChat = (f) => {
  if (f?.modo_aprovacao === 'chat') return true;
  if (f?.modo_aprovacao === 'github_review') return false;
  return f?.aprovacao_pelo_chat === true;
};

export function fichaPadrao(parcial = {}) {
  const modo = parcial?.modo_colunas === 'scrum' ? 'scrum' : 'completo';
  const colunas = parcial?.colunas || colunasParaModo(modo);
  const modoAprovacao = parcial?.modo_aprovacao === 'github_review' ? 'github_review' : 'chat';
  const aprovacaoChat =
    parcial?.aprovacao_pelo_chat !== undefined ? parcial.aprovacao_pelo_chat : modoAprovacao === 'chat';
  return {
    versao: 1,
    repo: '',
    branch_principal: 'main',
    project: { owner: '', number: 0, url: '', id: '', campo_status_id: '' },
    colunas,
    colunas_ids: {},
    analistas: [],
    ambientes: { hom: 'hom', prd: 'prd' },
    prefixos_branch: { feature: 'feature/', fix: 'fix/' },
    aceitar_protecao_parcial: false,
    protecao_aplicada: null,
    comando_testes: null,
    deploy_hom: null,
    migracao_hom: null,
    testes_hom: null,
    url_hom: null,
    limite_hom_min: 30,
    deploy_prd: null,
    migracao_prd: null,
    testes_prd: null,
    url_prd: null,
    limite_prd_min: 30,
    comando_paridade: null,
    paridade_dir: 'paridade',
    versoes: { ignorar_backlog: true, prefixo_tag: 'v' },
    sprint: {
      capacidade_pontos: 30,
      campos: { funcionalidade: 'Funcionalidade', camada: 'Camada', tamanho: 'Tamanho', iteracao: 'Iteração' },
    },
    identidade_agente: { modo: 'nenhuma', token_env: 'AGENTIC_OS_GH_TOKEN', app_id: null, chave_privada_env: 'AGENTIC_OS_APP_KEY_PATH' },
    modo_aprovacao: modoAprovacao,
    aprovacao_pelo_chat: aprovacaoChat,
    supervisor_obrigatorio: false,
    github_habilitado: true,
    ...parcial,
  };
}

function chavesSecretas(obj, prefixo = '') {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj).flatMap(([k, v]) => [
    ...(SEGREDO.test(k) && !/_env$/.test(k) ? [`${prefixo}${k}`] : []),
    ...chavesSecretas(v, `${prefixo}${k}.`),
  ]);
}

export function validarFicha(f) {
  const erros = [];
  if (!/^[^/\s]+\/[^/\s]+$/.test(f?.repo || '')) erros.push('repo deve ser dono/nome');
  if (!f?.project?.owner || !Number.isInteger(f.project.number) || f.project.number < 1)
    erros.push('project.owner e project.number são obrigatórios');
  if (!f?.branch_principal) erros.push('branch_principal ausente');
  for (const k of Object.keys(COLUNAS_SCRUM)) if (!f?.colunas?.[k]) erros.push(`colunas.${k} ausente`);
  for (const k of Object.keys(COLUNAS_COMPLETAS)) {
    if (k in COLUNAS_SCRUM) continue;
    if (f?.colunas?.[k] !== undefined && f?.colunas?.[k] !== null && typeof f.colunas[k] !== 'string')
      erros.push(`colunas.${k} inválida`);
  }
  if (!Array.isArray(f?.analistas) || f.analistas.length === 0) erros.push('analistas: informe ao menos um login');
  if (!f?.ambientes?.hom || !f?.ambientes?.prd) erros.push('ambientes.hom e ambientes.prd são obrigatórios');
  if (!f?.prefixos_branch?.feature || !f?.prefixos_branch?.fix) erros.push('prefixos_branch.feature e .fix são obrigatórios');
  if (f?.sprint?.capacidade_pontos !== undefined && !(Number(f.sprint.capacidade_pontos) > 0))
    erros.push('sprint.capacidade_pontos deve ser maior que zero');
  const ia = f?.identidade_agente;
  if (ia !== undefined && ia !== null) {
    if (!['nenhuma', 'token', 'app'].includes(ia.modo)) erros.push('identidade_agente.modo deve ser nenhuma, token ou app');
    for (const k of ['token_env', 'chave_privada_env'])
      if (ia[k] !== undefined && ia[k] !== null && !/^[A-Z][A-Z0-9_]*$/.test(String(ia[k])))
        erros.push(`identidade_agente.${k} deve ser um NOME_DE_VARIAVEL (o valor fica no ambiente, nunca na ficha)`);
    if (ia.modo === 'app' && !(Number.isInteger(ia.app_id) && ia.app_id > 0)) erros.push('identidade_agente.app_id é obrigatório no modo app');
  }
  if (f?.modo_aprovacao !== undefined && !['chat', 'github_review'].includes(f.modo_aprovacao))
    erros.push('modo_aprovacao deve ser chat ou github_review');
  if (f?.aprovacao_pelo_chat !== undefined && typeof f.aprovacao_pelo_chat !== 'boolean') erros.push('aprovacao_pelo_chat deve ser true ou false');
  if (f?.supervisor_obrigatorio !== undefined && typeof f.supervisor_obrigatorio !== 'boolean')
    erros.push('supervisor_obrigatorio deve ser true ou false');
  if (f?.github_habilitado !== undefined && typeof f.github_habilitado !== 'boolean')
    erros.push('github_habilitado deve ser true ou false');
  const s = chavesSecretas(f);
  if (s.length) erros.push(`a ficha não pode guardar segredo: ${s.join(', ')}`);
  return erros;
}

export function lerFicha(cwd, arq = ARQ_FICHA) {
  let f;
  try {
    f = JSON.parse(fs.readFileSync(path.resolve(cwd, arq), 'utf8'));
  } catch {
    throw new ErroGov('FICHA_INVALIDA', `Não consegui ler ${arq}.`);
  }
  const erros = validarFicha(f);
  if (erros.length) throw new ErroGov('FICHA_INVALIDA', erros.join('; '));
  return f;
}

// Lê a ficha sem validar (detect roda antes de a ficha estar completa). Ilegível → null.
export function lerFichaParcial(cwd, arq = ARQ_FICHA) {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(cwd, arq), 'utf8'));
  } catch {
    return null;
  }
}

export function gravarFicha(cwd, f, arq = ARQ_FICHA) {
  const p = path.resolve(cwd, arq);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(f, null, 2) + '\n');
}

// true somente se a ficha existir, for legível e github_habilitado !== false.
export function githubAtivo(cwd, arq = ARQ_FICHA) {
  const p = path.resolve(cwd, arq);
  if (!fs.existsSync(p)) return false;
  try {
    const f = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Boolean(f && typeof f === 'object' && f.github_habilitado !== false);
  } catch {
    return false;
  }
}
