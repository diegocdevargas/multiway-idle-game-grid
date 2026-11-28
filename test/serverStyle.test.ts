import { describe, it, expect } from 'vitest'
import { styleOf } from '../src/shared/serverStyle'
import { manifestSchema } from '../src/shared/manifest.schema'
import { ServerRegistry } from '../src/main/serverRegistry'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('styleOf', () => {
  it('usa cor e ícone do manifesto', () => expect(styleOf({ id: 'x', name: 'Xis', color: '#112233', icon: 'X!' })).toEqual({ color: '#112233', icon: 'X!' }))
  it('sem cor/ícone: deriva do id, de forma estável', () => {
    const a = styleOf({ id: 'meu-jogo', name: 'Meu Jogo' }), b = styleOf({ id: 'meu-jogo', name: 'Meu Jogo' })
    expect(a).toEqual(b); expect(a.icon).toBe('ME'); expect(a.color).toMatch(/^#[0-9a-f]{6}$/i)
  })
  it('cor inválida do manifesto é ignorada (nada de CSS vindo de manifesto)', () => {
    expect(styleOf({ id: 'x', name: 'X', color: 'red; background:url(//evil)' }).color).toMatch(/^#[0-9a-f]{6}$/i)
  })
})

describe('manifestos embutidos', () => {
  const reg = new ServerRegistry(join(__dirname, '..', 'servers', 'builtin'), mkdtempSync(join(tmpdir(), 'ig-')))
  it('cada servidor tem cor própria, distinta das outras', () => {
    const colors = reg.list().map(s => styleOf(s).color.toLowerCase())
    expect(new Set(colors).size).toBe(colors.length)
  })
  it('schema rejeita cor fora do formato #rrggbb', () => {
    const base = { schema: 1, id: 'z', name: 'Z', origins: ['https://z.example.com'], startUrl: 'https://z.example.com/', limits: { maxAccounts: 1 }, offline: { kind: 'none' }, injection: { max: 'none', default: 'none' } }
    expect(manifestSchema.safeParse({ ...base, color: '#abcdef' }).success).toBe(true)
    expect(manifestSchema.safeParse({ ...base, color: 'azul' }).success).toBe(false)
  })
})
