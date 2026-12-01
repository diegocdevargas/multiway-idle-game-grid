import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AccountStore, type SecretBox } from '../src/main/accountStore'

const box: SecretBox = { isAvailable: () => true, encrypt: s => Buffer.from(s), decrypt: b => b.toString() }

describe('nível de injeção por servidor', () => {
  it('começa em login para todos os servidores (preencher login ligado)', () => {
    const s = new AccountStore(mkdtempSync(join(tmpdir(), 'ig-')), box)
    expect(s.injectionLevel('idleworld')).toBe('login')
    expect(s.injectionLevel('qualquer-servidor-novo')).toBe('login')
  })
  it('persiste entre instâncias do store', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ig-'))
    new AccountStore(dir, box).setInjectionLevel('idleworld', 'login')
    const again = new AccountStore(dir, box)
    expect(again.injectionLevel('idleworld')).toBe('login')
    expect(again.injectionLevel('pokeidleio')).toBe('login')
  })
  it('desligar por servidor é lembrado e vale só para ele', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ig-'))
    new AccountStore(dir, box).setInjectionLevel('sigma', 'none')
    const again = new AccountStore(dir, box)
    expect(again.injectionLevel('sigma')).toBe('none')
    expect(again.injectionLevel('idleworld')).toBe('login')
  })
})
