import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { manifestSchema, validateUserManifest, isSafeOrigin, type ServerManifest } from '../shared/manifest.schema'
import { err, ok, type Result } from '../shared/types'

export interface NewServerInput { name: string; url: string; maxAccounts: number; color?: string; icon?: string }

export class ServerRegistry {
  private servers = new Map<string, ServerManifest>()
  readonly builtinIds = new Set<string>()
  readonly warnings: string[] = []

  private userDir: string

  constructor(builtinDir: string, userDir: string) {
    this.userDir = userDir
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

  /** Adiciona um servidor do usuário em tempo de execução e grava o manifesto em userDir (sobrevive a reinícios). */
  addUser(input: NewServerInput): Result<{ id: string }> {
    const name = input.name.trim()
    if (!name) return err('informe o nome do servidor')
    let url = input.url.trim()
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url
    let u: URL
    try { u = new URL(url) } catch { return err('endereço inválido') }
    if (!isSafeOrigin(u.origin)) return err('o endereço deve ser https de um domínio (sem IP, localhost ou curinga)')
    const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'servidor'
    let id = slug
    for (let n = 2; this.servers.has(id); n++) id = `${slug}-${n}`
    const raw = {
      schema: 1, id, name: name.slice(0, 60),
      ...(input.color ? { color: input.color } : {}), ...(input.icon?.trim() ? { icon: input.icon.trim() } : {}),
      origins: [u.origin], startUrl: u.href,
      limits: { maxAccounts: input.maxAccounts, source: 'adicionado pelo usuário (regras não verificadas pelo app)' },
      offline: { kind: 'none' },
      injection: { default: 'none', max: 'login' },
      adapter: { type: 'generic' },
      login: { auto: true },
    }
    const v = validateUserManifest(raw, { staffPermissionConfirmed: false })
    if (!v.ok) return err(v.error)
    mkdirSync(this.userDir, { recursive: true })
    writeFileSync(join(this.userDir, `${id}.json`), JSON.stringify(raw, null, 2))
    this.servers.set(id, v.value)
    return ok({ id })
  }

  get(id: string): ServerManifest | undefined { return this.servers.get(id) }
  list(): ServerManifest[] { return [...this.servers.values()] }
}
