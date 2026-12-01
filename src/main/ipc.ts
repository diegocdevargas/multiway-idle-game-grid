import { readFileSync, writeFileSync } from 'node:fs'
import { app, dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'
import { CH, type MetricsSnapshot, type Usage } from '../shared/ipc-contract'
import { validateInjection } from './loginFill'
import { collectMetrics, summarizeApp } from './metrics'
import { err, ok, type Result } from '../shared/types'
import { AccountStore } from './accountStore'
import { buildExport, planImport } from './portable'
import { canCreateAccount, clampGridCap } from './limits'
import type { ServerRegistry } from './serverRegistry'
import type { ViewManager } from './viewManager'

const id = z.string().uuid()
const text = (max: number) => z.string().trim().min(1).max(max)
const rect = z.object({ x: z.number().finite(), y: z.number().finite(), width: z.number().finite(), height: z.number().finite() })

export function registerIpc(win: BrowserWindow, store: AccountStore, registry: ServerRegistry, views: ViewManager, wipe: (partition: string) => Promise<void>, onInjectionChange: () => void = () => {}): void {
  // Só a UI (webContents da janela principal) pode chamar; views de jogo não têm preload nem acesso.
  const fromUi = (e: IpcMainInvokeEvent) => e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame

  function handle<S extends z.ZodTypeAny, R>(channel: string, schema: S, fn: (args: z.infer<S>) => R | Promise<R>, fallback: R) {
    ipcMain.handle(channel, async (e, ...raw) => {
      if (!fromUi(e)) return fallback
      const p = schema.safeParse(raw)
      if (!p.success) return fallback
      try { return await fn(p.data) } catch { return fallback }
    })
  }
  const bad = err('argumentos inválidos') as Result<never>

  handle(CH.listAccounts, z.tuple([]), () => store.list(), [])
  handle(CH.addAccount, z.tuple([z.string().max(40), text(40)]), ([serverId, nick]) => {
    const gate = canCreateAccount(registry.get(serverId), store.list())
    if (!gate.ok) return gate
    return ok(store.add(serverId, nick))
  }, bad)
  handle(CH.removeAccount, z.tuple([id, z.boolean()]), async ([accId, wipeSession]) => {
    const acc = store.get(accId)
    if (!acc) return err('conta inexistente')
    views.close(accId)
    const r = store.remove(accId)
    if (r.ok && wipeSession) await wipe(AccountStore.partitionOf(acc))
    return r
  }, bad)
  handle(CH.renameAccount, z.tuple([id, text(40)]), ([accId, n]) => store.rename(accId, n), bad)
  handle(CH.reorderAccounts, z.tuple([z.array(id).max(1000)]), ([ids]) => store.reorder(ids), bad)
  handle(CH.setCredentials, z.tuple([id, z.string().min(1).max(200), z.string().min(1).max(200)]), ([i, u, p]) => store.setCredentials(i, u, p), bad)
  handle(CH.hasCredentials, z.tuple([id]), ([i]) => store.hasCredentials(i), false)
  handle(CH.getLoginUsers, z.tuple([]), () => store.loginUsers(), {} as Record<string, string | null>)
  handle(CH.clearCredentials, z.tuple([id]), ([i]) => store.clearCredentials(i), bad)
  handle(CH.openView, z.tuple([id]), ([i]) => views.open(i), bad)
  handle(CH.closeView, z.tuple([id]), ([i]) => views.close(i), bad)
  handle(CH.reloadView, z.tuple([id, z.boolean().optional()]), ([i, hard]) => views.reload(i, hard ?? false), bad)
  handle(CH.markSleeping, z.tuple([id, z.number().finite()]), ([i, h]) => views.markSleeping(i, h), bad)
  handle(CH.wake, z.tuple([id]), ([i]) => views.wake(i), bad)
  handle(CH.setInjectionLevel, z.tuple([z.string().max(40), z.string().max(20)]), ([serverId, level]) => {
    const v = validateInjection(registry.get(serverId), level)
    if (!v.ok) return v
    store.setInjectionLevel(serverId, v.value)
    onInjectionChange()
    return ok()
  }, bad)
  handle(CH.getInjectionLevels, z.tuple([]), () => store.injectionLevels(), {} as Record<string, string>)
  handle(CH.setEco, z.tuple([z.union([id, z.literal('all')]), z.boolean()]), ([i, on]) => views.setEco(i, on), bad)
  // O caminho do arquivo vem de um diálogo do sistema aberto aqui no main; o renderer nunca escolhe caminho.
  handle(CH.exportData, z.tuple([]), async (): Promise<Result<string>> => {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'idle-grid-contas.json', filters: [{ name: 'JSON', extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return ok('')
    writeFileSync(r.filePath, JSON.stringify(buildExport(store.list(), store.gridCap), null, 2))
    return ok(r.filePath)
  }, bad as Result<string>)
  handle(CH.importData, z.tuple([]), async (): Promise<Result<{ added: number; skipped: string[] }>> => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] })
    const file = r.filePaths[0]
    if (r.canceled || !file) return ok({ added: 0, skipped: [] })
    let raw: unknown
    try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch { return err('não foi possível ler o arquivo') }
    const plan = planImport(raw, id => registry.get(id), store.list())
    if (!plan.ok) return plan
    for (const a of plan.value.accounts) store.add(a.serverId, a.nickname)
    if (plan.value.gridCap !== null) store.setGridCap(plan.value.gridCap)
    return ok({ added: plan.value.accounts.length, skipped: plan.value.skipped })
  }, bad as Result<{ added: number; skipped: string[] }>)
  handle(CH.getMetrics, z.tuple([]), () => {
    const procs = app.getAppMetrics()
    return { perAccount: collectMetrics(procs, views.pids()), app: summarizeApp(procs), eco: views.ecoIds() }
  }, { perAccount: {}, app: { memMB: 0, cpu: 0, gpuMemMB: 0, gpuCpu: 0, processes: 0 }, eco: [] } as MetricsSnapshot)
  handle(CH.addServer, z.tuple([z.object({
    name: text(60), url: text(300), maxAccounts: z.number().int().min(1).max(8),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), icon: z.string().trim().max(3).optional(),
  })]), ([input]) => registry.addUser(input), bad as Result<{ id: string }>)
  handle(CH.getServers, z.tuple([]), () => registry.list().map(s => ({ ...s, builtin: registry.builtinIds.has(s.id) })), [])
  handle(CH.getUsage, z.tuple([]), (): Usage => {
    const accounts = store.list()
    const servers: Usage['servers'] = {}
    for (const s of registry.list()) servers[s.id] = { used: accounts.filter(a => a.serverId === s.id).length, max: s.limits.maxAccounts }
    return { grid: { open: accounts.filter(a => a.open).length, cap: store.gridCap }, servers }
  }, { grid: { open: 0, cap: 0 }, servers: {} } as Usage)
  handle(CH.setGridCap, z.tuple([z.number()]), ([n]) => {
    const cap = clampGridCap(n)
    if (cap === null) return err('teto do grid deve ser um inteiro de 0 (ilimitado) a 1000')
    store.setGridCap(cap)
    return ok()
  }, bad)

  // Fire-and-forget (send), também validados e restritos à UI.
  const on = (channel: string, fn: (arg: unknown) => void) =>
    ipcMain.on(channel, (e, arg) => { if (e.sender === win.webContents) try { fn(arg) } catch { /* ignora */ } })
  on(CH.setLayout, a => {
    const p = z.record(id, rect).safeParse(a)
    if (p.success) views.setLayout(p.data)
  })
  on(CH.setFocus, a => { const p = id.nullable().safeParse(a); if (p.success) views.setFocus(p.data) })
  on(CH.setOverlayOpen, a => { const p = z.boolean().safeParse(a); if (p.success) views.setOverlayOpen(p.data) })
}
