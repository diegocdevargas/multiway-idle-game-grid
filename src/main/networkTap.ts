import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WebContents } from 'electron'
import type { ServerManifest } from '../shared/manifest.schema'
import type { AccountStore } from './accountStore'
import { atLeast } from './loginFill'
import { endpointKey, shapeOfText, type Shape } from './shapes'

interface Entry { count: number; status: number; shape: Shape | null; lastSeen: string }

/**
 * Nível 'readonly': observa as respostas de rede que a página JÁ recebe, pelo protocolo de depuração do Electron,
 * a partir do processo principal. Não injeta nenhum script na página e não envia nenhuma requisição.
 * Grava só a ESTRUTURA (nomes e tipos) em userData/fixtures/<servidor>.json, para escrever adaptadores.
 * Só olha requisições da própria origem do jogo e nunca guarda valores, query string, cookies nem cabeçalhos.
 */
export class NetworkTap {
  private tracked = new Map<WebContents, { serverId: string; srv: ServerManifest; on: boolean }>()
  private data = new Map<string, Map<string, Entry>>() // serverId -> endpoint -> entry
  private dirty = new Set<string>()
  private timer: NodeJS.Timeout | null = null

  constructor(private store: AccountStore, private dir: string, private onError: (msg: string) => void = () => {}) {
    mkdirSync(dir, { recursive: true })
  }

  attach(wc: WebContents, srv: ServerManifest): void {
    this.tracked.set(wc, { serverId: srv.id, srv, on: false })
    wc.once('destroyed', () => this.tracked.delete(wc))
    this.refresh()
  }

  /** Liga ou desliga conforme o nível atual do servidor. Chamar após mudar o nível. */
  refresh(): void {
    for (const [wc, t] of this.tracked) {
      if (wc.isDestroyed()) { this.tracked.delete(wc); continue }
      const want = atLeast(this.store.injectionLevel(t.serverId), 'readonly')
      if (want && !t.on) this.start(wc, t)
      else if (!want && t.on) this.stop(wc, t)
    }
  }

  private start(wc: WebContents, t: { srv: ServerManifest; on: boolean }): void {
    try {
      if (!wc.debugger.isAttached()) wc.debugger.attach('1.3')
      const reqs = new Map<string, { method: string; url: string }>()
      const inOrigin = (url: string) => { try { return t.srv.origins.includes(new URL(url).origin) } catch { return false } }
      const onMsg = (_e: unknown, method: string, p: any) => {
        if (method === 'Network.responseReceived' && (p.type === 'XHR' || p.type === 'Fetch') && inOrigin(p.response?.url)) {
          reqs.set(p.requestId, { method: p.response.requestMethod ?? 'GET', url: p.response.url })
        } else if (method === 'Network.loadingFinished' && reqs.has(p.requestId)) {
          const r = reqs.get(p.requestId)!; reqs.delete(p.requestId)
          void wc.debugger.sendCommand('Network.getResponseBody', { requestId: p.requestId })
            .then((b: { body: string; base64Encoded: boolean }) => { if (!b.base64Encoded) this.record(t.srv.id, r.method, r.url, 200, b.body) })
            .catch(() => { /* corpo indisponível */ })
        }
      }
      wc.debugger.on('message', onMsg)
      ;(t as { off?: () => void }).off = () => wc.debugger.removeListener('message', onMsg)
      void wc.debugger.sendCommand('Network.enable')
      t.on = true
    } catch (e) { this.onError('leitura de rede indisponível: ' + (e instanceof Error ? e.message : String(e))) }
  }

  private stop(wc: WebContents, t: { on: boolean }): void {
    try {
      ;(t as { off?: () => void }).off?.()
      if (wc.debugger.isAttached()) { void wc.debugger.sendCommand('Network.disable').catch(() => {}); wc.debugger.detach() }
    } catch { /* já destruída */ }
    t.on = false
  }

  record(serverId: string, method: string, url: string, status: number, body: string): void {
    const key = endpointKey(method, url)
    if (!key) return
    const shape = shapeOfText(body)
    if (shape === null) return // só JSON interessa
    const m = this.data.get(serverId) ?? new Map<string, Entry>()
    this.data.set(serverId, m)
    const prev = m.get(key)
    m.set(key, { count: (prev?.count ?? 0) + 1, status, shape, lastSeen: new Date().toISOString() })
    this.dirty.add(serverId)
    this.timer ??= setTimeout(() => { this.timer = null; this.flush() }, 5000)
  }

  flush(): void {
    for (const id of this.dirty) {
      try { writeFileSync(join(this.dir, `${id}.json`), JSON.stringify(Object.fromEntries(this.data.get(id) ?? []), null, 2)) } catch { /* disco */ }
    }
    this.dirty.clear()
  }
}
