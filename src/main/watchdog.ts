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
