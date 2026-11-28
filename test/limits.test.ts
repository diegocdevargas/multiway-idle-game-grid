import { describe, it, expect } from 'vitest'
import { canCreateAccount, canOpenView, clampGridCap } from '../src/main/limits'
import { manifestSchema } from '../src/shared/manifest.schema'
import type { Account } from '../src/shared/types'

const srv = (id: string, max: number) => manifestSchema.parse({
  schema: 1, id, name: id.toUpperCase(), origins: ['https://a.example.com'], startUrl: 'https://a.example.com/',
  limits: { maxAccounts: max }, injection: { default: 'none', max: 'none' },
})
const acc = (id: string, serverId: string, open = false): Account => ({ id, serverId, nickname: id, open })

describe('limite por servidor', () => {
  it('recusa a 2a conta do BR (limite 1), mesmo com a primeira fechada', () => {
    expect(canCreateAccount(srv('br', 1), [acc('a', 'br', false)]).ok).toBe(false)
  })
  it('aceita até o limite, e contas de outro servidor não contam', () => {
    const accounts = [acc('a', 'piw'), acc('b', 'piw'), acc('c', 'io')]
    expect(canCreateAccount(srv('piw', 4), accounts).ok).toBe(true)
    expect(canCreateAccount(srv('piw', 2), accounts).ok).toBe(false)
  })
  it('servidor desconhecido é erro', () => expect(canCreateAccount(undefined, []).ok).toBe(false))
})

describe('teto do grid', () => {
  it('recusa abrir quando o grid está cheio, só conta abertas', () => {
    const accounts = [acc('a', 'x', true), acc('b', 'x', true), acc('c', 'x', false)]
    expect(canOpenView(accounts, 'c', 2).ok).toBe(false)
    expect(canOpenView(accounts, 'c', 3).ok).toBe(true)
    expect(canOpenView(accounts, 'a', 2).ok).toBe(true)
  })
  it('teto 0 = ilimitado: abre sempre, mesmo com muitas abertas', () => {
    const many = Array.from({ length: 30 }, (_, i) => acc('a' + i, 'x', true)).concat([acc('novo', 'x', false)])
    expect(canOpenView(many, 'novo', 0).ok).toBe(true)
    expect(canOpenView(many, 'novo', 30).ok).toBe(false)
  })
  it('id inexistente é erro, não crash', () => expect(canOpenView([], 'zzz', 8).ok).toBe(false))
  it('gridCap aceita inteiro de 0 (ilimitado) a 1000', () => {
    expect([-1, 1001, 1.5, '3', null, NaN].map(clampGridCap)).toEqual([null, null, null, null, null, null])
    expect([0, 1, 8, 20, 1000].map(clampGridCap)).toEqual([0, 1, 8, 20, 1000])
    expect(clampGridCap(8)).toBe(8)
  })
})
