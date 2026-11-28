import { describe, it, expect } from 'vitest'
import { endpointKey, shapeOf, shapeOfText } from '../src/main/shapes'

describe('shapeOf', () => {
  it('guarda tipos e nomes, nunca valores', () => {
    const s = JSON.stringify(shapeOf({ token: 'SEGREDO', email: 'a@b.c', gold: 123456, items: [{ id: 7, name: 'x' }], flag: true, n: null }))
    expect(s).not.toMatch(/SEGREDO|a@b\.c|123456/)
    expect(JSON.parse(s)).toEqual({ token: 'string', email: 'string', gold: 'number', items: [{ id: 'number', name: 'string' }], flag: 'boolean', n: 'null' })
  })
  it('limita profundidade e quantidade de chaves', () => {
    let deep: unknown = 1
    for (let i = 0; i < 20; i++) deep = { a: deep }
    expect(JSON.stringify(shapeOf(deep)).length).toBeLessThan(200)
    const wide = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`k${i}`, 1]))
    expect(Object.keys(shapeOf(wide) as object)).toHaveLength(40)
  })
  it('texto que não é JSON dá null', () => { expect(shapeOfText('<html>')).toBeNull() })
})

describe('endpointKey', () => {
  it('tira a query e normaliza ids', () => {
    expect(endpointKey('get', 'https://x.com/api/player/123/box?token=abc')).toBe('GET /api/player/:id/box')
    expect(endpointKey('POST', 'https://x.com/api/t/3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toBe('POST /api/t/:id')
  })
  it('url inválida dá null', () => { expect(endpointKey('GET', 'nao-e-url')).toBeNull() })
})
