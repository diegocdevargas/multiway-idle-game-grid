import type { ServerManifest } from '../shared/manifest.schema'
import { err, ok, type Result } from '../shared/types'

export const WARN_LEAD_MS = 5 * 60_000
export const WAR_LEAD_MS = 10 * 60_000
export const WAR_HOUR_UTC = 22
const HOUR = 3_600_000

/** Servidor sem offline (IO) nunca dorme: fechar a view para o progresso. */
export function validateSleep(srv: ServerManifest | undefined, hours: unknown): Result<number> {
  if (!srv) return err('servidor desconhecido')
  if (srv.offline?.kind !== 'sleep') return err(`${srv.name} não tem modo offline: fechar a view para o progresso`)
  const max = Math.max(srv.offline.hoursVip ?? 0, srv.offline.hoursFree ?? 0) || 48 // duração não verificada: teto de 48 h
  if (typeof hours !== 'number' || !Number.isFinite(hours) || hours <= 0 || hours > max)
    return err(`duração inválida: informe de 0 a ${max} horas`)
  return ok(Math.round(hours * HOUR))
}

export interface SleepNotice { id: string; kind: 'ending' | 'ended' }

/** Avisos devidos agora. `notified` evita repetir; chave "<id>:<kind>:<until>". */
export function dueNotices(sleeps: Record<string, number>, now: number, notified: Set<string>): SleepNotice[] {
  const out: SleepNotice[] = []
  for (const [id, until] of Object.entries(sleeps)) {
    const kind = now >= until ? 'ended' : now >= until - WARN_LEAD_MS ? 'ending' : null
    if (!kind) continue
    const key = `${id}:${kind}:${until}`
    if (notified.has(key)) continue
    notified.add(key)
    out.push({ id, kind })
  }
  return out
}

/** Próxima guerra de guilda do IO: 22h UTC todo dia. */
export function nextWarAt(now: number): number {
  const d = new Date(now)
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), WAR_HOUR_UTC)
  return t > now ? t : t + 24 * HOUR
}

/** true uma vez por ocorrência, na janela [guerra - 10 min, guerra). */
export function warAlertDue(now: number, lastAlertedFor: number | null): number | null {
  const war = nextWarAt(now)
  return war - now <= WAR_LEAD_MS && war !== lastAlertedFor ? war : null
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'terminou'
  const m = Math.ceil(ms / 60_000)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}min` : `${m}min`
}
