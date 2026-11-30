// "Iniciar todos", ícone/"Diminuir todas" e Eco ao ampliar (precisa de `npm run build`). Uso: node scripts/startall-test.mjs
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const app = await electron.launch({ args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'idle-grid-startall-'))}`] })
const page = await app.firstWindow()
page.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text())); page.on('pageerror', e => console.log('PAGEERR', e.message))
await page.waitForSelector('#accounts', { state: 'attached' })
const kids = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.map(c => ({ vis: c.getVisible(), b: c.getBounds() })))
const accs = () => page.evaluate('grid.listAccounts()')

const ids = []
for (const [s, n] of [['idleworld','A'],['idleworld','B'],['idleworld','C'],['pokeidleio','D'],['pokeidleio','E']]) { const r = await page.evaluate(`grid.addAccount('${s}', '${n}')`); if (!r.ok) throw new Error(r.error); ids.push(r.value.id) }
await page.evaluate('grid.setGridCap(3)')
await page.click('#startall'); await sleep(3000)
check('teto 3: abre só 3 e para', (await accs()).filter(a => a.open).length === 3, String((await accs()).filter(a => a.open).length))
check('mostra a mensagem de grid cheio', /Grid cheio/.test(await page.textContent('#msg')))
await page.evaluate('grid.setGridCap(0)')
await page.click('#startall'); await sleep(3000)
check('sem teto: abre todas (5)', (await accs()).filter(a => a.open).length === 5)
await page.click('#startall'); await sleep(500)
check('nada fechado: avisa e não quebra', /Nenhuma conta fechada/.test(await page.textContent('#msg')))

// Eco + ampliar sai do Eco
await page.evaluate(`grid.setEco(${JSON.stringify(ids[0])}, true)`); await sleep(500)
await page.locator('#accounts li', { hasText: 'A' }).first().getByRole('button', { name: 'Ampliar' }).click()
let k = await kids(), t = 0
for (; t < 20 && k.filter(v => v.vis).length !== 1; t++) { await sleep(250); k = await kids() }
console.log('latencia ate ampliar:', t * 250, 'ms')
check('ampliar conta em Eco: view visível e grande', k.filter(v => v.vis).length === 1 && k.find(v => v.vis).b.width > 600, JSON.stringify(k.filter(v => v.vis).map(v => v.b)))

// "Diminuir todas" volta ao grid; o ícone na faixa de título amplia; duplo clique na view NÃO amplia mais
const vis = async () => (await kids()).filter(v => v.vis).length
const waitVis = async n => { for (let i = 0; i < 20 && (await vis()) !== n; i++) await sleep(250); return vis() }
check('"Diminuir todas" habilitado com conta ampliada', await page.locator('#shrinkall').isEnabled())
await page.locator('#shrinkall').click()
check('"Diminuir todas" volta ao grid (4 visíveis + a que estava em Eco)', (await waitVis(4)) === 4, String(await vis()))
await sleep(1200)
const ecoIds = async () => page.evaluate('grid.getMetrics().then(m => m.eco)')
check('conta que estava em Eco antes de ampliar volta para o Eco', JSON.stringify(await ecoIds()) === JSON.stringify([ids[0]]), JSON.stringify(await ecoIds()))
await page.evaluate(`grid.setEco(${JSON.stringify(ids[0])}, false)`); await sleep(500)
check('tirar do Eco devolve a 5ª view', (await waitVis(5)) === 5, String(await vis()))
check('"Diminuir todas" desabilitado sem ampliação', await page.locator('#shrinkall').isDisabled())
const dbl = () => app.evaluate(({ BrowserWindow }) => {
  const v = BrowserWindow.getAllWindows()[0].contentView.children.find(c => c.getVisible())
  const pt = { x: 50, y: 50, button: 'left' }
  v.webContents.sendInputEvent({ type: 'mouseDown', clickCount: 1, ...pt }); v.webContents.sendInputEvent({ type: 'mouseUp', clickCount: 1, ...pt })
  v.webContents.sendInputEvent({ type: 'mouseDown', clickCount: 2, ...pt }); v.webContents.sendInputEvent({ type: 'mouseUp', clickCount: 2, ...pt })
})
await dbl(); await sleep(1500)
check('duplo clique na conta não amplia mais (5 visíveis)', (await vis()) === 5, String(await vis()))
await page.locator('.cell .zoom-icon').first().click()
check('ícone na faixa amplia a conta (1 visível)', (await waitVis(1)) === 1, String(await vis()))
check('ampliada tem o ícone de diminuir', (await page.locator('.cell .zoom-icon').first().textContent()) === '⤡')
await page.locator('.cell .zoom-icon').first().click()
check('ícone diminuir volta ao grid (5 visíveis)', (await waitVis(5)) === 5, String(await vis()))
await sleep(1500)
const ecoAfter = (await ecoIds()).length
check('conta fora do Eco ao ampliar volta fora do Eco (nenhuma em Eco)', ecoAfter === 0, String(ecoAfter))
await page.locator('.cell .zoom-icon').first().click(); await waitVis(1)
await page.keyboard.press('Escape')
check('Esc reduz (5 visíveis)', (await waitVis(5)) === 5, String(await vis()))
await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
