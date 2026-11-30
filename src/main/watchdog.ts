/** Backoff do watchdog: 10 s, 30 s, 2 min; depois de 3 falhas seguidas, para e alerta. */
export const BACKOFF_MS = [10_000, 30_000, 120_000] as const

export function nextDelay(consecutiveFailures: number): number | null {
  return consecutiveFailures >= 1 && consecutiveFailures <= BACKOFF_MS.length
    ? BACKOFF_MS[consecutiveFailures - 1]!
    : null
}

/** did-fail-load só conta se for o frame principal e não for ERR_ABORTED (-3). */
export function isRealLoadFailure(errorCode: number, isMainFrame: boolean): boolean {
  return isMainFrame && errorCode !== -3
}

/** Aba ocupada não é aba morta: `unresponsive` só vira recriação se durar HANG_GRACE_MS sem um `responsive`. */
export const HANG_GRACE_MS = 45_000

export function createHangGuard(onHang: () => void, ms = HANG_GRACE_MS) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const clear = () => { if (timer) { clearTimeout(timer); timer = undefined } }
  return {
    unresponsive(): void { timer ??= setTimeout(() => { timer = undefined; onHang() }, ms) }, // repetido não empilha
    responsive: clear,
    dispose: clear,
  }
}
