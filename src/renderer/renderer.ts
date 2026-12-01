import type { GridAPI } from '../shared/ipc-contract'
import type { Account, PaneState, Rect } from '../shared/types'
import { accountStatus, totals } from '../shared/dashboard'
import { styleOf, type ServerStyle } from '../shared/serverStyle'
import { moveId } from '../shared/reorder'

declare const grid: GridAPI

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const states = new Map<string, PaneState>()
let accounts: Account[] = []
let serverNames = new Map<string, string>()
let serverStyles = new Map<string, ServerStyle>()
const styleFor = (serverId: string): ServerStyle => serverStyles.get(serverId) ?? { color: '#8b92a1', icon: '?' }
// Selo do grupo: cor + sigla (a sigla garante que não dependa só de cor)
function badge(serverId: string): HTMLElement {
  const s = styleFor(serverId)
  const b = el('span', { className: 'badge', textContent: s.icon, title: serverNames.get(serverId) ?? serverId })
  b.style.background = s.color
  return b
}
let sleepDefaults = new Map<string, number>() // serverId -> horas padrão; só servidores com modo soneca
const sleepHours = new Map<string, number>()  // horas digitadas por conta (sobrevive ao refresh)

function remaining(until: number): string {
  const ms = until - Date.now()
  if (ms <= 0) return 'terminou'
  const m = Math.ceil(ms / 60_000)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m}min`
}
let usageByServer: Record<string, { used: number; max: number }> = {}
let srvFilter = '' // filtro da lista lateral por servidor ('' = todos)
let eco = new Set<string>()
let shrinking = false // diminuindo: o Eco temporário não aparece na UI e o poll não sobrescreve o estado local
let perAccount: Record<string, { memMB: number; cpu: number }> = {}

const metricText = (id: string) => {
  const m = perAccount[id]
  return m ? `${m.memMB} MB · ${m.cpu}% CPU${eco.has(id) ? ' · Eco' : ''}` : ''
}

async function pollMetrics(): Promise<void> {
  const snap = await grid.getMetrics()
  perAccount = snap.perAccount
  if (!shrinking) eco = new Set(snap.eco)
  for (const a of accounts) {
    const n = document.getElementById('sl-' + a.id)
    if (n && a.sleepUntil) n.textContent = `Soneca: ${remaining(a.sleepUntil)}`
  }
  for (const [id] of Object.entries(perAccount)) {
    const n = document.getElementById('m-' + id)
    if (n) n.textContent = metricText(id)
  }
  const list = Object.values(perAccount)
  const t = snap.app
  $('total').textContent = list.length
    ? `App inteiro: ${t.memMB} MB · ${t.cpu}% CPU (${t.processes} processos). GPU: ${t.gpuMemMB} MB · ${t.gpuCpu}%`
    : ''
  renderDash()
  $('ecoall').textContent = list.length && eco.size === list.length ? 'Sair do Eco (todas)' : 'Eco em todas'
}

// props soltas de propósito: a versão com Partial<HTMLElementTagNameMap[K]> estoura o tipo com muitos botões
function el(tag: string, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElement {
  const n = Object.assign(document.createElement(tag), props)
  n.append(...kids)
  return n
}

// Arrastar e renomear mexem no DOM da lista; refresh() refaz cartões da lista, então espera terminar.
let dragId: string | null = null
let renaming: string | null = null
let pendingRefresh = false // eventos que chegaram durante arrastar/renomear: reaplicados uma vez só, no fim

// Vários eventos seguidos (ex.: N contas abrindo) viram no máximo uma atualização em andamento + uma pendente.
let refreshRun: Promise<void> | null = null, refreshAgain = false
function refresh(): Promise<void> {
  if (dragId || renaming) { pendingRefresh = true; return Promise.resolve() }
  if (refreshRun) { refreshAgain = true; return refreshRun } // quem espera recebe dados do ciclo em andamento + o pendente
  refreshRun = (async () => {
    try {
      do { refreshAgain = false; await doRefresh() } while (refreshAgain && !dragId && !renaming)
      if (refreshAgain) pendingRefresh = true
    } finally { refreshRun = null }
  })()
  return refreshRun
}
async function doRefresh(): Promise<void> {
  pendingRefresh = false
  accounts = await grid.listAccounts()
  loginUsers = await grid.getLoginUsers() // 1 chamada (antes: 1 por conta); também diz quem tem credencial
  hasCreds.clear(); for (const id of Object.keys(loginUsers)) hasCreds.add(id)
  const usage = await grid.getUsage()
  usageByServer = usage.servers
  $('usage').textContent = `Grid ${usage.grid.open}/${usage.grid.cap === 0 ? '∞' : usage.grid.cap} · ` +
    Object.entries(usage.servers).filter(([, u]) => u.used > 0)
      .map(([id, u]) => `${serverNames.get(id) ?? id} ${u.used}/${u.max}`).join(' · ')
  ;($('cap') as HTMLInputElement).value = String(usage.grid.cap)

  renderList()
}

// Alça de arrastar: só ela é arrastável (os campos e botões do cartão continuam normais).
function grip(a: Account): HTMLElement {
  const g = el('span', { className: 'grip', textContent: '⠿', draggable: true, title: 'Arraste para reordenar', ariaLabel: 'Arrastar ' + a.nickname })
  g.ondragstart = e => {
    dragId = a.id
    e.dataTransfer?.setData('text/plain', a.id)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
    const li = g.closest('li'); if (li) { e.dataTransfer?.setDragImage(li, 12, 12); li.classList.add('dragging') }
  }
  g.ondragend = () => { dragId = null; document.querySelectorAll('.drop-before,.drop-after,.dragging').forEach(n => n.classList.remove('drop-before', 'drop-after', 'dragging')); if (pendingRefresh) void refresh() }
  return g
}

// Nome do cartão; em modo de edição vira um campo (Enter salva, Esc cancela).
function nameOrEditor(a: Account): HTMLElement {
  if (renaming !== a.id) return el('span', { className: 'nick', textContent: a.nickname })
  const input = el('input', { value: a.nickname, maxLength: 40, ariaLabel: 'Novo nome', className: 'rename' }) as HTMLInputElement
  let done = false
  const finish = async (save: boolean) => {
    if (done) return; done = true
    const v = input.value.trim()
    renaming = null
    if (save && v && v !== a.nickname) { const r = await grid.renameAccount(a.id, v); if (!r.ok) alertInline((r as { error: string }).error) }
    await refresh()
  }
  input.onkeydown = e => { if (e.key === 'Enter') void finish(true); else if (e.key === 'Escape') { e.stopPropagation(); void finish(false) } }
  input.onblur = () => void finish(true)
  setTimeout(() => { input.focus(); input.select() }, 0)
  return input
}

// Lista incremental: um <li> por conta, reutilizado entre refreshes. O conteúdo só é refeito quando a
// assinatura da conta muda; assim campos digitados (horas de soneca) mantêm foco e valor.
const rows = new Map<string, { li: HTMLElement; sig: string }>()
const accountById = (id: string): Account | undefined => accounts.find(x => x.id === id)

function rowSig(a: Account, canSleep: boolean): string {
  return JSON.stringify([a.nickname, a.open, a.sleepUntil ?? null, eco.has(a.id), hasCreds.has(a.id), loginUsers[a.id] ?? null, zoomId === a.id,
    armedSleep === a.id, armedRemove === a.id, renaming === a.id, states.get(a.id) ?? null, canSleep, a.serverId])
}

// Conteúdo do cartão. Os cliques buscam a conta ATUAL por id (o nó pode ter sido desenhado com dados antigos).
function rowContent(a: Account, canSleep: boolean): HTMLElement[] {
  const id = a.id
  const st = states.get(id)
  const withCur = (fn: (c: Account) => unknown) => () => { const c = accountById(id); if (c) void fn(c) }
  const hoursInput = canSleep ? el('input', {
    type: 'number', min: '1', max: '48', step: '1', className: 'hours', ariaLabel: 'Horas de soneca',
    value: String(sleepHours.get(id) ?? sleepDefaults.get(a.serverId)),
    oninput: (ev: Event) => sleepHours.set(id, Number((ev.target as HTMLInputElement).value)),
  }) : null
  const btns = el('div', { className: 'btns' },
    a.sleepUntil
      ? el('button', { type: 'button', textContent: 'Acordar', title: 'Abre a conta e cancela a soneca', onclick: () => act(grid.wake(id)) })
      : a.open
        ? el('button', { type: 'button', textContent: 'Fechar', onclick: () => act(grid.closeView(id)) })
        : el('button', { type: 'button', textContent: 'Abrir', onclick: () => act(grid.openView(id)) }),
    ...(hoursInput ? [hoursInput, el('button', {
      type: 'button', textContent: armedSleep === id ? 'Zzz ativo no jogo? Confirmar' : 'Soneca',
      title: 'Ative o Zzz/Descanso DENTRO do jogo antes. O app só fecha a view (libera RAM) e marca o fim; não inicia a soneca no jogo.',
      onclick: withCur(sleepClick),
    })] : []),
    el('button', { type: 'button', textContent: eco.has(id) ? 'Sair do Eco' : 'Eco', disabled: !a.open, onclick: () => act(grid.setEco(id, !eco.has(id))) }),
    el('button', { type: 'button', textContent: hasCreds.has(id) ? 'Login ✓' : 'Login', title: 'Salvar usuário e senha (criptografados no Windows)', onclick: withCur(credModal) }),
    el('button', { type: 'button', textContent: zoomId === id ? 'Reduzir' : 'Ampliar', disabled: !a.open, title: 'Ocupa o grid inteiro com esta conta (Esc volta)', onclick: () => void (zoomId === id ? shrink() : setZoom(id)) }),
    el('button', { type: 'button', textContent: 'Recarregar', disabled: !a.open, onclick: () => act(grid.reloadView(id)) }),
    el('button', { type: 'button', textContent: armedRemove === id ? 'Confirmar?' : 'Remover', onclick: withCur(remove) }),
  )
  return [
    el('span', { className: 'name' }, grip(a), badge(a.serverId), ' ', nameOrEditor(a), el('button', { type: 'button', className: 'icon', textContent: '✎', title: 'Renomear', ariaLabel: 'Renomear ' + a.nickname, onclick: () => { renaming = id; renderList() } })),
    el('span', { className: 'muted', textContent: `${serverNames.get(a.serverId) ?? a.serverId}${st ? ' · ' + st : ''}` }),
    ...(loginUsers[id] ? [el('span', { className: 'muted mail', textContent: loginUsers[id]!, title: 'E-mail/usuário de login salvo' })] : []),
    ...(a.sleepUntil ? [el('span', { className: 'muted', id: 'sl-' + id, textContent: `Soneca: ${remaining(a.sleepUntil)}` })] : []),
    el('span', { className: 'muted', id: 'm-' + id, textContent: metricText(id) }),
    btns,
  ]
}

// <li> novo: os handlers de arrastar só usam o id (estável) e a lista global atual.
function newRow(id: string): HTMLElement {
  const li = el('li')
  li.dataset.id = id
  li.ondragover = e => {
    if (!dragId || dragId === id) return
    e.preventDefault()
    const r = li.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2
    if (li.classList.contains('drop-after') !== after) li.classList.toggle('drop-after', after) // dragover dispara dezenas de vezes por segundo: só mexe no DOM se mudou
    if (li.classList.contains('drop-before') === after) li.classList.toggle('drop-before', !after)
  }
  li.ondragleave = () => li.classList.remove('drop-before', 'drop-after')
  li.ondrop = async e => {
    e.preventDefault()
    if (!dragId || dragId === id) return
    const after = li.classList.contains('drop-after')
    const current = accounts.map(x => x.id)
    const order = moveId(current, dragId, id, after)
    dragId = null
    if (order.every((x, i) => x === current[i])) { if (pendingRefresh) await refresh(); return } // soltou no mesmo lugar: sem IPC, sem disco
    const r = await grid.reorderAccounts(order)
    if (!r.ok) alertInline((r as { error: string }).error)
    await refresh()
  }
  return li
}

const setText = (n: Element | null, t: string) => { if (n && n.textContent !== t) n.textContent = t }

function renderList(): void {
  const list = $('accounts')
  const ids = new Set(accounts.map(a => a.id))
  for (const [id, r] of rows) if (!ids.has(id)) { r.li.remove(); rows.delete(id) }
  for (const n of [...list.children]) if (rows.get((n as HTMLElement).dataset.id ?? '')?.li !== n) n.remove()
  accounts.forEach((a, i) => {
    const canSleep = sleepDefaults.has(a.serverId) && !a.sleepUntil
    const sig = rowSig(a, canSleep)
    let row = rows.get(a.id)
    if (!row) { row = { li: newRow(a.id), sig: '' }; rows.set(a.id, row) }
    const li = row.li
    li.hidden = srvFilter !== '' && a.serverId !== srvFilter
    if (!dragId) li.classList.remove('drop-before', 'drop-after', 'dragging') // como um <li> novo
    if (row.sig !== sig) {
      // Cartão refeito: se o campo de horas estava focado, o campo novo recebe o foco (o valor vem de sleepHours)
      const f = document.activeElement
      const hadHoursFocus = f instanceof HTMLInputElement && f.classList.contains('hours') && li.contains(f)
      li.replaceChildren(...rowContent(a, canSleep))
      li.style.borderLeft = '4px solid ' + styleFor(a.serverId).color
      row.sig = sig
      if (hadHoursFocus) (li.querySelector('input.hours') as HTMLInputElement | null)?.focus()
    } else {
      // textos baratos que o desenho total reescrevia a cada refresh
      setText(li.querySelector('#m-' + CSS.escape(a.id)), metricText(a.id))
      if (a.sleepUntil) setText(li.querySelector('#sl-' + CSS.escape(a.id)), `Soneca: ${remaining(a.sleepUntil)}`)
    }
    // só move se estiver fora do lugar: re-anexar um nó já posicionado tiraria o foco de quem está dentro dele
    if (list.children[i] !== li) {
      const ref = list.children[i] ?? null
      const mv = (list as unknown as { moveBefore?: (n: Node, r: Node | null) => void }).moveBefore
      if (mv && li.parentNode === list) mv.call(list, li, ref) // moveBefore preserva foco e estado do nó movido (Chromium 133+)
      else list.insertBefore(li, ref)
    }
  })
  renderCells(); renderDash()
}

async function act(p: Promise<{ ok: boolean; error?: string }>): Promise<void> {
  const r = await p
  if (!r.ok) alertInline((r as { error: string }).error)
  await pollMetrics()
  await refresh()
}

// elemento próprio: refresh() nunca escreve aqui, então o erro não some sozinho
let msgTimer: ReturnType<typeof setTimeout> | undefined
function alertInline(msg: string): void {
  $('msg').textContent = msg
  clearTimeout(msgTimer)
  msgTimer = setTimeout(() => { $('msg').textContent = '' }, 6000)
}

// sem confirm() nativo (dialog bloqueante): um segundo clique confirma.
// O estado "armado" fica fora do DOM porque refresh() pode refazer o cartão.
// Soneca: o app NÃO inicia o Zzz/Descanso no jogo (não vê a página). Dois cliques para não fechar a view sem querer.
let armedSleep: string | null = null
async function sleepClick(a: Account): Promise<void> {
  if (armedSleep !== a.id) {
    armedSleep = a.id
    setTimeout(() => { if (armedSleep === a.id) { armedSleep = null; void refresh() } }, 5000)
    await refresh()
    return
  }
  armedSleep = null
  await act(grid.markSleeping(a.id, sleepHours.get(a.id) ?? sleepDefaults.get(a.serverId)!))
}

let armedRemove: string | null = null
async function remove(a: Account): Promise<void> {
  if (armedRemove !== a.id) {
    armedRemove = a.id
    setTimeout(() => { if (armedRemove === a.id) { armedRemove = null; void refresh() } }, 3000)
    await refresh()
    return
  }
  armedRemove = null
  await act(grid.removeAccount(a.id, true))
}

// Ampliar: só a conta ampliada ganha célula (ocupa o grid todo); as outras ficam sem retângulo, então o main
// as esconde (setVisible(false)) mas elas SEGUEM rodando. É só layout: nenhuma view é recriada.
let zoomId: string | null = null
let zoomWasEco = false // a conta ampliada estava em Eco antes de ampliar: volta para o Eco ao diminuir
async function setZoom(id: string | null): Promise<void> {
  const prev = zoomId
  const prevWasEco = zoomWasEco
  zoomId = id
  // Conta em Eco está com a view escondida: ampliada ficaria uma área vazia. Sai do Eco ao ampliar.
  if (id) {
    if (id !== prev) { await pollMetrics(); zoomWasEco = eco.has(id) } // o Eco local pode estar até 2 s defasado
    await grid.setEco(id, false); eco.delete(id) // idempotente; o estado local pode estar até 2 s defasado (atalho da bandeja)
  }
  if (prev && prev !== id && prevWasEco) { await grid.setEco(prev, true); eco.add(prev) } // trocou de conta ampliada
  void refresh()
}

// Diminuir: só a conta ampliada fica em Eco durante a troca de layout (a view some e não pinta no meio da
// transição). Depois volta ao estado de antes de ampliar: fora do Eco, ou em Eco se já estava.
const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
async function shrink(): Promise<void> {
  const id = zoomId
  if (shrinking || !id) return
  shrinking = true
  try {
    const stayEco = zoomWasEco || eco.has(id) // já estava em Eco antes de ampliar (ou entrou nele ampliada)
    await grid.setEco(id, true) // só no main: o rótulo "Eco" não pisca na faixa da conta
    await setZoom(null)
    await pause(300) // deixa o layout do grid assentar com a conta escondida
    if (stayEco) eco.add(id)
    else await grid.setEco(id, false)
    zoomWasEco = false
    await refresh()
  } finally { shrinking = false }
}

// Células reutilizadas por id (mesmo esquema da lista); a moldura só é refeita se nome/Eco/servidor mudarem.
const cells = new Map<string, { cell: HTMLElement; sig: string }>()
let emptyCell: HTMLElement | null = null

function renderCells(): void {
  if (zoomId && !accounts.some(a => a.id === zoomId && a.open)) zoomId = null
  ;($('shrinkall') as HTMLButtonElement).disabled = !zoomId
  const open = accounts.filter(a => a.open && (!zoomId || a.id === zoomId))
  const g = $('grid')
  const keep = new Set(open.map(a => a.id))
  // Célula que sobra ganharia retângulo em flushLayout (a view continuaria visível): remove sempre.
  for (const [id, c] of cells) if (!keep.has(id)) { c.cell.remove(); cells.delete(id) }
  for (const n of [...g.children]) if (n !== emptyCell && cells.get(n.id.slice('cell-'.length))?.cell !== n) n.remove()
  if (open.length === 0) {
    g.style.gridTemplateColumns = '1fr'
    emptyCell ??= el('div', { className: 'empty', textContent: 'Nenhuma conta aberta' })
    if (g.firstChild !== emptyCell || g.childNodes.length !== 1) g.replaceChildren(emptyCell)
    sendLayout(); return
  }
  emptyCell?.remove()
  const cols = Math.ceil(Math.sqrt(open.length)), nrows = Math.ceil(open.length / cols)
  g.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`
  g.style.gridTemplateRows = `repeat(${nrows}, minmax(0, 1fr))`
  open.forEach((a, i) => {
    const sig = JSON.stringify([a.nickname, eco.has(a.id), a.serverId, loginUsers[a.id] ?? null, !!zoomId])
    let c = cells.get(a.id)
    if (!c) { c = { cell: el('div', { className: 'cell', id: 'cell-' + a.id }), sig: '' }; cells.set(a.id, c) }
    if (c.sig !== sig) {
      // Faixa de título acima da view: apelido + e-mail da conta (a view começa abaixo dela, ver flushLayout)
      const mail = loginUsers[a.id]
      c.cell.replaceChildren(el('span', { className: 'bar' }, el('b', { textContent: eco.has(a.id) ? `${a.nickname} · Eco` : a.nickname }),
        ...(mail ? [el('span', { className: 'mail', textContent: mail, title: mail })] : []),
        // Ícone no canto superior direito para ampliar (⤢ amplia; na ampliada vira ⤡ e diminui)
        el('button', zoomId
          ? { type: 'button', className: 'zoom-icon', textContent: '⤡', title: 'Diminuir (Esc também)', ariaLabel: 'Diminuir ' + a.nickname, onclick: () => void shrink() }
          : { type: 'button', className: 'zoom-icon', textContent: '⤢', title: 'Ampliar esta conta', ariaLabel: 'Ampliar ' + a.nickname, onclick: () => void setZoom(a.id) })))
      c.cell.style.borderColor = styleFor(a.serverId).color // moldura colorida em volta da view do jogo
      c.sig = sig
    }
    if (g.children[i] !== c.cell) g.insertBefore(c.cell, g.children[i] ?? null)
  })
  sendLayout()
}

// Vários gatilhos (ResizeObserver, resize, renderCells) viram no máximo 1 envio por quadro, e só se algo mudou.
let layoutQueued = false, lastLayout = ''
function sendLayout(): void {
  if (layoutQueued) return
  layoutQueued = true
  requestAnimationFrame(() => { layoutQueued = false; flushLayout() })
}
const CELL_BAR = 22 // altura (px) da faixa de título da célula; precisa bater com .cell > .bar no style.css
function flushLayout(): void {
  const rects: Record<string, Rect> = {}
  for (const a of accounts.filter(x => x.open)) {
    const c = document.getElementById('cell-' + a.id)
    if (!c) continue
    const r = c.getBoundingClientRect()
    const bw = c.clientLeft // espessura da borda: a view fica DENTRO da moldura colorida
    rects[a.id] = { x: r.x + bw, y: r.y + bw + CELL_BAR, width: r.width - 2 * bw, height: Math.max(1, r.height - 2 * bw - CELL_BAR) }
  }
  const key = JSON.stringify(rects)
  if (key === lastLayout) return
  lastLayout = key
  grid.setLayout(rects)
}

// Dashboard (Modo Simples): esconde as views e mostra o estado de cada conta. Só mostra o que o app sabe;
// números de jogo (ouro/h, shiny...) só aparecem quando existir adaptador para o jogo.
let dashOpen = false
let modalOpen = false
let credOpen = false
const syncOverlay = () => grid.setOverlayOpen(dashOpen || modalOpen || credOpen)

// Dashboard incremental: esqueleto criado uma vez; cartões por id, com texto atualizado só se mudou.
// (Com dezenas de contas e vários jogos, recriar tudo a cada 2 s custava DOM e piscava.)
interface DashCard { el: HTMLElement; name: HTMLElement; srv: HTMLElement; st: HTMLElement; met: HTMLElement; sig: string }
const dashCards = new Map<string, DashCard>()
interface DashGroup { sec: HTMLElement; head: HTMLElement; cards: HTMLElement }
const dashGroups = new Map<string, DashGroup>()
let dashSkel: { tot: HTMLElement[]; app: HTMLElement; groups: HTMLElement; empty: HTMLElement } | null = null

function dashSkeleton() {
  if (dashSkel) return dashSkel
  const tot = [0, 1, 2, 3].map(() => el('span'))
  const app = el('p', { className: 'muted' })
  const groups = el('div', { className: 'groups' })
  const empty = el('p', { className: 'muted', textContent: 'Nenhuma conta ainda.' })
  $('dash').replaceChildren(
    el('div', { className: 'tot' }, ...tot), app, groups, empty,
    el('p', { className: 'muted', textContent: 'Ouro/h, shiny e depósito aparecem aqui quando houver adaptador do jogo (precisa do arquivo fixtures gravado com "ler respostas de rede" ligado).' }))
  return (dashSkel = { tot, app, groups, empty })
}

// Um bloco por servidor (jogo) com a cota "usadas/máx"; só servidores que têm conta aparecem.
function dashGroup(serverId: string): DashGroup {
  let g = dashGroups.get(serverId)
  if (!g) {
    const head = el('h3', { className: 'ghead' }), cards = el('div', { className: 'cards' })
    g = { sec: el('section', { className: 'group' }, head, cards), head, cards }
    dashGroups.set(serverId, g)
  }
  return g
}

function dashCard(a: Account): DashCard {
  let c = dashCards.get(a.id)
  if (!c) {
    const name = el('strong'), srv = el('span', { className: 'muted' }), st = el('span', { className: 'st' }), met = el('span', { className: 'muted' })
    c = { el: el('div', { className: 'card' }, name, srv, st, met), name, srv, st, met, sig: '' }
    dashCards.set(a.id, c)
  }
  return c
}

function renderDash(): void {
  if (!dashOpen) return
  const now = Date.now()
  const k = dashSkeleton()
  const t = totals(accounts, states, now)
  setText(k.tot[0]!, t.total + ' contas'); setText(k.tot[1]!, t.open + ' abertas')
  setText(k.tot[2]!, t.sleeping + ' em soneca'); setText(k.tot[3]!, t.down + ' com problema')
  setText(k.app, $('total').textContent || '')
  k.empty.hidden = accounts.length > 0
  const live = new Set(accounts.map(a => a.id))
  for (const [id, c] of dashCards) if (!live.has(id)) { c.el.remove(); dashCards.delete(id) }
  const used = new Set(accounts.map(a => a.serverId))
  for (const [sid, g] of dashGroups) if (!used.has(sid)) { g.sec.remove(); dashGroups.delete(sid) }
  // grupos na ordem dos servidores; cartões dentro do grupo na ordem das contas
  const order = [...serverNames.keys()].filter(sid => used.has(sid))
  for (const sid of used) if (!order.includes(sid)) order.push(sid) // servidor desconhecido: ainda aparece
  order.forEach((sid, gi) => {
    const g = dashGroup(sid)
    const u = usageByServer[sid]
    setText(g.head, `${serverNames.get(sid) ?? sid} · ${u ? `${u.used}/${u.max}` : accounts.filter(a => a.serverId === sid).length} contas`)
    g.head.style.borderBottom = '2px solid ' + styleFor(sid).color
    if (k.groups.children[gi] !== g.sec) k.groups.insertBefore(g.sec, k.groups.children[gi] ?? null)
    let ci = 0
    for (const a of accounts) {
      if (a.serverId !== sid) continue
      const c = dashCard(a)
      const s = accountStatus(a, states.get(a.id), eco.has(a.id), now)
      const sig = [a.nickname, a.serverId, s.tone].join('|')
      if (c.sig !== sig) {
        c.name.replaceChildren(badge(a.serverId), ' ' + a.nickname)
        setText(c.srv, serverNames.get(a.serverId) ?? a.serverId)
        c.el.className = 'card ' + s.tone
        c.el.style.borderTop = '3px solid ' + styleFor(a.serverId).color
        c.sig = sig
      }
      setText(c.st, s.icon + ' ' + s.label + (a.sleepUntil ? ': ' + remaining(a.sleepUntil) : ''))
      setText(c.met, metricText(a.id))
      if (g.cards.children[ci] !== c.el) g.cards.insertBefore(c.el, g.cards.children[ci] ?? null)
      ci++
    }
  })
}
function setDash(open: boolean): void {
  dashOpen = open
  $('dash').hidden = !open
  $('dashbtn').setAttribute('aria-expanded', String(open))
  $('dashbtn').textContent = open ? 'Voltar ao grid' : 'Dashboard'
  syncOverlay(); renderDash()
}

const hasCreds = new Set<string>()
let loginUsers: Record<string, string | null> = {} // e-mail/usuário de login por conta (a senha nunca chega aqui)
let credFor: Account | null = null

function credModal(a: Account | null): void {
  credFor = a
  $('cmodal').hidden = a === null
  credOpen = a !== null; syncOverlay() // views nativas ficam por cima do HTML
  if (!a) return
  $('cmt').textContent = `Credenciais: ${a.nickname}`
  $('cinfo').textContent = hasCreds.has(a.id)
    ? 'Já existem credenciais salvas. Salvar substitui; a senha atual nunca é exibida.'
    : 'A senha fica criptografada (safeStorage) e nunca volta para esta tela.'
  $('cerr').textContent = ''
  ;($('cuser') as HTMLInputElement).value = ''; ($('cpass') as HTMLInputElement).value = ''
  $('cuser').focus()
}

async function renderInjection(servers: { id: string; name: string; login?: unknown; injection: { max: string } }[]): Promise<void> {
  const levels = await grid.getInjectionLevels()
  const box = $('injlist'); box.replaceChildren()
  for (const s of servers.filter(x => x.login && x.injection.max !== 'none')) {
    const opts: [string, string][] = [['none', 'Desligado'], ['login', 'Preencher login']]
    if (['readonly', 'assist'].includes(s.injection.max)) opts.push(['readonly', 'Login + ler respostas de rede'])
    const sel = el('select', { id: 'inj-' + s.id }, ...opts.map(([v, t]) => el('option', { value: v }, t))) as HTMLSelectElement
    sel.value = levels[s.id] ?? 'login'
    sel.onchange = async () => {
      const r = await grid.setInjectionLevel(s.id, sel.value)
      if (!r.ok) { alertInline(r.error); sel.value = levels[s.id] ?? 'login' } else levels[s.id] = sel.value
    }
    box.append(el('label', {}, s.name + ' ', sel))
  }
}

// modal: views nativas ficam por cima do HTML, então esconde-as enquanto aberto
function modal(open: boolean): void {
  $('modal').hidden = !open
  modalOpen = open; syncOverlay()
  if (open) { $('err').textContent = ''; ($('nick') as HTMLInputElement).value = ''; $('nick').focus() }
  else $('add').focus()
}

function serverModal(open: boolean): void {
  $('smodal').hidden = !open
  modalOpen = open; syncOverlay()
  if (open) { $('serr').textContent = ''; for (const i of ['sname', 'surl']) ($(i) as HTMLInputElement).value = ''; ($('smax') as HTMLInputElement).value = '1'; $('sname').focus() }
  else $('addsrv').focus()
}

// (Re)carrega os servidores e tudo que depende deles: nomes, cores, seletores e níveis de login.
async function loadServers(): Promise<void> {
  const servers = await grid.getServers()
  serverNames = new Map(servers.map(s => [s.id, s.name]))
  serverStyles = new Map(servers.map(s => [s.id, styleOf(s)]))
  sleepDefaults = new Map(servers.filter(s => s.offline?.kind === 'sleep').map(s => [s.id, s.offline?.hoursFree ?? 6]))
  const sel = $('srv') as HTMLSelectElement
  const flt = $('srvfilter') as HTMLSelectElement
  ;[...flt.options].slice(1).forEach(o => o.remove())
  for (const s of servers) flt.append(el('option', { value: s.id, textContent: s.name }))
  flt.value = srvFilter
  sel.replaceChildren()
  for (const s of servers) sel.append(el('option', { value: s.id, textContent: `${s.name} (máx. ${s.limits.maxAccounts})` }))

  const syncNote = () => { $('note').hidden = servers.find(s => s.id === sel.value)?.builtin ?? true }
  sel.onchange = syncNote
  syncNote()
  await renderInjection(servers)
}

async function init(): Promise<void> {
  await loadServers()
  ;($('srvfilter') as HTMLSelectElement).onchange = e => { srvFilter = (e.target as HTMLSelectElement).value; void refresh() }
  $('addsrv').onclick = () => serverModal(true)
  $('scancel').onclick = () => serverModal(false)
  ;($('sform') as HTMLFormElement).onsubmit = async e => {
    e.preventDefault()
    const r = await grid.addServer({ name: ($('sname') as HTMLInputElement).value, url: ($('surl') as HTMLInputElement).value, maxAccounts: Number(($('smax') as HTMLInputElement).value) })
    if (!r.ok) { $('serr').textContent = r.error; return }
    await loadServers()
    ;($('srv') as HTMLSelectElement).value = r.value.id // já deixa selecionado para criar a conta
    serverModal(false); await refresh()
  }
  ;($('cform') as HTMLFormElement).onsubmit = async e => {
    e.preventDefault()
    if (!credFor) return
    const u = $('cuser') as HTMLInputElement, p = $('cpass') as HTMLInputElement
    const r = await grid.setCredentials(credFor.id, u.value, p.value)
    p.value = '' // a senha não fica no DOM depois de salvar
    if (!r.ok) { $('cerr').textContent = r.error; return }
    u.value = ''; credModal(null); await refresh()
  }
  $('ccancel').onclick = () => { ;($('cpass') as HTMLInputElement).value = ''; credModal(null) }
  $('cclear').onclick = async () => { if (credFor) { await grid.clearCredentials(credFor.id); credModal(null); await refresh() } }
  $('add').onclick = () => modal(true)
  $('exp').onclick = async () => { const r = await grid.exportData(); if (!r.ok) alertInline((r as { error: string }).error); else if (r.value) alertInline('Exportado em ' + r.value) }
  $('imp').onclick = async () => {
    const r = await grid.importData()
    if (!r.ok) alertInline((r as { error: string }).error)
    else alertInline('Importadas: ' + r.value.added + (r.value.skipped.length ? '. Recusadas: ' + r.value.skipped.join('; ') : ''))
    await refresh()
  }
  $('cancel').onclick = () => modal(false)
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return
    if (!$('smodal').hidden) serverModal(false)
    else if (!$('modal').hidden) modal(false)
    else if (!$('cmodal').hidden) { ;($('cpass') as HTMLInputElement).value = ''; credModal(null) }
    else if (dashOpen) setDash(false)
    else if (zoomId) void shrink()
  })
  ;($('form') as HTMLFormElement).onsubmit = async e => {
    e.preventDefault()
    const r = await grid.addAccount(($('srv') as HTMLSelectElement).value, ($('nick') as HTMLInputElement).value)
    if (!r.ok) { $('err').textContent = r.error; return }
    modal(false); await refresh()
  }
  ;($('cap') as HTMLInputElement).onchange = async ev => {
    const r = await grid.setGridCap(Number((ev.target as HTMLInputElement).value))
    if (!r.ok) alertInline(r.error)
    await refresh()
  }
  grid.onFullscreen(on => document.body.classList.toggle('fs', on))
  // Painel lateral recolhível: o grid ocupa o espaço (o ResizeObserver reenvia o layout das views). Lembra a escolha.
  const setSide = (collapsed: boolean): void => {
    document.body.classList.toggle('collapsed', collapsed)
    const b = $('sidetoggle')
    b.textContent = collapsed ? '\u00bb' : '\u00ab'
    b.setAttribute('aria-expanded', String(!collapsed))
    b.setAttribute('aria-label', collapsed ? 'Abrir painel' : 'Recolher painel')
    b.title = collapsed ? 'Abrir painel' : 'Recolher painel'
    try { localStorage.setItem('sideCollapsed', collapsed ? '1' : '0') } catch { /* sem armazenamento: só não lembra */ }
    sendLayout()
  }
  let wasCollapsed = false
  try { wasCollapsed = localStorage.getItem('sideCollapsed') === '1' } catch { /* ignora */ }
  setSide(wasCollapsed)
  $('sidetoggle').onclick = () => setSide(!document.body.classList.contains('collapsed'))
  grid.onZoomToggle(focused => void (zoomId ? shrink() : setZoom(focused)))
  $('dashbtn').onclick = () => setDash(!dashOpen)
  $('shrinkall').onclick = () => void shrink()
  $('startall').onclick = async () => {
    const now = Date.now()
    accounts = await grid.listAccounts() // lista atual, não a do último desenho
    const closed = accounts.filter(a => !a.open && (!a.sleepUntil || a.sleepUntil <= now))
    if (closed.length === 0) { alertInline('Nenhuma conta fechada para iniciar'); return }
    for (const a of closed) {
      const r = await grid.openView(a.id)
      if (!r.ok) { alertInline((r as { error: string }).error); break } // ex.: grid cheio: para no primeiro erro
    }
    await pollMetrics(); await refresh()
  }
  $('ecoall').onclick = () => {
    const open = accounts.filter(a => a.open)
    void act(grid.setEco('all', !(open.length > 0 && open.every(a => eco.has(a.id)))))
  }
  setInterval(() => { if (!document.hidden) void pollMetrics() }, 2000)
  grid.onPaneState((id, s) => { states.set(id, s); void refresh() })
  new ResizeObserver(sendLayout).observe($('grid'))
  window.addEventListener('resize', sendLayout)
  await refresh()
}
// Gancho só para os testes de carga (scripts/scale-test.mjs): mede refresh/poll de dentro do renderer.
;(window as unknown as { __idleGridTest: unknown }).__idleGridTest = { refresh, pollMetrics }
void init()
