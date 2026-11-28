// Abre o executável EMPACOTADO (npm run pack:dir) e confere servidores embutidos e nome do app. Uso: node scripts/packed-check.mjs
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const app = await electron.launch({ executablePath: 'release/win-unpacked/idle-grid.exe', args: [`--user-data-dir=${mkdtempSync(join(tmpdir(), 'idle-grid-packed-'))}`] })
const page = await app.firstWindow()
await page.waitForSelector('#accounts', { state: 'attached' })
const servers = await page.evaluate('grid.getServers()')
const name = await app.evaluate(({ app }) => app.getName())
const packaged = await app.evaluate(({ app }) => app.isPackaged)
const ids = servers.map(s => s.id).sort().join(',')
const ok = packaged && name === 'idle-grid' && ids === 'idlebr,idleworld,pokeidleio,sigma'
console.log(`${ok ? 'OK  ' : 'FAIL'} empacotado=${packaged} nome=${name} servidores=${ids}`)
await app.close()
process.exit(ok ? 0 : 1)
