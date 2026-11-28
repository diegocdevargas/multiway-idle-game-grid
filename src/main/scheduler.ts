import { Notification } from 'electron'
import type { AccountStore } from './accountStore'
import { dueNotices, warAlertDue } from './sleepTracker'

const notify = (title: string, body: string) => { if (Notification.isSupported()) new Notification({ title, body }).show() }

/** Relógio de 30 s: avisos de soneca (5 min antes e no fim) e guerra de guilda do IO (10 min antes). */
export function startScheduler(store: AccountStore, now: () => number = Date.now): () => void {
  const notified = new Set<string>()
  let lastWar: number | null = null

  const tick = () => {
    const t = now()
    for (const n of dueNotices(store.sleeps(), t, notified)) {
      const acc = store.get(n.id)
      if (!acc) continue
      notify('idle-grid', n.kind === 'ending'
        ? `A soneca de "${acc.nickname}" acaba em menos de 5 minutos.`
        : `A soneca de "${acc.nickname}" terminou.`)
    }
    if (store.list().some(a => a.serverId === 'pokeidleio')) {
      const war = warAlertDue(t, lastWar)
      if (war !== null) { lastWar = war; notify('idle-grid', 'Guerra de guilda do Poke Idle IO em menos de 10 minutos (22h UTC).') }
    }
  }
  tick()
  const timer = setInterval(tick, 30_000)
  return () => clearInterval(timer)
}
