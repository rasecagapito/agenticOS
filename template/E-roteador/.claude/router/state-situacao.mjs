#!/usr/bin/env node
// Coleta estado vivo e compacto do repositório para enviar em state.situacao ao Jev (timeout alvo <= 150ms).
// Nunca falha: fora de um repo git devolve objeto JSON válido e saída 0.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function git(args, cwd) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 800, windowsHide: true });
  if (r.status !== 0) return null;
  return (r.stdout || '').trim();
}

// Lê a branch atual direto de .git/HEAD sem abrir subprocesso (0ms no Windows).
function readBranchFast(cwd) {
  try {
    let dir = path.resolve(cwd);
    for (let i = 0; i < 20; i++) {
      const dotGit = path.join(dir, '.git');
      if (fs.existsSync(dotGit)) {
        const st = fs.statSync(dotGit);
        let headFile = null;
        if (st.isDirectory()) {
          headFile = path.join(dotGit, 'HEAD');
        } else if (st.isFile()) {
          const ptr = fs.readFileSync(dotGit, 'utf8');
          const m = ptr.match(/^gitdir:\s*(.+)$/im);
          if (m) headFile = path.resolve(dir, m[1].trim(), 'HEAD');
        }
        if (headFile && fs.existsSync(headFile)) {
          const head = fs.readFileSync(headFile, 'utf8').trim();
          if (head.startsWith('ref: refs/heads/')) return head.slice('ref: refs/heads/'.length);
          if (/^[0-9a-f]{7,}$/i.test(head)) return 'HEAD';
        }
        return null;
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    /* fallback para git rev-parse */
  }
  return null;
}

function classifyBranch(branch) {
  if (!branch) return null;
  const b = branch.toLowerCase();
  if (b === 'main' || b === 'master') return 'main';
  if (b.startsWith('feat/') || b.startsWith('feature/')) return 'feature';
  if (b.startsWith('fix/') || b.startsWith('hotfix/')) return 'fix';
  return 'outro';
}

export function collectSituacao(cwd = process.cwd()) {
  const out = {};
  const branch = readBranchFast(cwd) || git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
  if (branch) {
    out.branch = branch;
    out.tipo_branch = classifyBranch(branch);
  }
  const st = git(['status', '--porcelain'], cwd);
  if (st != null) {
    out.arquivos_alterados = st ? st.split(/\r?\n/).filter(Boolean).length : 0;
  }

  try {
    const changesDir = path.join(cwd, 'changes');
    if (fs.existsSync(changesDir) && fs.statSync(changesDir).isDirectory()) {
      const active = fs
        .readdirSync(changesDir, { withFileTypes: true })
        .find((d) => d.isDirectory() && d.name !== 'archive' && !d.name.startsWith('.'));
      if (active) out.change_ativa = active.name;
    }
  } catch {
    /* ignore */
  }

  try {
    const orqPath = path.join(cwd, '.agentic-os', 'orquestracao.json');
    if (fs.existsSync(orqPath)) {
      const orq = JSON.parse(fs.readFileSync(orqPath, 'utf8'));
      if (orq?.ativo) {
        out.loop_ativo = true;
        out.tasks_pendentes = Array.isArray(orq.tasks)
          ? orq.tasks.filter((t) => t.etapa !== 'aprovada').length
          : 0;
      }
    }
  } catch {
    /* ignore */
  }

  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(JSON.stringify(collectSituacao(process.cwd())));
}
