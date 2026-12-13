import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'agentic-os-painel',
  component: 'Pane',
  requestId: 'agentic-os-painel',
  props: {
    title: 'Agentic OS',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const cmd = (name: string) => ({ name, description: name, source: 'user' as const })

// Como o registro real: cada resposta ocupa várias linhas com o mesmo id e o mesmo usage.
const resposta = (id: string, model: string, input_tokens: number, output_tokens: number) =>
  JSON.stringify({ type: 'assistant', message: { id, model, usage: { input_tokens, output_tokens, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } })
// 2 respostas no Haiku 4.5 somando 1M de entrada + 100k de saída: real = 1 + 0,5 = US$1,50; se Opus 5.5 = 4 + 2 = US$6,00
const TRANSCRIPT = [
  JSON.stringify({ type: 'user', message: { content: 'x' } }),
  resposta('m1', 'claude-haiku-4-5-20251001', 600_000, 60_000),
  resposta('m1', 'claude-haiku-4-5-20251001', 600_000, 60_000),
  resposta('m1', 'claude-haiku-4-5-20251001', 600_000, 60_000),
  resposta('m2', 'claude-haiku-4-5-20251001', 400_000, 40_000),
  resposta('m2', 'claude-haiku-4-5-20251001', 400_000, 40_000),
  '{"linha cortada',
].join('\n')
const fim = (agent_id: string, agent_type: string) => ({
  stop_hook_active: false,
  agent_id,
  agent_type,
  agent_transcript_path: `/tmp/subagents/agent-${agent_id}.jsonl`,
})

const hoje = new Date().toISOString()
const LOG = [
  { ts: hoje, tipo: 'decisao', origem: 'jev', subagente: 'rapido', modelo: 'Haiku', escolha_jev: 'rapido', confianca: 0.98, jev_ms: 400 },
  { ts: hoje, tipo: 'decisao', origem: 'jev', subagente: 'profundo', modelo: 'Opus', escolha_jev: 'profundo', confianca: 0.83, jev_ms: 350 },
  { ts: hoje, tipo: 'decisao', origem: 'envelope', subagente: 'profundo', modelo: 'Opus', jev_ms: 0 },
]
  .map(e => JSON.stringify(e))
  .join('\n')

test('contabiliza o subagente, mostra economia, decisões e só os botões que existem', async ($, on) => {
  const rodados: string[] = []
  on('command.register', () => ({ value: { command: 'painel' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.read', (_, e) => ({ value: e.path.includes('agent-') ? TRANSCRIPT : LOG }))
  on('fs.exists', () => ({ value: true }))
  on('command.list', () => ({ value: [cmd('status'), cmd('wrapup')] }))
  on('command.run', (_, e) => {
    rodados.push(e.command)
    return { text: 'ok' }
  })
  on('classic.SubagentStop', () => ({}))
  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  await $.classic.SubagentStop(fim('a1', 'rapido'))

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /economizados/ }))?.text).toMatch(/US\$ 4\.50/)
    expect((await ui.find({ type: 'Text', text: /Gasto real/ }))?.text).toMatch(/US\$ 1\.50/)
    expect((await ui.find({ type: 'Text', text: /Se tudo fosse Opus/ }))?.text).toMatch(/US\$ 6\.00/)
    expect((await ui.find({ type: 'Text', text: /Decisões de hoje/ }))?.text).toMatch(/\(2\)/) // envelope não conta
    expect((await ui.find({ type: 'Text', text: /Última/ }))?.text).toMatch(/jev 0\.83 → profundo \(Opus\)/)
    expect(await ui.find({ type: 'Button', key: 'status' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'wrapup' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'handoff' })).toBeUndefined() // sem comando nem skill
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await ui.press({ key: 'wrapup' })
  await ui.unmount()
  expect(rodados).toContain('wrapup')
})

test('subagente retomado substitui a linha; registro ilegível fica fora da conta', async ($, on) => {
  on('fs.read', (_, e) => {
    if (e.path.includes('agent-ruim')) throw new Error('acima de 4 MiB')
    if (e.path.includes('agent-')) return { value: TRANSCRIPT }
    return { value: LOG }
  })
  on('fs.exists', () => ({ value: true }))
  on('command.list', () => ({ value: [cmd('status')] }))

  on('classic.SubagentStop', () => ({}))
  await $.classic.SubagentStop(fim('a1', 'rapido'))
  await $.classic.SubagentStop(fim('a1', 'rapido')) // mesmo subagente: não soma de novo
  await $.classic.SubagentStop(fim('ruim', 'profundo'))

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /Gasto real/ }))?.text).toMatch(/US\$ 1\.50/)
  expect((await ui.find({ type: 'Text', text: /sem dados de consumo/ }))?.text).toMatch(/^1 /)
  await ui.unmount()
})

test('consumo da sessão aparece mesmo sem roteador e acompanha o session.measure', async ($, on) => {
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('fs.exists', () => ({ value: false }))
  on('command.list', () => ({ value: [cmd('agentic-os:agentic-os')] }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 200000, percent: 42 }, rateLimits: [], cost: { usd: 1.23 } },
  }))
  on('session.measure', () => ({ changed: ['cost'] }))

  let ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /gastos/ }))?.text).toMatch(/US\$ 1\.23/)
  expect((await ui.find({ type: 'Text', text: /Contexto usado/ }))?.text).toMatch(/42%/)
  expect((await ui.find({ type: 'Text', text: /não instalado/ }))?.text).toBeDefined()
  await ui.unmount()

  await $.session.measure({
    context: { window: 200000, percent: 57 },
    rateLimits: [],
    cost: { usd: 2.5 },
    changed: ['cost', 'context'],
  })
  ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /gastos/ }))?.text).toMatch(/US\$ 2\.50/)
  expect((await ui.find({ type: 'Text', text: /Contexto usado/ }))?.text).toMatch(/57%/)
  await ui.unmount()
})

test('sem tela no início não tenta abrir; abre quando a tela se conecta', async ($, on) => {
  const abertos: string[] = []
  let telas: Array<'terminal' | 'desktop' | 'vscode' | 'mobile'> = []
  on('command.register', () => ({ value: { command: 'painel' } }))
  on('session.surfaces', () => ({ value: telas }))
  on('ui.open', (_, e) => {
    abertos.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))

  await $.session.start({ cwd: '/', surface: 'vscode', isInteractive: true })
  expect(abertos).toEqual([])

  telas = ['vscode']
  await $.session.attach({ clientId: 'c1', surface: 'vscode' })
  expect(abertos).toEqual(['agentic-os-painel'])
})

test('sem comandos próprios: os três botões chamam a skill do plugin', async ($, on) => {
  const rodados: Array<{ command: string; args: string }> = []
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('fs.exists', () => ({ value: false }))
  on('command.list', () => ({ value: [cmd('agentic-os:agentic-os'), cmd('help')] }))
  on('command.run', (_, e) => {
    rodados.push({ command: e.command, args: e.args })
    return { text: 'ok' }
  })

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await ui.find({ type: 'Button', key: 'status' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'wrapup' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'handoff' })).toBeDefined()
  await ui.press({ key: 'status' })
  await ui.press({ key: 'handoff' })
  await ui.unmount()
  expect(rodados[0]).toEqual({ command: 'agentic-os:agentic-os', args: '/status' })
  expect(rodados[1]).toEqual({ command: 'agentic-os:agentic-os', args: '/handoff' })
})

test('nenhum comando do Agentic OS: explica em vez de ficar vazio', async ($, on) => {
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('fs.exists', () => ({ value: false }))
  on('command.list', () => ({ value: [cmd('help')] }))

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /não encontrados/ }))?.text).toBeDefined()
  await ui.unmount()
})

test('sem roteador: mesmo layout do projeto com roteador, com seções vazias explicadas', async ($, on) => {
  on('fs.read', () => {
    throw new Error('ENOENT')
  })
  on('fs.exists', () => ({ value: false }))
  on('command.list', () => ({ value: [cmd('status'), cmd('wrapup'), cmd('handoff')] }))

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Consumo desta sessão/ }))?.text).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /Economia nesta sessão/ }))?.text).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /Nenhum subagente concluído/ }))?.text).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /Decisões de hoje/ }))?.text).toMatch(/\(0\)/)
  expect((await ui.find({ type: 'Text', text: /não instalado neste projeto/ }))?.text).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /sessão principal não incluído/ }))?.text).toBeDefined()
  for (const key of ['status', 'wrapup', 'handoff']) expect(await ui.find({ type: 'Button', key })).toBeDefined()
  await ui.unmount()
})

test('governança ativa e alerta de chave Jev aparecem no painel', async ($, on) => {
  const govLog = [
    { ts: hoje, sessao: 's-atual', tipo: 'decisao', origem: 'fallback', subagente: 'profundo', modelo: 'Opus', erro: 'sem TYPESAFE_API_KEY', aviso_chave: true, jev_ms: 0 },
  ]
    .map(e => JSON.stringify(e))
    .join('\n')
  on('fs.read', (_, e) => {
    if (e.path === '.agentic-os/governanca.json') {
      return { value: JSON.stringify({ repo: 'dono/app', branch_principal: 'main', project: { number: 7 } }) }
    }
    return { value: govLog }
  })
  on('fs.exists', () => ({ value: true }))
  on('command.list', () => ({ value: [cmd('status'), cmd('wrapup'), cmd('handoff'), cmd('cartao')] }))

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /Chave do Jev ausente ou recusada/ }))?.text).toBeDefined()
  expect((await ui.find({ type: 'Text', text: /dono\/app · main · Project #7/ }))?.text).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'cartao' })).toBeDefined()
  await ui.unmount()
})

test('contabiliza fable-5-2 ($8/$40) e exibe origem orquestrar e arquiteto', async ($, on) => {
  const fableTranscript = [
    resposta('f1', 'claude-fable-5-2-20261101', 1_000_000, 100_000),
  ].join('\n')
  const orqLog = [
    { ts: hoje, tipo: 'decisao', origem: 'orquestrar', subagente: 'profundo', modelo: 'Opus 5.5', jev_ms: 0 },
  ]
    .map(e => JSON.stringify(e))
    .join('\n')
  const cfg4Tiers = JSON.stringify({
    tiers: [
      { agent: 'rapido' },
      { agent: 'padrao' },
      { agent: 'profundo' },
      { agent: 'arquiteto' },
    ],
  })
  on('fs.read', (_, e) => {
    if (e.path.includes('agent-')) return { value: fableTranscript }
    if (e.path === '.claude/router/config.json') return { value: cfg4Tiers }
    return { value: orqLog }
  })
  on('fs.exists', () => ({ value: true }))
  on('command.list', () => ({ value: [cmd('status')] }))
  on('classic.SubagentStop', () => ({}))
  await $.classic.SubagentStop(fim('af', 'arquiteto'))

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /Gasto real/ }))?.text).toMatch(/US\$ 12\.00/)
  expect((await ui.find({ type: 'Text', text: /Última/ }))?.text).toMatch(/orquestrar → profundo \(Opus 5\.5\)/)
  expect((await ui.find({ type: 'Text', text: /arquiteto/ }))?.text).toBeDefined()
  await ui.unmount()
})
