import { describe, it, expect } from 'vitest'
import { buildExport, planImport } from '../src/main/portable'
import { manifestSchema } from '../src/shared/manifest.schema'
import type { Account } from '../src/shared/types'

const mk = (id: string, max: number) => manifestSchema.parse({
  schema: 1, id, name: id.toUpperCase(), origins: [`https://${id}.example.com`], startUrl: `https://${id}.example.com/`,
  limits: { maxAccounts: max }, offline: { kind: 'none' }, injection: { max: 'none', default: 'none' },
})
const servers = { br: mk('br', 1), piw: mk('piw', 4), sigma: mk('sigma', 2) }
const server = (id: string) => (servers as Record<string, ReturnType<typeof mk>>)[id]
const acc = (serverId: string, n: string): Account => ({ id: n, serverId, nickname: n, open: false })
const file = (accounts: unknown[], extra: object = {}) => ({ format: 'idle-grid-export', version: 1, accounts, ...extra })

describe('exportação', () => {
  it('não leva id, senha nem partição', () => {
    const out = JSON.stringify(buildExport([{ ...acc('piw', 'A'), id: 'segredo-uuid' }], 4))
    expect(out).not.toContain('segredo-uuid')
    expect(out).not.toMatch(/pass|cred|partition/i)
  })
})

describe('importação respeita os mesmos limites da UI', () => {
  it('3 contas BR: aceita 1 e recusa 2 (limite 1)', () => {
    const r = planImport(file([1, 2, 3].map(i => ({ serverId: 'br', nickname: `B${i}` }))), server, [])
    expect(r.ok && r.value.accounts).toHaveLength(1)
    expect(r.ok && r.value.skipped).toHaveLength(2)
  })
  it('conta as que já existem', () => {
    const r = planImport(file([{ serverId: 'sigma', nickname: 'S3' }]), server, [acc('sigma', 'a'), acc('sigma', 'b')])
    expect(r.ok && r.value.accounts).toHaveLength(0)
    expect(r.ok && r.value.skipped).toHaveLength(1)
  })
  it('servidor desconhecido é recusado', () => {
    const r = planImport(file([{ serverId: 'evil', nickname: 'X' }]), server, [])
    expect(r.ok && r.value.accounts).toHaveLength(0)
    expect(r.ok && r.value.skipped[0]).toMatch(/desconhecido/)
  })
  it('teto do grid fora de 1..8 é ignorado', () => {
    const r = planImport(file([], { gridCap: 20 }), server, [])
    expect(r.ok && r.value.gridCap).toBeNull()
    expect(planImport(file([], { gridCap: 5 }), server, []).ok && (planImport(file([], { gridCap: 5 }), server, []) as { value: { gridCap: number } }).value.gridCap).toBe(5)
  })
  it('nível de injeção e credenciais no arquivo são ignorados', () => {
    const r = planImport(file([{ serverId: 'sigma', nickname: 'S', pass: 'x', creds: 'y' }], { injection: { sigma: 'login' } }), server, [])
    expect(r.ok && JSON.stringify(r.value)).not.toMatch(/login|pass|creds/)
  })
  it('lixo e versão errada são recusados', () => {
    expect(planImport(null, server, []).ok).toBe(false)
    expect(planImport({ format: 'idle-grid-export', version: 2, accounts: [] }, server, []).ok).toBe(false)
    expect(planImport(file(Array.from({ length: 51 }, () => ({ serverId: 'piw', nickname: 'x' }))), server, []).ok).toBe(false)
  })
})
