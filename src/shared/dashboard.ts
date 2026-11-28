import type { Account, PaneState } from './types'

export type Tone = 'ok' | 'warn' | 'bad' | 'idle'
export interface Status { label: string; tone: Tone; icon: string }

const HOUR = 3_600_000

/** Estado de uma conta para o dashboard. Só usa o que o app SABE (sem adaptador de jogo): aberta, Eco, soneca, caída. */
export function accountStatus(a: Pick<Account, 'open' | 'sleepUntil'>, pane: PaneState | undefined, eco: boolean, now: number): Status {
  if (a.sleepUntil) {
    const left = a.sleepUntil - now
    if (left <= 0) return { label: 'soneca terminou', tone: 'warn', icon: '⚠️' }
    return { label: 'soneca', tone: left < HOUR ? 'warn' : 'idle', icon: left < HOUR ? '⚠️' : '⏳' }
  }
  if (pane === 'crashed' || pane === 'failed') return { label: pane === 'crashed' ? 'travou' : 'caída', tone: 'bad', icon: '🔴' }
  if (!a.open) return { label: 'fechada', tone: 'idle', icon: '·' }
  if (pane === 'loading') return { label: 'carregando', tone: 'idle', icon: '…' }
  return eco ? { label: 'aberta (Eco)', tone: 'ok', icon: '🌙' } : { label: 'aberta', tone: 'ok', icon: '●' }
}

export interface Totals { open: number; sleeping: number; down: number; total: number }

export function totals(accounts: Account[], panes: Map<string, PaneState>, now: number): Totals {
  const t: Totals = { open: 0, sleeping: 0, down: 0, total: accounts.length }
  for (const a of accounts) {
    const s = accountStatus(a, panes.get(a.id), false, now)
    if (a.sleepUntil) t.sleeping++
    else if (s.tone === 'bad') t.down++
    else if (a.open) t.open++
  }
  return t
}
