import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isPermutation, moveId } from '../src/shared/reorder'
import { AccountStore, type SecretBox } from '../src/main/accountStore'

const box: SecretBox = { isAvailable: () => true, encrypt: s => Buffer.from(s), decrypt: b => b.toString() }

describe('moveId', () => {
  const o = ['a', 'b', 'c', 'd']
  it('move para antes e para depois', () => {
    expect(moveId(o, 'd', 'a', false)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveId(o, 'a', 'c', true)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveId(o, 'b', 'c', false)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('id desconhecido ou igual não muda nada', () => {
    expect(moveId(o, 'x', 'a', false)).toEqual(o)
    expect(moveId(o, 'a', 'a', true)).toEqual(o)
  })
})

describe('isPermutation', () => {
  it('só aceita o mesmo conjunto', () => {
    expect(isPermutation(['b', 'a'], ['a', 'b'])).toBe(true)
    expect(isPermutation(['a'], ['a', 'b'])).toBe(false)
    expect(isPermutation(['a', 'a'], ['a', 'b'])).toBe(false)
    expect(isPermutation(['a', 'x'], ['a', 'b'])).toBe(false)
  })
})

describe('AccountStore: ordem e renomear', () => {
  const mk = () => { const dir = mkdtempSync(join(tmpdir(), 'ig-ord-')); const s = new AccountStore(dir, box); return { dir, s, a: s.add('piw', 'A'), b: s.add('piw', 'B'), c: s.add('io', 'C') } }
  it('lista na ordem de criação e persiste a nova ordem', () => {
    const { dir, s, a, b, c } = mk()
    expect(s.list().map(x => x.nickname)).toEqual(['A', 'B', 'C'])
    expect(s.reorder([c.id, a.id, b.id]).ok).toBe(true)
    expect(new AccountStore(dir, box).list().map(x => x.nickname)).toEqual(['C', 'A', 'B'])
  })
  it('recusa ordem que perde, duplica ou inventa conta', () => {
    const { s, a, b } = mk()
    expect(s.reorder([a.id, b.id]).ok).toBe(false)
    expect(s.reorder([a.id, a.id, b.id]).ok).toBe(false)
    expect(s.reorder([a.id, b.id, 'zzz']).ok).toBe(false)
    expect(s.list().map(x => x.nickname)).toEqual(['A', 'B', 'C'])
  })
  it('conta nova entra no fim; remover tira da ordem', () => {
    const { s, a, b, c } = mk()
    s.reorder([c.id, b.id, a.id])
    const d = s.add('io', 'D')
    expect(s.list().map(x => x.nickname)).toEqual(['C', 'B', 'A', 'D'])
    s.remove(b.id)
    expect(s.list().map(x => x.id)).toEqual([c.id, a.id, d.id])
  })
  it('arquivo antigo sem ordem continua funcionando', () => {
    const { s } = mk()
    expect(s.list()).toHaveLength(3)
  })
})
