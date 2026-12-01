// Painel lateral recolhível: o grid ocupa o espaço e a escolha é lembrada (precisa de `npm run build`). Uso: node scripts/side-test.mjs
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const userData = mkdtempSync(join(tmpdir(), 'idle-grid-side-'))
const launch = async () => {
  const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`] })
  const page = await app.firstWindow()
  await page.waitForSelector('#accounts', { state: 'attached' })
  return { app, page }
}
const views = app => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter(c => c.getVisible()).map(c => c.getBounds()))
const waitX = async (app, pred) => { let v = await views(app); for (let i = 0; i < 20 && !pred(v); i++) { await sleep(150); v = await views(app) } return v }

let { app, page } = await launch()
for (const n of ['A', 'B']) await page.evaluate(`grid.addAccount('idleworld', '${n}')`)
await page.click('#startall'); await sleep(2500)
const open = await views(app)
check('painel aberto: views à direita dos 260px', open.length === 2 && open.every(b => b.x >= 260), JSON.stringify(open.map(b => b.x)))
const wOpen = open.reduce((s, b) => s + b.width, 0)

await page.click('#sidetoggle')
const closed = await waitX(app, v => v.length === 2 && Math.min(...v.map(b => b.x)) < 100)
check('recolhido: a primeira view encosta no painel estreito', closed.length === 2 && Math.min(...closed.map(b => b.x)) < 100, JSON.stringify(closed.map(b => b.x)))
check('recolhido: o grid ganha largura', closed.reduce((s, b) => s + b.width, 0) > wOpen + 150, `${wOpen} -> ${closed.reduce((s, b) => s + b.width, 0)}`)
check('só o ícone fica no painel', await page.locator('#startall').isHidden() && await page.locator('#sidetoggle').isVisible())
check('botão informa o estado (aria-expanded=false)', (await page.getAttribute('#sidetoggle', 'aria-expanded')) === 'false')

// lembra a escolha ao reabrir
await app.close()
;({ app, page } = await launch())
check('escolha lembrada ao reabrir (recolhido)', await page.evaluate(() => document.body.classList.contains('collapsed')))
await page.click('#sidetoggle')
await page.click('#startall'); await sleep(2500)
const back = await waitX(app, v => v.length === 2 && v.every(b => b.x >= 260))
check('reaberto: views voltam à direita do painel', back.length === 2 && back.every(b => b.x >= 260), JSON.stringify(back.map(b => b.x)))
check('reaberto: controles do painel voltam', await page.locator('#startall').isVisible())
await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
