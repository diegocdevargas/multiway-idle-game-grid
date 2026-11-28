// Smoke test de runtime (precisa de `npm run build` antes). Uso: node scripts/smoke.mjs
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

const app = await electron.launch({ args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'idle-grid-smoke-'))}`] })
const page = await app.firstWindow()
await page.waitForSelector('#accounts', { state: 'attached' })

const mainEval = fn => app.evaluate(({ BrowserWindow }, f) => eval(f), fn)
const children = () => mainEval('(() => { const w = BrowserWindow.getAllWindows()[0]; return w.contentView.children.map(c => ({ b: c.getBounds(), vis: c.getVisible(), url: c.webContents.getURL(), crashed: c.webContents.isCrashed() })) })()')
const call = (expr) => page.evaluate(expr)

// limites
const br1 = await call(`grid.addAccount('idlebr', 'BR1')`)
const br2 = await call(`grid.addAccount('idlebr', 'BR2')`)
check('BR: 1a conta aceita', br1.ok)
check('BR: 2a conta recusada', !br2.ok, br2.error ?? '')
const piw = await call(`grid.addAccount('idleworld', 'PIW1')`)
check('PIW: conta aceita', piw.ok)

// abrir view e layout
await call(`grid.setGridCap(1)`)
const o1 = await call(`grid.openView(${JSON.stringify(piw.value.id)})`)
check('view abre', o1.ok)
const br1id = br1.value.id
const o2 = await call(`grid.openView(${JSON.stringify(br1id)})`)
check('teto do grid (1) recusa a 2a view', !o2.ok, o2.error ?? '')
await sleep(1500)
let kids = await children()
check('1 view na janela', kids.length === 1)
const win = await mainEval('BrowserWindow.getAllWindows()[0].getContentBounds()')
const b = kids[0]?.b
check('bounds dentro da janela e à direita da sidebar', b && b.x >= 260 && b.width > 400 && b.x + b.width <= win.width + 1 && b.y + b.height <= win.height + 1, JSON.stringify(b))

// modal esconde views
await call(`grid.setOverlayOpen(true)`); await sleep(200)
check('modal esconde a view', (await children())[0].vis === false)
await call(`grid.setOverlayOpen(false)`); await sleep(200)
check('fechar modal mostra a view', (await children())[0].vis === true)

// modal pela UI real (clique e Escape), não só pela API
await page.click('#add'); await sleep(300)
check('abrir o modal pela UI esconde a view', (await children())[0].vis === false)
await page.keyboard.press('Escape'); await sleep(300)
check('Escape fecha o modal e mostra a view', (await children())[0].vis === true)

// erro de limite continua visível depois do refresh
await page.locator('li', { hasText: 'BR1' }).getByRole('button', { name: 'Abrir' }).click()
await sleep(600)
check('mensagem de grid cheio segue visível na UI', /Grid cheio/.test(await page.textContent('#msg')))

// métricas por conta e Eco
await sleep(2500)
const snap = await call(`grid.getMetrics()`)
const m = snap.perAccount[piw.value.id]
check('métricas: RAM e CPU da view aberta', !!m && m.memMB > 20, JSON.stringify(m))
check('métricas aparecem na UI', /MB/.test(await page.textContent('#total')))
await call(`grid.setEco(${JSON.stringify(piw.value.id)}, true)`); await sleep(300)
check('Eco esconde a view', (await children())[0].vis === false)
check('Eco muta o áudio', await mainEval('BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.audioMuted'))
await page.click('#add'); await page.keyboard.press('Escape'); await sleep(300)
check('Eco continua escondida depois de abrir/fechar modal', (await children())[0].vis === false)
await call(`grid.setEco('all', false)`); await sleep(300)
check('sair do Eco mostra a view', (await children())[0].vis === true)

// não abrir o navegador real do usuário durante o teste
await app.evaluate(({ shell }) => { shell.openExternal = async () => {} })

// navegação fora da origem
await mainEval(`(() => { const c = BrowserWindow.getAllWindows()[0].contentView.children[0]; c.webContents.executeJavaScript('location.href = "https://example.com/"') })()`)
await sleep(3000)
kids = await children()
check('navegação para origem externa bloqueada', !kids[0].url.startsWith('https://example.com'), kids[0].url)

// crash e recuperação (backoff de 10 s)
await mainEval(`BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.forcefullyCrashRenderer()`)
await sleep(13000)
kids = await children()
check('watchdog recria a view após crash', kids.length === 1 && !kids[0].crashed)

// fechar libera a view
await call(`grid.closeView(${JSON.stringify(piw.value.id)})`); await sleep(300)
check('fechar remove a view', (await children()).length === 0)

await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
