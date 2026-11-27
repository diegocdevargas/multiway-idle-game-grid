import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { manifestSchema, validateUserManifest, type ServerManifest } from '../shared/manifest.schema'

export class ServerRegistry {
  private servers = new Map<string, ServerManifest>()
  readonly builtinIds = new Set<string>()
  readonly warnings: string[] = []

  constructor(builtinDir: string, userDir: string) {
    for (const m of this.readDir(builtinDir, raw => {
      const p = manifestSchema.safeParse(raw)
      return p.success ? { ok: true as const, value: p.data } : { ok: false as const, error: p.error.message }
    })) { this.servers.set(m.id, m); this.builtinIds.add(m.id) }

    // Servidor do usuário: nunca sobrescreve um embutido; sem confirmação da staff, teto 'login'.
    for (const m of this.readDir(userDir, raw => validateUserManifest(raw, { staffPermissionConfirmed: false }))) {
      if (this.servers.has(m.id)) { this.warnings.push(`manifesto de usuário ignorado: id "${m.id}" já existe`); continue }
      this.servers.set(m.id, m)
    }
  }

  private readDir(dir: string, parse: (raw: unknown) => { ok: true; value: ServerManifest } | { ok: false; error: string }): ServerManifest[] {
    if (!existsSync(dir)) return []
    const out: ServerManifest[] = []
    for (const f of readdirSync(dir).filter(n => n.endsWith('.json'))) {
      try {
        const r = parse(JSON.parse(readFileSync(join(dir, f), 'utf8')))
        if (r.ok) out.push(r.value); else this.warnings.push(`${f}: ${r.error}`)
      } catch (e) { this.warnings.push(`${f}: ${(e as Error).message}`) }
    }
    return out
  }

  get(id: string): ServerManifest | undefined { return this.servers.get(id) }
  list(): ServerManifest[] { return [...this.servers.values()] }
}
