// Carga com MUITOS servidores (jogos), poucas contas em cada (cota por servidor), sem abrir views.
// Gera N manifestos de usuário num userData temporário. Uso: node scripts/scale-test.mjs [servidores=40] [contas por servidor=3]
import { _electron as electron } from 'playwright-core'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const S = Number(process.argv[2] || 40), PER = Number(process.argv[3] || 3)
const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

const userData = mkdtempSync(join(tmpdir(), 'idle-grid-scale-'))
mkdirSync(join(userData, 'servers'))
for (let i = 0; i < S; i++) {
  writeFileSync(join(userData, 'servers', `jogo${i}.json`), JSON.stringify({
    schema: 1, id: `jogo${i}`, color: '#' + ((i * 977) % 0xffffff).toString(16).padStart(6, '0'), icon: 'J' + (i % 10), name: `Jogo ${i}`,
    origins: [`https://jogo${i}.example.com`], startUrl: `https://jogo${i}.example.com/login`,
    limits: { maxAccounts: PER, source: 'https://example.com/regras', verifiedAt: '2026-11-30' },
    offline: { kind: 'none' }, injection: { default: 'none', max: 'none' }, adapter: { type: 'declarative' },
    currencies: [], shinyRate: null,
  }))
}
const app = await electron.launch({ args: ['.', `--user-data-dir=${userData}`] })
const page = await app.firstWindow()
page.on('pageerror', e => console.log('PAGEERR', e.message))
await page.waitForSelector('#accounts', { state: 'attached' })
const nServers = await page.evaluate('grid.getServers().then(s => s.length)')
check('servidores carregados (builtin + gerados)', nServers >= S, String(nServers))

let added = 0
for (let i = 0; i < S; i++) for (let j = 0; j < PER; j++) {
  const r = await page.evaluate(`grid.addAccount('jogo${i}', 'C${i}-${j}')`); if (r.ok) added++
}
check(`contas criadas (${S} x ${PER})`, added === S * PER, String(added))
const over = await page.evaluate(`grid.addAccount('jogo0', 'extra')`)
check('cota por servidor continua valendo', !over.ok, over.error ?? '')

const t = fn => page.evaluate(`(async () => { const t0 = performance.now(); await ${fn}; return Math.round(performance.now() - t0) })()`)
const first = await t('__idleGridTest.refresh()')
const second = await t('__idleGridTest.refresh()')
check('1o refresh (cria os cartões) < 1500 ms', first < 1500, first + ' ms')
check('refresh seguinte (só atualiza) < 300 ms', second < 300, second + ' ms')
check('1 <li> por conta', (await page.evaluate(`document.querySelectorAll('#accounts li').length`)) === added)

await page.click('#dashbtn'); await sleep(500)
check('dashboard: 1 bloco por servidor, 1 cartão por conta', await page.evaluate(`document.querySelectorAll('#dash .group').length === ${S} && document.querySelectorAll('#dash .card').length === ${added}`))
const head0 = await page.evaluate(`document.querySelector('#dash .ghead').textContent`)
check('dashboard: cabeçalho mostra a cota', head0.includes(`${PER}/${PER} contas`), head0)
const dashT = await t('(async () => { await __idleGridTest.refresh(); await __idleGridTest.pollMetrics() })()')
check('refresh + poll com dashboard aberto < 400 ms', dashT < 400, dashT + ' ms')
await page.click('#dashbtn')

const nodes0 = await page.evaluate(`document.getElementsByTagName('*').length`)
for (let i = 0; i < 20; i++) await page.evaluate('__idleGridTest.refresh()')
const nodes1 = await page.evaluate(`document.getElementsByTagName('*').length`)
check('20 refreshes não vazam nós de DOM', nodes1 === nodes0, `${nodes0} -> ${nodes1}`)

await page.selectOption('#srvfilter', 'jogo5'); await sleep(400)
check('filtro por servidor mostra só as contas dele', (await page.evaluate(`[...document.querySelectorAll('#accounts li')].filter(l => !l.hidden).length`)) === PER)
await page.selectOption('#srvfilter', ''); await sleep(400)
check('filtro "todos" volta tudo', (await page.evaluate(`[...document.querySelectorAll('#accounts li')].filter(l => !l.hidden).length`)) === added)

await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
