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

const mainEval = fn => app.evaluate(({ BrowserWindow, Menu }, f) => eval(f), fn)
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
check('teto 0 (ilimitado) é aceito; 1001 e negativo não', (await call(`grid.setGridCap(0)`)).ok && !(await call(`grid.setGridCap(1001)`)).ok && !(await call(`grid.setGridCap(-1)`)).ok && (await call('grid.getUsage()')).grid.cap === 0)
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

// modal de credenciais pela UI: mesma regra de sobreposição
await page.locator('li', { hasText: 'PIW1' }).getByRole('button', { name: /^Login/ }).click(); await sleep(300)
check('modal de credenciais esconde a view', (await children())[0].vis === false)
check('campo de senha é do tipo password', (await page.getAttribute('#cpass', 'type')) === 'password')
await page.keyboard.press('Escape'); await sleep(300)
check('Escape fecha o modal de credenciais e mostra a view', (await children())[0].vis === true)

// dashboard: esconde as views, mostra uma carta por conta, Escape volta
await page.click('#dashbtn'); await sleep(400)
check('dashboard esconde a view e lista as contas', (await children())[0].vis === false && (await page.locator('#dash .card').count()) >= 2 && !(await page.locator('#dash').isHidden()))
await page.click('#add'); await page.keyboard.press('Escape'); await sleep(300)
check('fechar modal com o dashboard aberto NÃO reexibe a view', (await children())[0].vis === false)
await page.keyboard.press('Escape'); await sleep(300)
check('Escape fecha o dashboard e a view volta', (await children())[0].vis === true && (await page.locator('#dash').isHidden()))

// nível de injeção (preencher login) é opt-in e respeita o teto do manifesto
check('Sigma aceita preencher login mas não ler rede', (await call(`grid.setInjectionLevel('sigma', 'login')`)).ok && !(await call(`grid.setInjectionLevel('sigma', 'readonly')`)).ok)
await call(`grid.setInjectionLevel('sigma', 'none')`)
check('PIW aceita preencher login', (await call(`grid.setInjectionLevel('idleworld', 'login')`)).ok)
check('nível aparece em getInjectionLevels', (await call(`grid.getInjectionLevels()`)).idleworld === 'login')
check('BR aceita ler respostas (teto readonly)', (await call(`grid.setInjectionLevel('idlebr', 'readonly')`)).ok)
await call(`grid.setInjectionLevel('idlebr', 'none')`)
await call(`grid.setInjectionLevel('idleworld', 'none')`)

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

// unresponsive passageiro NÃO recria a view (carência de 45 s; o timeout em si é coberto por test/hangGuard.test.ts)
const wcId = () => mainEval(`BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.id`)
const idBefore = await wcId()
await mainEval(`BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.emit('unresponsive')`)
await sleep(3000)
check('unresponsive passageiro não recria a view', (await wcId()) === idBefore && (await children()).length === 1)
await mainEval(`BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.emit('responsive')`)

// fechar libera a view
await call(`grid.closeView(${JSON.stringify(piw.value.id)})`); await sleep(300)
check('fechar remove a view', (await children()).length === 0)

// soneca (M3)
const io = await call(`grid.addAccount('pokeidleio', 'IO1')`)
const sIO = await call(`grid.markSleeping(${JSON.stringify(io.value.id)}, 6)`)
check('IO (sem offline) recusa soneca', !sIO.ok, sIO.error ?? '')
const sBad = await call(`grid.markSleeping(${JSON.stringify(br1id)}, 13)`)
check('duração acima do teto é recusada', !sBad.ok, sBad.error ?? '')
const sOk = await call(`grid.markSleeping(${JSON.stringify(br1id)}, 6)`)
check('BR entra em soneca', sOk.ok)
const accs = await call(`grid.listAccounts()`)
check('soneca guarda o horário de fim', accs.find(a => a.id === br1id)?.sleepUntil > Date.now())
const oSl = await call(`grid.openView(${JSON.stringify(br1id)})`)
check('abrir conta em soneca é recusado (não acorda sem querer)', !oSl.ok, oSl.error ?? '')
await call(`grid.openView(${JSON.stringify(piw.value.id)})`); await sleep(500)
const wFull = await call(`grid.wake(${JSON.stringify(br1id)})`)
check('acordar respeita o teto do grid e mantém a soneca', !wFull.ok && (await call(`grid.listAccounts()`)).find(a => a.id === br1id).sleepUntil > 0, wFull.error ?? '')
await call(`grid.closeView(${JSON.stringify(piw.value.id)})`); await sleep(300)
const wOk = await call(`grid.wake(${JSON.stringify(br1id)})`); await sleep(800)
check('acordar abre a view e cancela a soneca', wOk.ok && (await children()).length === 1 && !(await call(`grid.listAccounts()`)).find(a => a.id === br1id).sleepUntil)
await sleep(2500)
const before = (await call('grid.getMetrics()')).app
await call(`grid.markSleeping(${JSON.stringify(br1id)}, 6)`); await sleep(2500)
const after = (await call('grid.getMetrics()')).app
check('dormir com a view aberta destrói a view', (await children()).length === 0)
check('dormir libera processos e RAM de verdade', after.processes < before.processes && after.memMB < before.memMB,
  `processos ${before.processes}->${after.processes}, RAM ${before.memMB}->${after.memMB} MB`)

// bandeja e atalhos (M5)
check('menu tem Eco, Esconder e Sair com atalho', await mainEval("(() => { const m = Menu.getApplicationMenu(); return ['eco','hide','quit'].every(id => !!m.getMenuItemById(id)?.accelerator) })()"))
await call(`grid.openView(${JSON.stringify(piw.value.id)})`); await sleep(1500)
await mainEval('BrowserWindow.getAllWindows()[0].close()'); await sleep(500)
check('fechar a janela só esconde (o jogo segue rodando)', await mainEval('(() => { const w = BrowserWindow.getAllWindows()[0]; return !!w && !w.isDestroyed() && !w.isVisible() && w.contentView.children.length === 1 })()'))
await mainEval('BrowserWindow.getAllWindows()[0].show()')
await mainEval("Menu.getApplicationMenu().getMenuItemById('eco').click()"); await sleep(300)
check('atalho Eco liga em todas', (await call('grid.getMetrics()')).eco.length === 1)
await mainEval("Menu.getApplicationMenu().getMenuItemById('eco').click()"); await sleep(300)
check('atalho Eco desliga em todas', (await call('grid.getMetrics()')).eco.length === 0)

await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
