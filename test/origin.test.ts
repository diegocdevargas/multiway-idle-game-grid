import { describe, it, expect } from 'vitest'
import { isAllowedUrl } from '../src/main/origin'

const o = ['https://poke.idleworld.online']
describe('trava de origem', () => {
  it('aceita a origem exata', () => expect(isAllowedUrl(o, 'https://poke.idleworld.online/play?x=1')).toBe(true))
  it('rejeita prefixo enganoso', () => expect(isAllowedUrl(o, 'https://poke.idleworld.online.evil.com/')).toBe(false))
  it('rejeita http, outra porta e lixo', () => {
    expect(isAllowedUrl(o, 'http://poke.idleworld.online/')).toBe(false)
    expect(isAllowedUrl(o, 'https://poke.idleworld.online:8443/')).toBe(false)
    expect(isAllowedUrl(o, 'not a url')).toBe(false)
  })
  it('rejeita userinfo disfarçado', () => expect(isAllowedUrl(o, 'https://poke.idleworld.online@evil.com/')).toBe(false))
})
