import { describe, it, expect } from 'vitest'
import { dueNotices, formatRemaining, nextWarAt, validateSleep, warAlertDue } from '../src/main/sleepTracker'
import { manifestSchema } from '../src/shared/manifest.schema'

const srv = (offline: object) => manifestSchema.parse({
  schema: 1, id: 'x', name: 'X', origins: ['https://a.example.com'], startUrl: 'https://a.example.com/',
  limits: { maxAccounts: 1 }, injection: { default: 'none', max: 'none' }, offline,
})

describe('validateSleep', () => {
  it('IO (sem offline) recusa soneca', () => expect(validateSleep(srv({ kind: 'none' }), 6).ok).toBe(false))
  it('BR aceita até 12 h (VIP) e converte para ms', () => {
    const s = srv({ kind: 'sleep', hoursFree: 6, hoursVip: 12 })
    expect(validateSleep(s, 6)).toEqual({ ok: true, value: 6 * 3_600_000 })
    expect(validateSleep(s, 13).ok).toBe(false)
  })
  it.each([0, -1, NaN, '6', null])('rejeita duração %s', h => expect(validateSleep(srv({ kind: 'sleep' }), h).ok).toBe(false))
  it('duração desconhecida usa teto de 48 h', () => {
    expect(validateSleep(srv({ kind: 'sleep' }), 48).ok).toBe(true)
    expect(validateSleep(srv({ kind: 'sleep' }), 49).ok).toBe(false)
  })
})

describe('dueNotices', () => {
  const until = 1_000_000_000
  it('avisa 5 min antes, uma única vez', () => {
    const n = new Set<string>()
    expect(dueNotices({ a: until }, until - 4 * 60_000, n)).toEqual([{ id: 'a', kind: 'ending' }])
    expect(dueNotices({ a: until }, until - 3 * 60_000, n)).toEqual([])
  })
  it('não avisa antes da janela e avisa o fim', () => {
    const n = new Set<string>()
    expect(dueNotices({ a: until }, until - 10 * 60_000, n)).toEqual([])
    expect(dueNotices({ a: until }, until + 1, n)).toEqual([{ id: 'a', kind: 'ended' }])
  })
})

describe('guerra do IO (22h UTC)', () => {
  const day = Date.UTC(2026, 10, 27)
  it('próxima guerra é hoje 22h ou amanhã', () => {
    expect(nextWarAt(day + 10 * 3_600_000)).toBe(day + 22 * 3_600_000)
    expect(nextWarAt(day + 23 * 3_600_000)).toBe(day + 46 * 3_600_000)
  })
  it('alerta nos 10 min anteriores, uma vez', () => {
    const war = day + 22 * 3_600_000
    expect(warAlertDue(war - 11 * 60_000, null)).toBeNull()
    expect(warAlertDue(war - 9 * 60_000, null)).toBe(war)
    expect(warAlertDue(war - 5 * 60_000, war)).toBeNull()
  })
})

describe('formatRemaining', () => {
  it('formata', () => {
    expect(formatRemaining(90 * 60_000)).toBe('1h 30min')
    expect(formatRemaining(5 * 60_000)).toBe('5min')
    expect(formatRemaining(0)).toBe('terminou')
  })
})
