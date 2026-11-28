import { describe, it, expect } from 'vitest'
import { accountStatus, totals } from '../src/shared/dashboard'
import type { Account } from '../src/shared/types'

const NOW = 1_000_000_000
const acc = (o: Partial<Account>): Account => ({ id: 'a', serverId: 's', nickname: 'n', open: false, ...o })

describe('accountStatus', () => {
  it('soneca com mais de 1h é ⏳; menos de 1h é ⚠️; vencida avisa', () => {
    expect(accountStatus(acc({ sleepUntil: NOW + 5 * 3_600_000 }), undefined, false, NOW).icon).toBe('⏳')
    expect(accountStatus(acc({ sleepUntil: NOW + 30 * 60_000 }), undefined, false, NOW).icon).toBe('⚠️')
    expect(accountStatus(acc({ sleepUntil: NOW - 1 }), undefined, false, NOW).label).toBe('soneca terminou')
  })
  it('travou/caída é vermelho, mesmo aberta', () => {
    expect(accountStatus(acc({ open: true }), 'crashed', false, NOW).tone).toBe('bad')
    expect(accountStatus(acc({ open: true }), 'failed', false, NOW).tone).toBe('bad')
  })
  it('fechada, aberta e Eco', () => {
    expect(accountStatus(acc({}), undefined, false, NOW).label).toBe('fechada')
    expect(accountStatus(acc({ open: true }), 'ready', false, NOW).label).toBe('aberta')
    expect(accountStatus(acc({ open: true }), 'ready', true, NOW).label).toBe('aberta (Eco)')
  })
})

describe('totals', () => {
  it('conta cada conta em um só grupo', () => {
    const list = [acc({ id: '1', open: true }), acc({ id: '2', sleepUntil: NOW + 1 }), acc({ id: '3', open: true }), acc({ id: '4' })]
    const t = totals(list, new Map([['3', 'crashed' as const]]), NOW)
    expect(t).toEqual({ open: 1, sleeping: 1, down: 1, total: 4 })
  })
})
