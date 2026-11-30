import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AccountStore, type SecretBox } from '../src/main/accountStore'

const fakeBox = (available = true): SecretBox => ({
  isAvailable: () => available,
  encrypt: s => Buffer.from('enc:' + s),
  decrypt: b => b.toString().slice(4),
})
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'idle-grid-')) })

describe('AccountStore', () => {
  it('partição usa uuid, não slot, e sobrevive à reordenação', () => {
    const s = new AccountStore(dir, fakeBox())
    const a = s.add('piw', 'A'); const b = s.add('piw', 'B')
    s.remove(a.id)
    expect(AccountStore.partitionOf(b)).toBe(`persist:piw:${b.id}`)
  })
  it('persiste em disco', () => {
    new AccountStore(dir, fakeBox()).add('io', 'X')
    expect(new AccountStore(dir, fakeBox()).list()).toHaveLength(1)
  })
  it('sem safeStorage não salva senha', () => {
    const s = new AccountStore(dir, fakeBox(false)); const a = s.add('io', 'X')
    expect(s.setCredentials(a.id, 'u', 'p').ok).toBe(false)
    expect(s.hasCredentials(a.id)).toBe(false)
  })
  it('nunca sobrescreve credencial salva com vazio', () => {
    const s = new AccountStore(dir, fakeBox()); const a = s.add('io', 'X')
    s.setCredentials(a.id, 'u', 'p')
    expect(s.setCredentials(a.id, '', '').ok).toBe(false)
    expect(s.readCredentials(a.id)).toEqual({ user: 'u', pass: 'p' })
  })
  it('loginUsers devolve só o usuário/e-mail (nunca a senha) e acompanha salvar/apagar/remover', () => {
    const s = new AccountStore(dir, fakeBox()); const a = s.add('io', 'X'); const b = s.add('io', 'Y')
    expect(s.loginUsers()).toEqual({})
    s.setCredentials(a.id, 'a@b.com', 'segredo123')
    expect(s.loginUsers()).toEqual({ [a.id]: 'a@b.com' })
    expect(JSON.stringify(s.loginUsers())).not.toContain('segredo123')
    s.setCredentials(a.id, 'novo@b.com', 'x'); expect(s.loginUsers()[a.id]).toBe('novo@b.com')
    s.clearCredentials(a.id); expect(s.loginUsers()).toEqual({})
    s.setCredentials(b.id, 'y@b.com', 'p'); s.remove(b.id); expect(s.loginUsers()).toEqual({})
    // reabre do disco: decifra uma vez e guarda
    s.setCredentials(a.id, 'a@b.com', 'p')
    expect(new AccountStore(dir, fakeBox()).loginUsers()).toEqual({ [a.id]: 'a@b.com' })
  })
  it('credencial não aparece em texto puro no arquivo', async () => {
    const s = new AccountStore(dir, fakeBox()); const a = s.add('io', 'X')
    s.setCredentials(a.id, 'usuario', 'segredo123')
    const raw = (await import('node:fs')).readFileSync(join(dir, 'accounts.json'), 'utf8')
    expect(raw).not.toContain('segredo123')
  })
})
