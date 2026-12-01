import type { Account, PaneState, Rect, Result } from './types'
import type { ServerManifest } from './manifest.schema'

export const CH = {
  listAccounts: 'grid:listAccounts', addAccount: 'grid:addAccount', removeAccount: 'grid:removeAccount',
  renameAccount: 'grid:renameAccount', setCredentials: 'grid:setCredentials', hasCredentials: 'grid:hasCredentials', getLoginUsers: 'grid:getLoginUsers',
  clearCredentials: 'grid:clearCredentials', openView: 'grid:openView', closeView: 'grid:closeView',
  reloadView: 'grid:reloadView', setLayout: 'grid:setLayout', setFocus: 'grid:setFocus',
  setOverlayOpen: 'grid:setOverlayOpen', getServers: 'grid:getServers', addServer: 'grid:addServer', getUsage: 'grid:getUsage',
  setGridCap: 'grid:setGridCap', setEco: 'grid:setEco', setInjectionLevel: 'grid:setInjectionLevel', getInjectionLevels: 'grid:getInjectionLevels', markSleeping: 'grid:markSleeping', wake: 'grid:wake', getMetrics: 'grid:getMetrics', paneState: 'grid:paneState', reorderAccounts: 'grid:reorderAccounts', fullscreen: 'grid:fullscreen', zoomToggle: 'grid:zoomToggle', exportData: 'grid:exportData', importData: 'grid:importData',
} as const

export interface Usage {
  grid: { open: number; cap: number }
  servers: Record<string, { used: number; max: number }>
}

export interface MetricsSnapshot {
  perAccount: Record<string, { memMB: number; cpu: number }>
  app: { memMB: number; cpu: number; gpuMemMB: number; gpuCpu: number; processes: number }
  eco: string[]
}

/** O renderer nunca recebe senha: só hasCredentials. */
export interface GridAPI {
  listAccounts(): Promise<Account[]>
  addAccount(serverId: string, nickname: string): Promise<Result<Account>>
  removeAccount(id: string, wipeSession: boolean): Promise<Result>
  renameAccount(id: string, nickname: string): Promise<Result>
  /** Nova ordem das contas (permutação exata dos ids). Também define a ordem no grid. */
  reorderAccounts(ids: string[]): Promise<Result>
  setCredentials(id: string, user: string, pass: string): Promise<Result>
  hasCredentials(id: string): Promise<boolean>
  /** id -> usuário/e-mail salvo (null = não decifra). Só ids com credencial; nunca a senha. */
  getLoginUsers(): Promise<Record<string, string | null>>
  clearCredentials(id: string): Promise<Result>
  openView(id: string): Promise<Result>
  closeView(id: string): Promise<Result>
  reloadView(id: string, hard?: boolean): Promise<Result>
  setLayout(rects: Record<string, Rect>): void
  setFocus(id: string | null): void
  setOverlayOpen(open: boolean): void
  getServers(): Promise<(ServerManifest & { builtin: boolean })[]>
  /** Adiciona um servidor do usuário (https; o preenchimento de login começa desligado). */
  addServer(input: { name: string; url: string; maxAccounts: number; color?: string; icon?: string }): Promise<Result<{ id: string }>>
  getUsage(): Promise<Usage>
  setGridCap(n: number): Promise<Result>
  setEco(id: string | 'all', on: boolean): Promise<Result>
  setInjectionLevel(serverId: string, level: string): Promise<Result>
  getInjectionLevels(): Promise<Record<string, string>>
  markSleeping(id: string, hours: number): Promise<Result>
  wake(id: string): Promise<Result>
  exportData(): Promise<Result<string>>
  importData(): Promise<Result<{ added: number; skipped: string[] }>>
  getMetrics(): Promise<MetricsSnapshot>
  /** Tela cheia da janela (F11): a UI esconde a lateral. */
  onFullscreen(cb: (on: boolean) => void): () => void
  /** Atalho do menu: alterna a ampliação da conta que tem o foco (null = nenhuma view focada). */
  onZoomToggle(cb: (focusedId: string | null) => void): () => void
  onPaneState(cb: (id: string, s: PaneState) => void): () => void
}
