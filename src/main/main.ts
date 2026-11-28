import { app, BrowserWindow, Notification, safeStorage, session, shell } from 'electron'
import { join } from 'node:path'
import type { PaneState } from '../shared/types'
import { CH } from '../shared/ipc-contract'
import { AccountStore } from './accountStore'
import { registerIpc } from './ipc'
import { LoginFiller } from './loginFiller'
import { Logger } from './logger'
import { NetworkTap } from './networkTap'
import { installTray } from './tray'
import { startScheduler } from './scheduler'
import { NoopOrchestrator } from './orchestrator'
import { installSessionHardening } from './security'
import { ServerRegistry } from './serverRegistry'
import { ViewManager } from './viewManager'

// Duas instâncias brigariam pelas partições persistentes.
let quitting = false
const primary = app.requestSingleInstanceLock()
if (!primary) app.quit()

async function boot(): Promise<void> {
  installSessionHardening()
  await app.whenReady()
  const userData = app.getPath('userData')
  const builtinDir = join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'servers', 'builtin')
  const registry = new ServerRegistry(builtinDir, join(userData, 'servers'))
  const log = new Logger(join(userData, 'logs'))
  log.info('iniciado v' + app.getVersion())
  for (const w of registry.warnings) { console.warn('[registry]', w); log.warn('manifesto: ' + w) }
  process.on('uncaughtException', e => log.error('uncaughtException: ' + (e instanceof Error ? e.message : String(e))))
  process.on('unhandledRejection', e => log.error('unhandledRejection: ' + (e instanceof Error ? e.message : String(e))))

  const store = new AccountStore(userData, {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: s => safeStorage.encryptString(s),
    decrypt: b => safeStorage.decryptString(b),
  })

  const win = new BrowserWindow({
    width: 1500, height: 900, show: false, backgroundColor: '#14161a', title: 'idle-grid',
    webPreferences: {
      preload: join(__dirname, '../preload/ui.js'),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  })
  // A UI também não navega nem abre janelas.
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.webContents.setWindowOpenHandler(({ url }) => {
    try { if (new URL(url).protocol === 'https:') void shell.openExternal(url) } catch { /* ignora */ }
    return { action: 'deny' }
  })

  const notify = (title: string, body: string) => { if (Notification.isSupported()) new Notification({ title, body }).show() }
  const tap = new NetworkTap(store, join(userData, 'fixtures'), m => log.warn(m))
  const views = new ViewManager(win, store, registry, new LoginFiller(store, notify), tap)
  app.on('before-quit', () => { quitting = true; tap.flush() })
  views.onState = (id, s) => { if (!win.isDestroyed()) win.webContents.send(CH.paneState, id, s) }
  registerIpc(win, store, registry, views, async partition => {
    await session.fromPartition(partition).clearStorageData()
  }, () => tap.refresh())
  // M1: só a abertura; nenhum bot. A ControlApi expõe apenas controle e usa as mesmas validações.
  const paneStates = new Map<string, PaneState>()
  const prev = views.onState
  views.onState = (id, s) => { paneStates.set(id, s); log.info('conta ' + id + ' -> ' + s); prev(id, s) }
  new NoopOrchestrator().start({
    listAccounts: () => store.list(),
    getStatus: id => { const a = store.get(id); return a ? { open: a.open, state: paneStates.get(id) ?? 'closed' } : null },
    openView: id => views.open(id),
    closeView: id => views.close(id),
    markSleeping: (id, hours) => views.markSleeping(id, hours),
    wake: id => views.wake(id),
    setEco: (id, on) => views.setEco(id, on),
    notify: (title, body) => { if (Notification.isSupported()) new Notification({ title, body }).show() },
  })

  const stopScheduler = startScheduler(store)
  win.on('closed', stopScheduler)

  installTray(win, views, () => quitting)
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => views.closeAll())
  await win.loadFile(join(__dirname, '../renderer/index.html'))

  if (process.env.IDLE_GRID_DEBUG === '1') {
    // Só dev: expõe um gancho para o teste manual do watchdog.
    ;(globalThis as Record<string, unknown>).__views = views
  }
}

if (primary) {
  void boot()
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus() }
  })
}
app.on('window-all-closed', () => app.quit())
