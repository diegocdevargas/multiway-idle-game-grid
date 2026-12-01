// "+ Adicionar servidor" pela UI e o servidor embutido PokeLegacy (precisa de `npm run build`). Uso: node scripts/addserver-test.mjs
import { _electron as electron } from 'playwright-core'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const userData = mkdtempSync(join(tmpdir(), 'idle-grid-addsrv-'))
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`] })
const page = await app.firstWindow()
page.on('pageerror', e => console.log('PAGEERR', e.message))
await page.waitForSelector('#accounts', { state: 'attached' })
const options = () => page.$$eval('#srv option', os => os.map(o => o.textContent))

check('PokeLegacy está entre os servidores', (await options()).some(t => /PokeLegacy Online \(máx\. 4\)/.test(t)), JSON.stringify(await options()))

// modal abre, recusa endereço http e aceita https
await page.click('#addsrv')
check('modal de servidor abre', await page.locator('#smodal').isVisible())
await page.fill('#sname', 'Jogo Teste'); await page.fill('#surl', 'http://jogo.example.com'); await page.click('#sform button[type=submit]')
await sleep(400)
check('http é recusado com mensagem', /https/.test(await page.textContent('#serr')), await page.textContent('#serr'))
await page.fill('#surl', 'jogo.example.com/play'); await page.fill('#smax', '2'); await page.click('#sform button[type=submit]')
await sleep(800)
check('modal fecha ao adicionar', await page.locator('#smodal').isHidden())
check('servidor novo aparece no seletor, já selecionado', (await page.$eval('#srv', s => s.selectedOptions[0]?.textContent)) === 'Jogo Teste (máx. 2)')
check('servidor novo aparece no filtro da lista', (await page.$$eval('#srvfilter option', os => os.map(o => o.textContent))).includes('Jogo Teste'))
check('manifesto gravado na pasta do usuário', existsSync(join(userData, 'servers', 'jogo-teste.json')))
const m = JSON.parse(readFileSync(join(userData, 'servers', 'jogo-teste.json'), 'utf8'))
check('manifesto: https, origem exata e login automático', m.origins[0] === 'https://jogo.example.com' && m.startUrl === 'https://jogo.example.com/play' && m.login.auto === true)
check('preencher login aparece ligado para o servidor novo e para o PokeLegacy', (await page.$$eval('#injlist select', ss => ss.map(s => s.value))).length >= 2 && (await page.$$eval('#injlist select', ss => ss.every(s => s.value === 'login'))))

// cria conta nele e respeita o limite de 2
for (const n of ['A', 'B']) { const r = await page.evaluate(`grid.addAccount('jogo-teste', '${n}')`); check('conta ' + n + ' no servidor novo', r.ok) }
const r3 = await page.evaluate("grid.addAccount('jogo-teste', 'C')")
check('terceira conta passa do limite de 2 e é recusada', !r3.ok, r3.error ?? '')

// conta no PokeLegacy
const pl = await page.evaluate("grid.addAccount('pokelegacy', 'PL1')")
check('conta no PokeLegacy', pl.ok)
await app.close()

// reabre: o servidor continua lá
const app2 = await electron.launch({ args: ['.', `--user-data-dir=${userData}`] })
const page2 = await app2.firstWindow()
await page2.waitForSelector('#accounts', { state: 'attached' })
const opts2 = await page2.$$eval('#srv option', os => os.map(o => o.textContent))
check('servidor do usuário sobrevive ao reinício', opts2.includes('Jogo Teste (máx. 2)'), JSON.stringify(opts2))
await app2.close()
process.exit(results.every(Boolean) ? 0 : 1)
