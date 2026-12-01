import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ServerRegistry } from '../src/main/serverRegistry'

const builtin = join(__dirname, '..', 'servers', 'builtin')
const emptyUser = () => mkdtempSync(join(tmpdir(), 'idle-grid-user-'))
const userManifest = (over: object) => ({
  schema: 1, id: 'meu', name: 'Meu', origins: ['https://jogo.example.com'], startUrl: 'https://jogo.example.com/',
  limits: { maxAccounts: 2 }, injection: { default: 'none', max: 'login' }, ...over,
})

describe('manifestos embutidos reais', () => {
  it('carregam sem avisos, com os limites fixos de cada servidor', () => {
    const r = new ServerRegistry(builtin, emptyUser())
    expect(r.warnings).toEqual([])
    const limits = Object.fromEntries(r.list().map(s => [s.id, s.limits.maxAccounts]))
    expect(limits).toEqual({ idleworld: 4, pokeidleio: 4, idlebr: 1, sigma: 2, pokelegacy: 4 })
  })
})

describe('manifestos do usuário', () => {
  it('não sobrescrevem um servidor embutido', () => {
    const dir = emptyUser()
    writeFileSync(join(dir, 'x.json'), JSON.stringify(userManifest({ id: 'idlebr', limits: { maxAccounts: 8 } })))
    const r = new ServerRegistry(builtin, dir)
    expect(r.get('idlebr')?.limits.maxAccounts).toBe(1)
    expect(r.warnings.length).toBe(1)
  })
  it('rejeitam injection.default acima de none', () => {
    const dir = emptyUser()
    writeFileSync(join(dir, 'x.json'), JSON.stringify(userManifest({ injection: { default: 'login', max: 'login' } })))
    expect(new ServerRegistry(builtin, dir).get('meu')).toBeUndefined()
  })
  it('aceitam um manifesto válido', () => {
    const dir = emptyUser()
    writeFileSync(join(dir, 'x.json'), JSON.stringify(userManifest({})))
    expect(new ServerRegistry(builtin, dir).get('meu')?.limits.maxAccounts).toBe(2)
  })
})

describe('adicionar servidor em tempo de execução', () => {
  it('grava o manifesto, aparece na lista e sobrevive a um novo registro', () => {
    const dir = emptyUser()
    const r = new ServerRegistry(builtin, dir)
    const add = r.addUser({ name: 'Meu Jogo Ação', url: 'jogo.example.com/play', maxAccounts: 3 })
    expect(add).toEqual({ ok: true, value: { id: 'meu-jogo-acao' } })
    const m = r.get('meu-jogo-acao')!
    expect(m.origins).toEqual(['https://jogo.example.com'])
    expect(m.startUrl).toBe('https://jogo.example.com/play')
    expect(m.limits.maxAccounts).toBe(3)
    expect(m.injection).toEqual({ default: 'none', max: 'login' })
    expect(new ServerRegistry(builtin, dir).get('meu-jogo-acao')?.name).toBe('Meu Jogo Ação')
  })
  it('recusa http, IP, localhost e endereço inválido', () => {
    const r = new ServerRegistry(builtin, emptyUser())
    for (const url of ['http://jogo.example.com', 'https://10.0.0.1/x', 'https://localhost/x', 'https://sem-ponto/x', 'https://a b.com'])
      expect(r.addUser({ name: 'X', url, maxAccounts: 1 }).ok).toBe(false)
    expect(r.list().length).toBe(5)
  })
  it('nome repetido ou igual a um embutido ganha sufixo e nunca sobrescreve', () => {
    const r = new ServerRegistry(builtin, emptyUser())
    expect(r.addUser({ name: 'Sigma', url: 'https://outro.example.com', maxAccounts: 2 })).toEqual({ ok: true, value: { id: 'sigma-2' } })
    expect(r.get('sigma')?.limits.maxAccounts).toBe(2)
    expect(r.builtinIds.has('sigma-2')).toBe(false)
  })
})
