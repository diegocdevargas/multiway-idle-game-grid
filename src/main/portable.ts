import { z } from 'zod'
import { err, ok, type Account, type Result } from '../shared/types'
import type { ServerManifest } from '../shared/manifest.schema'
import { canCreateAccount, clampGridCap } from './limits'

/**
 * Exportar/importar a lista de contas. O arquivo NUNCA leva senha, id nem partição (sessão):
 * quem importa recebe contas novas, com partição nova, e precisa logar de novo.
 * Também não leva o nível de injeção: ligar script é sempre uma escolha explícita, na tela.
 */
export const EXPORT_FORMAT = 'idle-grid-export'
const MAX_ACCOUNTS = 50

const fileSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(1),
  gridCap: z.number().optional(),
  accounts: z.array(z.object({ serverId: z.string().max(40), nickname: z.string().trim().min(1).max(40) })).max(MAX_ACCOUNTS),
})

export interface ExportFile { format: typeof EXPORT_FORMAT; version: 1; gridCap: number; accounts: { serverId: string; nickname: string }[] }

export function buildExport(accounts: Account[], gridCap: number): ExportFile {
  return { format: EXPORT_FORMAT, version: 1, gridCap, accounts: accounts.map(a => ({ serverId: a.serverId, nickname: a.nickname })) }
}

export interface ImportPlan { accounts: { serverId: string; nickname: string }[]; gridCap: number | null; skipped: string[] }

/** Passa cada conta pelas mesmas regras da UI (servidor conhecido + limite por servidor). Nada é gravado aqui. */
export function planImport(raw: unknown, server: (id: string) => ServerManifest | undefined, existing: Account[]): Result<ImportPlan> {
  const p = fileSchema.safeParse(raw)
  if (!p.success) return err('arquivo inválido (não é uma exportação do idle-grid)')
  const accepted: ImportPlan['accounts'] = []
  const skipped: string[] = []
  // Simula o cadastro: cada conta aceita já conta para o limite da próxima.
  const sim: Account[] = [...existing]
  for (const a of p.data.accounts) {
    const gate = canCreateAccount(server(a.serverId), sim)
    if (!gate.ok) { skipped.push(`${a.nickname} (${a.serverId}): ${gate.error}`); continue }
    accepted.push(a)
    sim.push({ id: `import-${accepted.length}`, serverId: a.serverId, nickname: a.nickname, open: false })
  }
  return ok({ accounts: accepted, gridCap: clampGridCap(p.data.gridCap), skipped })
}
