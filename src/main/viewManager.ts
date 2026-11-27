import { BrowserWindow, Notification, WebContentsView } from 'electron'
import { err, ok, type PaneState, type Rect, type Result } from '../shared/types'
import { AccountStore } from './accountStore'
import { canOpenView } from './limits'
import { lockToOrigins, hardenSession } from './security'
import type { ServerRegistry } from './serverRegistry'
import { isRealLoadFailure, nextDelay } from './watchdog'

interface Pane { view: WebContentsView; failures: number; timer?: NodeJS.Timeout; intentionalClose: boolean }

export class ViewManager {
  private panes = new Map<string, Pane>()
  private rects: Record<string, Rect> = {}
  private overlay = false
  private focused: string | null = null
  onState: (id: string, s: PaneState) => void = () => {}

  constructor(private win: BrowserWindow, private store: AccountStore, private registry: ServerRegistry) {}

  open(id: string): Result {
    const acc = this.store.get(id)
    if (!acc) return err('conta inexistente')
    const srv = this.registry.get(acc.serverId)
    if (!srv) return err('servidor desconhecido')
    if (this.panes.has(id)) return ok()
    const gate = canOpenView(this.store.list(), id, this.store.gridCap)
    if (!gate.ok) return gate
    this.create(id)
    this.store.setOpen(id, true)
    return ok()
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
    const pane: Pane = { view, failures: 0, intentionalClose: false }
    this.panes.set(id, pane)

    wc.on('did-finish-load', () => { pane.failures = 0; this.onState(id, 'ready') })
    wc.on('did-fail-load', (_e, code, _d, _u, isMainFrame) => {
      if (isRealLoadFailure(code, isMainFrame)) this.recover(id, 'failed')
    })
    wc.on('render-process-gone', () => this.recover(id, 'crashed'))
    wc.on('unresponsive', () => this.recover(id, 'crashed'))

    this.win.contentView.addChildView(view)
    view.setVisible(!this.overlay && id in this.rects)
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
    pane.view.setVisible(!this.overlay)
  }

  /** Views nativas ficam por cima do HTML: esconder enquanto um modal está aberto. */
  setOverlayOpen(open: boolean): void {
    this.overlay = open
    for (const [id, p] of this.panes) p.view.setVisible(!open && id in this.rects)
  }

  setFocus(id: string | null): void {
    this.focused = id
    if (id) this.panes.get(id)?.view.webContents.focus()
  }

  has(id: string): boolean { return this.panes.has(id) }
  openIds(): string[] { return [...this.panes.keys()] }
  get focusedId(): string | null { return this.focused }

  /** Só dev: derruba o renderer para testar o watchdog. */
  crashForTest(id: string): void { this.panes.get(id)?.view.webContents.forcefullyCrashRenderer() }

  closeAll(): void { for (const id of [...this.panes.keys()]) this.destroy(id) }
}
