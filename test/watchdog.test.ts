import { describe, it, expect } from 'vitest'
import { nextDelay, isRealLoadFailure } from '../src/main/watchdog'

describe('watchdog', () => {
  it('backoff 10s, 30s, 2min e para na 4a falha', () => {
    expect([1, 2, 3, 4].map(nextDelay)).toEqual([10_000, 30_000, 120_000, null])
  })
  it('ignora ERR_ABORTED e subframes', () => {
    expect(isRealLoadFailure(-3, true)).toBe(false)
    expect(isRealLoadFailure(-105, false)).toBe(false)
    expect(isRealLoadFailure(-105, true)).toBe(true)
  })
})
