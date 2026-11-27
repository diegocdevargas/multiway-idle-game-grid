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
  it('credencial não aparece em texto puro no arquivo', async () => {
    const s = new AccountStore(dir, fakeBox()); const a = s.add('io', 'X')
    s.setCredentials(a.id, 'usuario', 'segredo123')
    const raw = (await import('node:fs')).readFileSync(join(dir, 'accounts.json'), 'utf8')
    expect(raw).not.toContain('segredo123')
  })
})
