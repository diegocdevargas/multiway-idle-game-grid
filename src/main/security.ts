import { app, shell, type Session, type WebContents } from 'electron'
import { isAllowedUrl } from './origin'

const hardened = new WeakSet<Session>()

/** Sessões por partição NÃO herdam handlers da defaultSession: aplicar em cada uma. */
export function hardenSession(ses: Session): void {
  if (hardened.has(ses)) return
  hardened.add(ses)
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (e) => e.preventDefault())
}

export function installSessionHardening(): void {
  // cobre toda sessão criada depois (partições persist:*)
  // 'session-created' dispara também para a defaultSession; session só existe depois do ready
  app.on('session-created', hardenSession)
}

/** Trava navegação, redirect e popups de uma view de jogo à lista de origens. */
export function lockToOrigins(wc: WebContents, origins: string[]): void {
  const guard = (e: { preventDefault(): void }, url: string) => {
    if (!isAllowedUrl(origins, url)) {
      e.preventDefault()
      openExternalIfHttps(url)
    }
  }
  wc.on('will-navigate', guard)
  wc.on('will-redirect', guard)
  wc.setWindowOpenHandler(({ url }) => {
    openExternalIfHttps(url)
    return { action: 'deny' }
  })
}

function openExternalIfHttps(url: string): void {
  try { if (new URL(url).protocol === 'https:') void shell.openExternal(url) } catch { /* ignora */ }
}
