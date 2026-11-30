// Arrastar para reordenar e renomear contas, com checagem de desempenho (precisa de `npm run build`). Uso: node scripts/dnd-test.mjs
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const dir = mkdtempSync(join(tmpdir(), 'idle-grid-dnd-'))
const launch = () => electron.launch({ args: ['.', `--user-data-dir=${dir}`] })
const names = page => page.evaluate(`[...document.querySelectorAll('#accounts li .nick')].map(n => n.textContent)`)

let app = await launch()
let page = await app.firstWindow()
await page.waitForSelector('#accounts', { state: 'attached' })
const ids = []
for (const n of ['Um', 'Dois', 'Tres']) ids.push((await page.evaluate(`grid.addAccount('idleworld', '${n}')`)).value.id)
await page.evaluate(`grid.setGridCap(0)`)
for (const id of ids.slice(0, 2)) await page.evaluate(`grid.openView(${JSON.stringify(id)})`)
await sleep(2500)
await page.waitForFunction(() => document.querySelectorAll('#accounts li').length === 3); await sleep(500)

const kids = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.map(c => ({ id: c.webContents.id, url: c.webContents.getURL(), loading: c.webContents.isLoading() })))
// Espera todas as views terminarem de carregar (até 25 s): sem isso o teste mede o carregamento inicial, não o arrastar.
for (let i = 0; i < 50 && (await kids()).some(k => k.loading); i++) await sleep(500)
const before = await kids()
check('ordem inicial = criação', (await names(page)).join() === 'Um,Dois,Tres', (await names(page)).join())

// arrastar "Tres" (alça) para cima de "Um" (metade de cima)
const grip = n => page.locator('#accounts li', { hasText: n }).locator('.grip')
const target = page.locator('#accounts li', { hasText: 'Um' })
const box = await target.boundingBox()
const t0 = Date.now()
await grip('Tres').dragTo(target, { targetPosition: { x: box.width / 2, y: 4 } })
await sleep(600)
check('arrastar Tres antes de Um muda a ordem na lista', (await names(page)).join() === 'Tres,Um,Dois', (await names(page)).join())
check('a ordem vale no backend', (await page.evaluate('grid.listAccounts()')).map(a => a.nickname).join() === 'Tres,Um,Dois')
check('o arrastar é rápido (< 2 s com tudo aberto)', Date.now() - t0 < 2000, `${Date.now() - t0} ms`)

const after = await kids()
check('reordenar NÃO recria nem recarrega as views de jogo', before.length === after.length && before.every(b => after.some(a => a.id === b.id && !a.loading)), JSON.stringify(after.map(a => [a.id, a.loading])))

// soltar no mesmo lugar não escreve nada
const before2 = (await page.evaluate('grid.listAccounts()')).map(a => a.id).join()
await grip('Tres').dragTo(page.locator('#accounts li', { hasText: 'Tres' }), { targetPosition: { x: 40, y: 10 } }); await sleep(300)
check('soltar sobre si mesmo não muda nada', (await page.evaluate('grid.listAccounts()')).map(a => a.id).join() === before2)

// renomear pela UI
await page.locator('#accounts li', { hasText: 'Dois' }).getByRole('button', { name: /Renomear/ }).click()
await page.locator('input.rename').fill('Segundo'); await page.keyboard.press('Enter'); await sleep(500)
check('renomear pela UI (Enter salva)', (await names(page)).includes('Segundo'), (await names(page)).join())
await page.locator('#accounts li', { hasText: 'Segundo' }).getByRole('button', { name: /Renomear/ }).click()
await page.locator('input.rename').fill('Cancelado'); await page.keyboard.press('Escape'); await sleep(400)
check('Esc cancela a edição', (await names(page)).includes('Segundo') && !(await names(page)).includes('Cancelado'))
const bad = await page.evaluate(`grid.reorderAccounts(['x'])`)
check('IPC recusa ordem inválida', !bad.ok, bad.error ?? '')

// persiste e o grid segue a ordem
await app.close(); await sleep(800)
app = await launch(); page = await app.firstWindow()
await page.waitForSelector('#accounts li'); await sleep(500)
check('ordem e nome persistem depois de reiniciar', (await names(page)).join() === 'Tres,Um,Segundo', (await names(page)).join())
await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
