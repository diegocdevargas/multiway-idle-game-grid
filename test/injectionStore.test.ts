import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AccountStore, type SecretBox } from '../src/main/accountStore'

const box: SecretBox = { isAvailable: () => true, encrypt: s => Buffer.from(s), decrypt: b => b.toString() }

describe('nível de injeção por servidor', () => {
  it('começa em none (preencher login é opt-in)', () => {
    expect(new AccountStore(mkdtempSync(join(tmpdir(), 'ig-')), box).injectionLevel('idleworld')).toBe('none')
  })
  it('persiste entre instâncias do store', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ig-'))
    new AccountStore(dir, box).setInjectionLevel('idleworld', 'login')
    const again = new AccountStore(dir, box)
    expect(again.injectionLevel('idleworld')).toBe('login')
    expect(again.injectionLevel('pokeidleio')).toBe('none')
  })
})
