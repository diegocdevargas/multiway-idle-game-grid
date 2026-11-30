import { BrowserWindow, Notification, powerSaveBlocker, WebContentsView } from 'electron'
import { CH } from '../shared/ipc-contract'
import { err, ok, type PaneState, type Rect, type Result } from '../shared/types'
import { AccountStore } from './accountStore'
import { canOpenView } from './limits'
import type { LoginFiller } from './loginFiller'
import type { NetworkTap } from './networkTap'
import { validateSleep } from './sleepTracker'
import { lockToOrigins, hardenSession } from './security'
import type { ServerRegistry } from './serverRegistry'
import { createHangGuard, isRealLoadFailure, nextDelay } from './watchdog'

interface Pane { view: WebContentsView; failures: number; timer?: NodeJS.Timeout; intentionalClose: boolean }

export class ViewManager {
  private panes = new Map<string, Pane>()
  private rects: Record<string, Rect> = {}
  private overlay = false
  private focused: string | null = null
  private eco = new Set<string>()
  private blockerId: number | null = null
  onState: (id: string, s: PaneState) => void = () => {}

  constructor(private win: BrowserWindow, private store: AccountStore, private registry: ServerRegistry, private filler?: LoginFiller, private tap?: NetworkTap) {}

  open(id: string): Result {
    const acc = this.store.get(id)
    if (!acc) return err('conta inexistente')
    const srv = this.registry.get(acc.serverId)
    if (!srv) return err('servidor desconhecido')
    // Abrir a conta acordaria ela (o jogo cancela quem volta cedo): só por wake(), de propósito.
    if (acc.sleepUntil && acc.sleepUntil <= Date.now()) this.store.setSleep(id, null) // soneca já acabou: nada a cancelar
    else if (acc.sleepUntil) return err('conta em soneca: use "Acordar" para abrir (isso cancela a soneca)')
    if (this.panes.has(id)) return ok()
    const gate = canOpenView(this.store.list(), id, this.store.gridCap)
    if (!gate.ok) return gate
    this.create(id)
    this.store.setOpen(id, true)
    this.syncPowerBlocker()
    return ok()
  }

  /** Janela minimizada não pode suspender o app enquanto houver conta rodando. */
  private syncPowerBlocker(): void {
    // spec 4.1: só enquanto houver conta SEM offline (hoje o IO); as demais continuam no servidor
    const need = [...this.panes.keys()].some(id => {
      const acc = this.store.get(id)
      return acc ? this.registry.get(acc.serverId)?.offline?.kind === 'none' : false
    })
    if (need && this.blockerId === null) this.blockerId = powerSaveBlocker.start('prevent-app-suspension')
    else if (!need && this.blockerId !== null) { powerSaveBlocker.stop(this.blockerId); this.blockerId = null }
  }

  private visibleFor(id: string): boolean { return !this.overlay && id in this.rects && !this.eco.has(id) }

  /** Eco sem injeção: esconde a view (para de pintar) e muta o áudio. O JS do jogo continua rodando. */
  setEco(id: string | 'all', on: boolean): Result {
    const ids = id === 'all' ? [...this.panes.keys()] : [id]
    if (id !== 'all' && !this.store.get(id)) return err('conta inexistente')
    for (const i of ids) {
      on ? this.eco.add(i) : this.eco.delete(i)
      const p = this.panes.get(i)
      if (!p) continue
      p.view.webContents.setAudioMuted(on)
      p.view.setVisible(this.visibleFor(i))
    }
    return ok()
  }

  /** Soneca: registra o fim e DESTRÓI a view (libera RAM). O servidor segue progredindo sem a aba. */
  markSleeping(id: string, hours: unknown, now = Date.now()): Result {
    const acc = this.store.get(id)
    if (!acc) return err('conta inexistente')
    const dur = validateSleep(this.registry.get(acc.serverId), hours)
    if (!dur.ok) return dur
    this.destroy(id)
    this.eco.delete(id)
    this.store.setOpen(id, false)
    this.store.setSleep(id, now + dur.value)
    delete this.rects[id]
    this.syncPowerBlocker()
    this.onState(id, 'closed')
    return ok()
  }

  /** Acordar = recriar a view (e o jogo cancela a soneca). Respeita o teto do grid. */
  wake(id: string): Result {
    const acc = this.store.get(id)
    if (!acc) return err('conta inexistente')
    const gate = canOpenView(this.store.list(), id, this.store.gridCap)
    if (!gate.ok) return gate
    this.store.setSleep(id, null)
    return this.open(id)
  }

  ecoIds(): string[] { return [...this.eco] }

  pids(): { id: string; pid: number }[] {
    return [...this.panes].filter(([, p]) => !p.view.webContents.isDestroyed()).map(([id, p]) => ({ id, pid: p.view.webContents.getOSProcessId() }))
  }

  private create(id: string): void {
    const acc = this.store.get(id)!
    const srv = this.registry.get(acc.serverId)!
    const view = new WebContentsView({
      webPreferences: {
        partition: AccountStore.partitionOf(acc),
        sandbox: true, contextIsolation: true, nodeIntegration: false,
        backgroundThrottling: false, // senão o Chromium reduz timers da aba escondida
      },
    })
    const wc = view.webContents
    hardenSession(wc.session)
    lockToOrigins(wc, srv.origins)
    this.filler?.attach(wc, id, srv)
    this.tap?.attach(wc, srv)
    const pane: Pane = { view, failures: 0, intentionalClose: false }
    this.panes.set(id, pane)

    // Duplo clique (botão esquerdo) na conta amplia/restaura; o clique segue para o jogo normalmente.
    wc.on('before-mouse-event', (_e, m) => {
      if (m.type === 'mouseUp' && m.button === 'left' && m.clickCount === 2 && !this.win.webContents.isDestroyed())
        this.win.webContents.send(CH.zoomToggle, id)
    })
    wc.on('did-finish-load', () => { pane.failures = 0; this.onState(id, 'ready') })
    wc.on('did-fail-load', (_e, code, _d, _u, isMainFrame) => {
      if (isRealLoadFailure(code, isMainFrame)) this.recover(id, 'failed')
    })
    wc.on('render-process-gone', () => this.recover(id, 'crashed'))
    // Travada passageira não derruba a conta: só recria se seguir sem responder após a carência (spec 4.x, watchdog).
    const hang = createHangGuard(() => this.recover(id, 'crashed'))
    wc.on('unresponsive', hang.unresponsive)
    wc.on('responsive', hang.responsive)
    wc.once('destroyed', hang.dispose)

    this.win.contentView.addChildView(view)
    if (this.eco.has(id)) wc.setAudioMuted(true)
    this.applyBounds(id)
    this.onState(id, 'loading')
    void wc.loadURL(srv.startUrl).catch(() => { /* did-fail-load trata */ })
  }

  private recover(id: string, state: PaneState): void {
    const pane = this.panes.get(id)
    if (!pane || pane.intentionalClose) return // nunca recria o que o app fechou de propósito
    this.onState(id, state)
    pane.failures += 1
    const delay = nextDelay(pane.failures)
    if (delay === null) {
      const nick = this.store.get(id)?.nickname ?? id
      if (Notification.isSupported())
        new Notification({ title: 'idle-grid', body: `A conta "${nick}" falhou 3 vezes seguidas e foi parada.` }).show()
      return
    }
    if (pane.timer) clearTimeout(pane.timer)
    pane.timer = setTimeout(() => {
      const failures = pane.failures
      this.destroy(id)
      this.create(id)
      const fresh = this.panes.get(id)
      if (fresh) fresh.failures = failures
    }, delay)
  }

  /** Remove da árvore E fecha o webContents: sem o close o processo vaza e a RAM não volta. */
  private destroy(id: string): void {
    const pane = this.panes.get(id)
    if (!pane) return
    pane.intentionalClose = true
    if (pane.timer) clearTimeout(pane.timer)
    try { this.win.contentView.removeChildView(pane.view) } catch { /* já removida */ }
    if (!pane.view.webContents.isDestroyed()) pane.view.webContents.close()
    this.panes.delete(id)
  }

  close(id: string): Result {
    if (!this.store.get(id)) return err('conta inexistente')
    this.destroy(id)
    this.store.setOpen(id, false)
    this.eco.delete(id)
    this.syncPowerBlocker()
    delete this.rects[id]
    this.onState(id, 'closed')
    return ok()
  }

  reload(id: string, hard = false): Result {
    const pane = this.panes.get(id)
    if (!pane) return err('view não está aberta')
    hard ? pane.view.webContents.reloadIgnoringCache() : pane.view.webContents.reload()
    return ok()
  }

  /** Rects chegam em px CSS do renderer (= DIP com zoom 1); só o zoom da UI entra na conta. */
  setLayout(rects: Record<string, Rect>): void {
    this.rects = rects
    for (const id of this.panes.keys()) this.applyBounds(id)
  }

  private applyBounds(id: string): void {
    const pane = this.panes.get(id)
    const r = this.rects[id]
    if (!pane) return
    if (!r) { pane.view.setVisible(false); return }
    const z = this.win.webContents.getZoomFactor()
    pane.view.setBounds({
      x: Math.round(r.x * z), y: Math.round(r.y * z),
      width: Math.max(1, Math.round(r.width * z)), height: Math.max(1, Math.round(r.height * z)),
    })
    pane.view.setVisible(this.visibleFor(id))
  }

  /** Views nativas ficam por cima do HTML: esconder enquanto um modal está aberto. */
  setOverlayOpen(open: boolean): void {
    this.overlay = open
    for (const id of this.panes.keys()) this.applyBounds(id)
  }

  setFocus(id: string | null): void {
    this.focused = id
    if (id) this.panes.get(id)?.view.webContents.focus()
  }

  /** Qual view de jogo tem o foco do teclado agora (para o atalho de ampliar). */
  focusedPaneId(): string | null {
    for (const [id, p] of this.panes) if (!p.view.webContents.isDestroyed() && p.view.webContents.isFocused()) return id
    return null
  }

  has(id: string): boolean { return this.panes.has(id) }
  openIds(): string[] { return [...this.panes.keys()] }
  get focusedId(): string | null { return this.focused }

  /** Só dev: derruba o renderer para testar o watchdog. */
  crashForTest(id: string): void { this.panes.get(id)?.view.webContents.forcefullyCrashRenderer() }

  closeAll(): void { for (const id of [...this.panes.keys()]) this.destroy(id); this.syncPowerBlocker() }
}
