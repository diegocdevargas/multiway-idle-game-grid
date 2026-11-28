import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

const MAX_BYTES = 512 * 1024
const KEEP = 3 // idle-grid.log, .1, .2

/**
 * Log pequeno com rotação, em userData/logs. Só recebe texto já pronto pelos chamadores:
 * nunca passe credenciais, scripts injetados nem conteúdo da página.
 */
export class Logger {
  private file: string
  constructor(private dir: string, private clock: () => Date = () => new Date()) {
    mkdirSync(dir, { recursive: true })
    this.file = join(dir, 'idle-grid.log')
  }

  get path(): string { return this.file }

  private rotate(): void {
    try {
      if (!existsSync(this.file) || statSync(this.file).size < MAX_BYTES) return
      const old = (n: number) => `${this.file}.${n}`
      if (existsSync(old(KEEP - 1))) unlinkSync(old(KEEP - 1))
      for (let n = KEEP - 2; n >= 1; n--) if (existsSync(old(n))) renameSync(old(n), old(n + 1))
      renameSync(this.file, old(1))
    } catch { /* log nunca derruba o app */ }
  }

  private write(level: string, msg: string): void {
    try {
      this.rotate()
      appendFileSync(this.file, `${this.clock().toISOString()} ${level} ${msg.replace(/\r?\n/g, ' ⏎ ').slice(0, 2000)}\n`)
    } catch { /* idem */ }
  }

  info(msg: string): void { this.write('INFO ', msg) }
  warn(msg: string): void { this.write('WARN ', msg) }
  error(msg: string): void { this.write('ERROR', msg) }
}
