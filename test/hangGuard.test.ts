import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHangGuard, HANG_GRACE_MS } from '../src/main/watchdog'

describe('createHangGuard', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('dispara após a carência sem responder', () => {
    const fn = vi.fn(); const g = createHangGuard(fn)
    g.unresponsive()
    vi.advanceTimersByTime(HANG_GRACE_MS - 1); expect(fn).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1); expect(fn).toHaveBeenCalledTimes(1)
  })
  it('responsive cancela', () => {
    const fn = vi.fn(); const g = createHangGuard(fn)
    g.unresponsive(); vi.advanceTimersByTime(10_000); g.responsive()
    vi.advanceTimersByTime(HANG_GRACE_MS * 2); expect(fn).not.toHaveBeenCalled()
  })
  it('unresponsive repetido não empilha timers', () => {
    const fn = vi.fn(); const g = createHangGuard(fn)
    g.unresponsive(); vi.advanceTimersByTime(20_000); g.unresponsive()
    vi.advanceTimersByTime(HANG_GRACE_MS); expect(fn).toHaveBeenCalledTimes(1)
  })
  it('dispose cancela, e uma nova trava depois de disparar conta de novo', () => {
    const fn = vi.fn(); const g = createHangGuard(fn)
    g.unresponsive(); g.dispose(); vi.advanceTimersByTime(HANG_GRACE_MS * 2); expect(fn).not.toHaveBeenCalled()
    g.unresponsive(); vi.advanceTimersByTime(HANG_GRACE_MS); g.unresponsive(); vi.advanceTimersByTime(HANG_GRACE_MS)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
