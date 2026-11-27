import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ServerRegistry } from '../src/main/serverRegistry'

const builtin = join(__dirname, '..', 'servers', 'builtin')
const emptyUser = () => mkdtempSync(join(tmpdir(), 'idle-grid-user-'))
const userManifest = (over: object) => ({
  schema: 1, id: 'meu', name: 'Meu', origins: ['https://jogo.example.com'], startUrl: 'https://jogo.example.com/',
  limits: { maxAccounts: 2 }, injection: { default: 'none', max: 'login' }, ...over,
})

describe('manifestos embutidos reais', () => {
  it('carregam sem avisos, com os limites fixos de cada servidor', () => {
    const r = new ServerRegistry(builtin, emptyUser())
    expect(r.warnings).toEqual([])
    const limits = Object.fromEntries(r.list().map(s => [s.id, s.limits.maxAccounts]))
    expect(limits).toEqual({ idleworld: 4, pokeidleio: 4, idlebr: 1, sigma: 2 })
  })
})

describe('manifestos do usuário', () => {
  it('não sobrescrevem um servidor embutido', () => {
    const dir = emptyUser()
    writeFileSync(join(dir, 'x.json'), JSON.stringify(userManifest({ id: 'idlebr', limits: { maxAccounts: 8 } })))
    const r = new ServerRegistry(builtin, dir)
    expect(r.get('idlebr')?.limits.maxAccounts).toBe(1)
    expect(r.warnings.length).toBe(1)
  })
  it('rejeitam injection.default acima de none', () => {
    const dir = emptyUser()
    writeFileSync(join(dir, 'x.json'), JSON.stringify(userManifest({ injection: { default: 'login', max: 'login' } })))
    expect(new ServerRegistry(builtin, dir).get('meu')).toBeUndefined()
  })
  it('aceitam um manifesto válido', () => {
    const dir = emptyUser()
    writeFileSync(join(dir, 'x.json'), JSON.stringify(userManifest({})))
    expect(new ServerRegistry(builtin, dir).get('meu')?.limits.maxAccounts).toBe(2)
  })
})
