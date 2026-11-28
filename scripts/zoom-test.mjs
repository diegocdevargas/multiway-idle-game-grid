// Ampliar uma conta no grid e tela cheia da janela (precisa de `npm run build`). Uso: node scripts/zoom-test.mjs
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const app = await electron.launch({ args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'idle-grid-zoom-'))}`] })
const page = await app.firstWindow()
await page.waitForSelector('#accounts', { state: 'attached' })
const mainEval = fn => app.evaluate(({ BrowserWindow, Menu }, f) => eval(f), fn)
const kids = () => mainEval('BrowserWindow.getAllWindows()[0].contentView.children.map(c => ({ b: c.getBounds(), vis: c.getVisible(), crashed: c.webContents.isCrashed() }))')

const a = await page.evaluate(`grid.addAccount('idleworld', 'A')`)
const b = await page.evaluate(`grid.addAccount('idleworld', 'B')`)
await page.evaluate(`grid.setGridCap(4)`)
await page.evaluate(`grid.openView(${JSON.stringify(a.value.id)})`)
await page.evaluate(`grid.openView(${JSON.stringify(b.value.id)})`)
await sleep(2500)
let k = await kids()
check('2 views visíveis lado a lado', k.length === 2 && k.every(v => v.vis))
const small = k[0].b.width

await page.locator('li', { hasText: 'A' }).first().getByRole('button', { name: 'Ampliar' }).click(); await sleep(600)
k = await kids()
const visible = k.filter(v => v.vis)
check('ampliar: só 1 view visível e maior que antes', visible.length === 1 && visible[0].b.width > small * 1.5, JSON.stringify(visible.map(v => v.b)))
check('ampliar: a outra segue viva (escondida, sem crash)', k.length === 2 && k.every(v => !v.crashed))

await page.keyboard.press('Escape'); await sleep(600)
k = await kids()
check('Escape reduz: 2 views visíveis de novo', k.length === 2 && k.every(v => v.vis))

await page.locator('li', { hasText: 'A' }).first().getByRole('button', { name: 'Ampliar' }).click(); await sleep(300)
await page.locator('li', { hasText: 'A' }).first().getByRole('button', { name: 'Reduzir' }).click(); await sleep(600)
check('botão Reduzir restaura', (await kids()).every(v => v.vis))

await mainEval('BrowserWindow.getAllWindows()[0].setFullScreen(true)'); await sleep(1200)
check('F11: lateral some e o grid ocupa a janela toda', await page.evaluate(`document.body.classList.contains('fs') && document.getElementById('side').offsetWidth === 0`))
k = await kids()
const win = await mainEval('BrowserWindow.getAllWindows()[0].getContentBounds()')
check('F11: views reencaixam sem sobrar lateral', k.every(v => v.vis) && Math.min(...k.map(v => v.b.x)) < 20 && Math.max(...k.map(v => v.b.x + v.b.width)) >= win.width - 20, JSON.stringify(k.map(v => v.b)))
await mainEval('BrowserWindow.getAllWindows()[0].setFullScreen(false)'); await sleep(1200)
check('sair da tela cheia traz a lateral de volta', await page.evaluate(`!document.body.classList.contains('fs') && document.getElementById('side').offsetWidth > 0`))

await mainEval("Menu.getApplicationMenu().getMenuItemById('zoom').click()"); await sleep(400)
check('atalho Ampliar sem view focada não quebra nada', (await kids()).length === 2)

await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
