import { describe, it, expect } from 'vitest'
import { manifestSchema, validateUserManifest, isSafeOrigin } from '../src/shared/manifest.schema'

const base = {
  schema: 1, id: 'meu', name: 'Meu', origins: ['https://jogo.example.com'],
  startUrl: 'https://jogo.example.com/play', limits: { maxAccounts: 2 },
  injection: { default: 'none', max: 'login' },
}

describe('origens', () => {
  it.each(['http://a.com', 'https://*.a.com', 'https://127.0.0.1', 'https://localhost', 'https://a.com/x', 'https://a.com/', 'https://[::1]'])
    ('rejeita %s', o => expect(isSafeOrigin(o)).toBe(false))
  it('aceita https exato', () => expect(isSafeOrigin('https://poke.idleworld.online')).toBe(true))
})

describe('manifesto', () => {
  it('exige maxAccounts', () => {
    const { limits, ...rest } = base
    expect(manifestSchema.safeParse(rest).success).toBe(false)
  })
  it('exige startUrl dentro das origins', () => {
    expect(manifestSchema.safeParse({ ...base, startUrl: 'https://outro.com/' }).success).toBe(false)
  })
  it('servidor do usuário não começa acima de none', () => {
    const r = validateUserManifest({ ...base, injection: { default: 'login', max: 'login' } }, { staffPermissionConfirmed: false })
    expect(r.ok).toBe(false)
  })
  it('max acima de login exige confirmação da staff', () => {
    const m = { ...base, injection: { default: 'none', max: 'assist' } }
    expect(validateUserManifest(m, { staffPermissionConfirmed: false }).ok).toBe(false)
    expect(validateUserManifest(m, { staffPermissionConfirmed: true }).ok).toBe(true)
  })
})
