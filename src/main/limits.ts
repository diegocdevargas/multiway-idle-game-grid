import { err, ok, type Account, type Result } from '../shared/types'
import type { ServerManifest } from '../shared/manifest.schema'

/** Limite do servidor conta CADASTRADAS (fechar a view não libera vaga). */
export function canCreateAccount(srv: ServerManifest | undefined, accounts: Account[]): Result {
  if (!srv) return err('servidor desconhecido')
  const used = accounts.filter(a => a.serverId === srv.id).length
  if (used >= srv.limits.maxAccounts)
    return err(`${srv.name}: limite de ${srv.limits.maxAccounts} conta(s) por pessoa`)
  return ok()
}

/** Teto do grid: 0 = ilimitado. Conta só contas ABERTAS. */
export const UNLIMITED_GRID = 0

export function canOpenView(accounts: Account[], id: string, gridCap: number): Result {
  const acc = accounts.find(a => a.id === id)
  if (!acc) return err('conta inexistente')
  if (acc.open) return ok()
  if (gridCap !== UNLIMITED_GRID && accounts.filter(a => a.open).length >= gridCap)
    return err(`Grid cheio (${gridCap}). Feche uma conta ou aumente o teto em Configurações`)
  return ok()
}

export const clampGridCap = (n: unknown): number | null =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1000 ? n : null
