import type { WebContents } from 'electron'
import type { ServerManifest } from '../shared/manifest.schema'
import type { AccountStore } from './accountStore'
import { atLeast, buildFillScript, buildProbeScript, decideFill, selectorsOf, type Probe } from './loginFill'

const WORLD_ID = 1001 // mundo isolado fixo: o JS da página não enxerga nossas variáveis
const POLL_MS = 500
const MAX_TRIES = 24 // ~12 s: SPAs (IO) montam o formulário depois do load

/**
 * Nível 1 (declarativo). Preenche usuário e senha quando o nível do servidor é >= 'login'.
 * NUNCA envia o formulário e NUNCA toca no captcha: quem resolve o Turnstile e clica em Entrar é o usuário.
 * Só descriptografa a credencial na hora de preencher e nunca registra o script nem os valores.
 */
export class LoginFiller {
  constructor(private store: AccountStore, private notify: (title: string, body: string) => void) {}

  attach(wc: WebContents, accountId: string, srv: ServerManifest): void {
    if (!srv.login) return
    const loginPath = srv.login.loginPath
    const [userSel, passSel] = selectorsOf(srv.login)
    let run = 0
    let alerted = false
    let wasLoggedIn = false
    let busy = false // rajada em andamento

    const start = (maxTries = MAX_TRIES) => {
      const mine = ++run
      busy = true
      let tries = 0
      let sawLogin = false

      const tick = async () => {
        if (mine !== run || wc.isDestroyed()) return
        const level = this.store.injectionLevel(srv.id)
        let probe: Probe | null = null
        try {
          if (atLeast(level, 'login')) {
            probe = await wc.executeJavaScriptInIsolatedWorld(WORLD_ID, [{ code: buildProbeScript(userSel, passSel) }]) as Probe
          }
        } catch { /* página trocando; tenta de novo */ }

        let urlIsLogin = false
        try { urlIsLogin = !!loginPath && new URL(wc.getURL()).pathname === loginPath } catch { /* ignora */ }
        const onLogin = !!probe?.form || urlIsLogin
        if (onLogin) sawLogin = true
        // Só avisa quando a sessão CAIU (já esteve dentro do jogo); abrir a conta na tela de login é esperado.
        if (onLogin && wasLoggedIn && !alerted) {
          alerted = true
          const nick = this.store.get(accountId)?.nickname ?? accountId
          this.notify('idle-grid', `A conta "${nick}" está na tela de login.`)
        }

        if (probe && decideFill(level, this.store.hasCredentials(accountId), probe)) {
          const creds = this.store.readCredentials(accountId)
          if (creds) {
            try {
              await wc.executeJavaScriptInIsolatedWorld(WORLD_ID, [{ code: buildFillScript(userSel, passSel, creds.user, creds.pass) }])
            } catch { /* tenta de novo */ }
            if (mine === run) busy = false
            return // preencheu uma vez nesta carga
          }
        }
        if (++tries < maxTries) setTimeout(() => void tick(), POLL_MS)
        else {
          if (mine === run) busy = false
          if (!sawLogin) { alerted = false; wasLoggedIn = true } // dentro do jogo: o próximo retorno ao login avisa
        }
      }
      void tick()
    }

    wc.on('did-finish-load', () => start())
    // SPA navega muito: ignora se já há rajada em andamento (ela já vai sondar o novo estado)
    wc.on('did-navigate-in-page', () => { if (!busy) start() })

    // Sem evento (ex.: IO derruba a sessão re-renderizando o formulário na mesma URL): checagem de 30 s,
    // só com o nível >= login, porque roda um script de leitura na página.
    // Um único probe (sem rajada) e fase aleatória por view, para as views não sondarem todas juntas.
    let periodic: ReturnType<typeof setInterval> | undefined
    const phase = setTimeout(() => {
      periodic = setInterval(() => {
        if (wc.isDestroyed()) { clearInterval(periodic); return }
        if (!busy && atLeast(this.store.injectionLevel(srv.id), 'login')) start(1)
      }, 30_000)
    }, Math.random() * 30_000)
    wc.once('destroyed', () => { clearTimeout(phase); if (periodic) clearInterval(periodic) })
  }
}
