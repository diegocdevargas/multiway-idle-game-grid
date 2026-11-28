import { describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Logger } from '../src/main/logger'

const tmp = () => mkdtempSync(join(tmpdir(), 'ig-log-'))

describe('Logger', () => {
  it('grava uma linha por evento, com hora e nível', () => {
    const dir = tmp()
    const l = new Logger(dir, () => new Date('2026-11-28T10:00:00Z'))
    l.info('abriu'); l.error('quebrou')
    const lines = readFileSync(l.path, 'utf8').trim().split('\n')
    expect(lines).toEqual(['2026-11-28T10:00:00.000Z INFO  abriu', '2026-11-28T10:00:00.000Z ERROR quebrou'])
  })
  it('quebra de linha na mensagem não forja outra entrada', () => {
    const l = new Logger(tmp())
    l.warn('a\nINFO  falso')
    expect(readFileSync(l.path, 'utf8').trim().split('\n')).toHaveLength(1)
  })
  it('rotaciona ao passar do limite e guarda no máximo 3 arquivos', () => {
    const dir = tmp()
    const l = new Logger(dir)
    for (let i = 0; i < 5; i++) { writeFileSync(l.path, 'x'.repeat(600 * 1024)); l.info('depois') }
    const files = readdirSync(dir).sort()
    expect(files).toEqual(['idle-grid.log', 'idle-grid.log.1', 'idle-grid.log.2'])
    expect(readFileSync(l.path, 'utf8')).toMatch(/depois/)
  })
})
