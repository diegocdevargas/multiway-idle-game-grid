import { describe, it, expect } from 'vitest'
import { buildFillScript, decideFill, validateInjection } from '../src/main/loginFill'
import { ServerRegistry } from '../src/main/serverRegistry'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'

const reg = new ServerRegistry(join(__dirname, '..', 'servers', 'builtin'), mkdtempSync(join(tmpdir(), 'ig-')))
const probe = { form: true, userEmpty: true, passEmpty: true }

describe('validateInjection', () => {
  it('aceita login no PIW, IO e BR', () => {
    for (const id of ['idleworld', 'pokeidleio', 'idlebr']) expect(validateInjection(reg.get(id), 'login').ok).toBe(true)
  })
  it('Sigma aceita só preencher login (max login), nunca ler rede', () => {
    expect(validateInjection(reg.get('sigma'), 'login').ok).toBe(true)
    expect(validateInjection(reg.get('sigma'), 'readonly').ok).toBe(false)
  })
  it('BR recusa assist (max readonly)', () => expect(validateInjection(reg.get('idlebr'), 'assist').ok).toBe(false))
  it('recusa nível inexistente e servidor desconhecido', () => {
    expect(validateInjection(reg.get('idleworld'), 'root').ok).toBe(false)
    expect(validateInjection(undefined, 'login').ok).toBe(false)
  })
})

describe('decideFill', () => {
  it('só preenche com nível login, credencial salva e formulário presente', () => {
    expect(decideFill('login', true, probe)).toBe(true)
    expect(decideFill('none', true, probe)).toBe(false)
    expect(decideFill('login', false, probe)).toBe(false)
    expect(decideFill('login', true, { ...probe, form: false })).toBe(false)
  })
  it('não preenche se os dois campos já têm valor', () => {
    expect(decideFill('login', true, { form: true, userEmpty: false, passEmpty: false })).toBe(false)
  })
})

describe('buildFillScript', () => {
  it('credencial com aspas e quebra de linha não escapa do literal', () => {
    const s = buildFillScript('#u', '#p', `a"b'c\n</script>`, '`${x}`')
    expect(() => new Function(s)).not.toThrow()
    expect(s).not.toContain('.click(')
    expect(s).not.toContain('submit')
  })
})
