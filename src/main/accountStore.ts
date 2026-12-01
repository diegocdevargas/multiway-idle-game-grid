import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isPermutation } from '../shared/reorder'
import { DEFAULT_INJECTION, err, ok, type Account, type InjectionLevel, type Result } from '../shared/types'

/** Abstração do safeStorage (injetável para teste). */
export interface SecretBox {
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(blob: Buffer): string
}

interface Persisted { accounts: Omit<Account, 'open' | 'sleepUntil'>[]; creds: Record<string, string>; gridCap: number; sleeps: Record<string, number>; injection: Record<string, InjectionLevel>; order: string[] }

export class AccountStore {
  private data: Persisted
  private file: string
  private open = new Set<string>()

  constructor(dir: string, private box: SecretBox) {
    mkdirSync(dir, { recursive: true })
    this.file = join(dir, 'accounts.json')
    this.data = existsSync(this.file)
      ? { accounts: [], creds: {}, gridCap: 8, sleeps: {}, injection: {}, order: [], ...JSON.parse(readFileSync(this.file, 'utf8')) }
      : { accounts: [], creds: {}, gridCap: 8, sleeps: {}, injection: {}, order: [] }
  }

  private save(): void {
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.data, null, 2))
    renameSync(tmp, this.file)
  }

  /** Ordem escolhida pelo usuário (arrastar e soltar); contas fora da ordem vão para o fim, na ordem de criação. */
  private ordered(): Persisted['accounts'] {
    const pos = (id: string) => { const i = this.data.order.indexOf(id); return i < 0 ? Number.MAX_SAFE_INTEGER : i }
    return [...this.data.accounts].sort((x, y) => pos(x.id) - pos(y.id))
  }

  reorder(ids: string[]): Result {
    if (!isPermutation(ids, this.data.accounts.map(a => a.id))) return err('ordem inválida')
    this.data.order = [...ids]
    this.save()
    return ok()
  }

  list(): Account[] {
    return this.ordered().map(a => {
      const sleepUntil = this.data.sleeps[a.id]
      return { ...a, open: this.open.has(a.id), ...(sleepUntil ? { sleepUntil } : {}) }
    })
  }
  /** Padrão 'login' (preencher usuário e senha) para todos os servidores; o usuário pode desligar por servidor. */
  injectionLevel(serverId: string): InjectionLevel { return this.data.injection[serverId] ?? DEFAULT_INJECTION }
  injectionLevels(): Record<string, InjectionLevel> { return { ...this.data.injection } }
  setInjectionLevel(serverId: string, level: InjectionLevel): void { this.data.injection[serverId] = level; this.save() }
  sleeps(): Record<string, number> { return { ...this.data.sleeps } }
  setSleep(id: string, until: number | null): void {
    if (until === null) delete this.data.sleeps[id]; else this.data.sleeps[id] = until
    this.save()
  }
  get(id: string): Account | undefined { return this.list().find(a => a.id === id) }
  private userCache = new Map<string, string | null>() // evita decifrar tudo a cada refresh
  get gridCap(): number { return this.data.gridCap }
  setGridCap(n: number): void { this.data.gridCap = n; this.save() }
  setOpen(id: string, v: boolean): void { v ? this.open.add(id) : this.open.delete(id) }

  /** A partição nasce com a conta e não depende de slot. */
  static partitionOf(a: { serverId: string; id: string }): string { return `persist:${a.serverId}:${a.id}` }

  add(serverId: string, nickname: string): Account {
    const acc = { id: randomUUID(), serverId, nickname }
    this.data.accounts.push(acc)
    this.save()
    return { ...acc, open: false }
  }

  rename(id: string, nickname: string): Result {
    const a = this.data.accounts.find(x => x.id === id)
    if (!a) return err('conta inexistente')
    a.nickname = nickname
    this.save()
    return ok()
  }

  remove(id: string): Result {
    if (!this.data.accounts.some(a => a.id === id)) return err('conta inexistente')
    this.data.accounts = this.data.accounts.filter(a => a.id !== id)
    this.data.order = this.data.order.filter(x => x !== id)
    delete this.data.creds[id]
    this.userCache.delete(id)
    delete this.data.sleeps[id]
    this.open.delete(id)
    this.save()
    return ok()
  }

  setCredentials(id: string, user: string, pass: string): Result {
    if (!this.data.accounts.some(a => a.id === id)) return err('conta inexistente')
    if (!this.box.isAvailable()) return err('criptografia do sistema indisponível: senha não salva')
    if (!user || !pass) return err('usuário e senha não podem ser vazios') // nunca sobrescrever com vazio
    this.data.creds[id] = this.box.encrypt(JSON.stringify({ user, pass })).toString('base64')
    this.userCache.set(id, user)
    this.save()
    return ok()
  }

  hasCredentials(id: string): boolean { return id in this.data.creds }

  /** Usuário/e-mail de login de cada conta com credencial (null = existe mas não decifra). NUNCA devolve a senha. */
  loginUsers(): Record<string, string | null> {
    const out: Record<string, string | null> = {}
    for (const id of Object.keys(this.data.creds)) {
      if (!this.userCache.has(id)) {
        try { this.userCache.set(id, this.readCredentials(id)?.user ?? null) } catch { this.userCache.set(id, null) }
      }
      out[id] = this.userCache.get(id) ?? null
    }
    return out
  }

  clearCredentials(id: string): Result {
    if (!this.data.accounts.some(a => a.id === id)) return err('conta inexistente')
    delete this.data.creds[id]
    this.userCache.delete(id)
    this.save()
    return ok()
  }

  /** Só para o main (adaptadores M2). Nunca exposto por IPC. */
  readCredentials(id: string): { user: string; pass: string } | null {
    const blob = this.data.creds[id]
    if (!blob || !this.box.isAvailable()) return null
    return JSON.parse(this.box.decrypt(Buffer.from(blob, 'base64')))
  }
}
