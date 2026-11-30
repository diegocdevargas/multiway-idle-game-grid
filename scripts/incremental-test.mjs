// Lista de contas e células do grid atualizadas de forma incremental (precisa de `npm run build`). Uso: node scripts/incremental-test.mjs
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const results = []
const check = (name, pass, extra = '') => { results.push(pass); console.log(`${pass ? 'OK  ' : 'FAIL'} ${name} ${extra}`) }
const sleep = ms => new Promise(r => setTimeout(r, ms))
const app = await electron.launch({ args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'idle-grid-incr-'))}`] })
const page = await app.firstWindow()
await page.waitForSelector('#accounts', { state: 'attached' })

// grid.* chamado do teste não dispara refresh no renderer; o onchange do teto chama refresh() sem mover o foco
const forceRefresh = () => page.evaluate(`document.getElementById('cap').dispatchEvent(new Event('change'))`)
const domIds = () => page.evaluate(`[...document.querySelectorAll('#accounts li')].map(li => li.dataset.id)`)
const row = id => page.locator(`#accounts li[data-id="${id}"]`)
const add = async (s, n) => { const r = await page.evaluate(`grid.addAccount('${s}', '${n}')`); if (!r.ok) throw new Error(r.error); return r.value.id }
const marksOf = ids => page.evaluate(ids => ids.map(id => {
  const li = document.querySelector(`#accounts li[data-id="${id}"]`)
  return { li: li?._probe === id, btns: li?.querySelector('.btns')?._probe === id }
}), ids)

// idleworld tem modo soneca (offline.kind === 'sleep') e aceita 4 contas
const [A, B, C, D] = [await add('idleworld', 'Alfa'), await add('idleworld', 'Beta'), await add('idleworld', 'Gama'), await add('idleworld', 'Delta')]
const E = await add('pokeidleio', 'Eco1')
await forceRefresh()
await page.waitForFunction(() => document.querySelectorAll('#accounts li').length === 5)
const ids = [A, B, C, D, E]

// (a) marca em <li> e em nó interno sobrevive a refresh
await page.evaluate(ids => ids.forEach(id => { const li = document.querySelector(`#accounts li[data-id="${id}"]`); li._probe = id; li.querySelector('.btns')._probe = id }), ids)
const F = await add('pokeidleio', 'Fox')
await forceRefresh()
await page.waitForFunction(() => document.querySelectorAll('#accounts li').length === 6) // prova que a lista foi redesenhada
let m = await marksOf(ids)
check('(a) refresh reutiliza <li> e conteúdo (marcas sobrevivem)', m.every(x => x.li && x.btns), JSON.stringify(m))

// negativo: só a conta cuja assinatura mudou (Remover armado) tem o conteúdo refeito
await row(B).getByRole('button', { name: 'Remover' }).click(); await sleep(300)
m = await marksOf(ids)
check('(a) assinatura mudou: só aquele cartão é refeito, o <li> fica', m[1].li && !m[1].btns && m.filter((_, i) => i !== 1).every(x => x.li && x.btns), JSON.stringify(m))
await sleep(3300) // desarma o Remover

// (b) campo de horas de soneca mantém foco e valor durante refresh e pollMetrics
await row(A).locator('input.hours').fill('9')
await forceRefresh(); await sleep(1500); await forceRefresh(); await sleep(1500) // > 2,5 s: passa ao menos um pollMetrics
const focus = await page.evaluate(`(() => { const f = document.activeElement; return { hours: f?.classList.contains('hours'), id: f?.closest('li')?.dataset.id, value: f?.value } })()`)
check('(b) foco e valor do campo de horas sobrevivem', focus.hours && focus.id === A && focus.value === '9', JSON.stringify(focus))
await page.evaluate(`document.activeElement.blur()`)

// closure: o clique busca a conta atual por id (nome mudou no backend)
await page.evaluate(`grid.renameAccount(${JSON.stringify(D)}, 'Delta2')`); await forceRefresh(); await sleep(400)
await row(D).getByRole('button', { name: /^Login/ }).click(); await sleep(200)
check('Login usa a conta atual (nome novo no modal)', (await page.textContent('#cmt')) === 'Credenciais: Delta2', await page.textContent('#cmt'))
await page.keyboard.press('Escape'); await sleep(200)

// (c) reordenar no backend: ordem do DOM = ordem do backend, sem recriar nós
const rev = (await page.evaluate('grid.listAccounts()')).map(a => a.id).reverse()
const r = await page.evaluate(`grid.reorderAccounts(${JSON.stringify(rev)})`)
await forceRefresh(); await sleep(500)
const back = (await page.evaluate('grid.listAccounts()')).map(a => a.id)
check('(c) reorder ok e ordem do DOM = backend', r.ok && (await domIds()).join() === back.join() && back.join() === rev.join(), (await domIds()).join())
m = await marksOf(ids)
check('(c) reordenar reaproveita os <li>', m.every(x => x.li), JSON.stringify(m))

// células do grid: reutilizadas entre refreshes e removidas quando a conta some
await row(E).getByRole('button', { name: 'Abrir' }).click()
await page.waitForSelector(`[id="cell-${E}"]`)
await page.evaluate(`document.getElementById('cell-' + ${JSON.stringify(E)})._probe = 1`)
await forceRefresh(); await sleep(500)
check('célula do grid reutilizada no refresh', await page.evaluate(`document.getElementById('cell-' + ${JSON.stringify(E)})?._probe === 1`))

// (d) remover pela UI (dois cliques) tira só o nó daquela conta
const before = await domIds()
await row(C).getByRole('button', { name: 'Remover' }).click(); await sleep(300)
await row(C).getByRole('button', { name: 'Confirmar?' }).click(); await sleep(800)
const afterIds = await domIds()
m = await marksOf([A, B, D, E])
check('(d) remover tira só o <li> da conta', afterIds.length === before.length - 1 && !afterIds.includes(C) && afterIds.join() === before.filter(x => x !== C).join(), afterIds.join())
check('(d) os outros <li> seguem os mesmos', m.every(x => x.li), JSON.stringify(m))
await row(E).getByRole('button', { name: 'Remover' }).click(); await sleep(300)
await row(E).getByRole('button', { name: 'Confirmar?' }).click(); await sleep(800)
check('(d) remover conta aberta tira a célula e mostra o vazio', await page.evaluate(`!document.getElementById('cell-' + ${JSON.stringify(E)}) && document.querySelectorAll('#grid > *').length === 1 && !!document.querySelector('#grid .empty')`))
check('(d) nenhum <li> duplicado', new Set(await domIds()).size === (await domIds()).length && (await domIds()).length === 4, (await domIds()).join())
void F

// (e) Dashboard incremental
await page.click('#dashbtn'); await sleep(500)
const cardIds = () => page.evaluate(`[...document.querySelectorAll('#dash .card')].map(c => c.textContent.slice(0, 40))`)
const n0 = (await cardIds()).length
check('(e) dashboard mostra um cartão por conta', n0 === (await domIds()).length, String(n0))
await page.evaluate(`document.querySelector('#dash .card').__mark = 'x'; document.querySelector('#dash .tot').__mark = 'y'`)
await forceRefresh(); await sleep(2600) // um refresh + um pollMetrics
check('(e) cartões e cabeçalho sobrevivem ao refresh e ao poll', await page.evaluate(`document.querySelector('#dash .card').__mark === 'x' && document.querySelector('#dash .tot').__mark === 'y'`))
const newId = await add('pokeidleio', 'Nova'); await forceRefresh(); await sleep(600)
check('(e) conta nova ganha cartão e o primeiro é o mesmo nó', (await cardIds()).length === n0 + 1 && await page.evaluate(`document.querySelector('#dash .card').__mark === 'x'`))
await page.evaluate(`grid.renameAccount(${JSON.stringify(newId)}, 'Renomeada')`); await forceRefresh(); await sleep(600)
check('(e) renomear atualiza o texto do cartão', (await cardIds()).some(t => t.includes('Renomeada')))
await page.evaluate(`grid.removeAccount(${JSON.stringify(newId)}, true)`); await forceRefresh(); await sleep(600)
check('(e) remover tira só aquele cartão', (await cardIds()).length === n0 && !(await cardIds()).some(t => t.includes('Renomeada')))
await page.click('#dashbtn')

// (f) e-mail da conta no cartão da lista e na faixa de título da célula do grid
const accts = await page.evaluate('grid.listAccounts()')
const G = accts[0].id
await page.evaluate(`grid.setCredentials(${JSON.stringify(G)}, 'jogador@exemplo.com', 'segredo-xyz')`)
await page.evaluate(`grid.openView(${JSON.stringify(G)})`)
await forceRefresh(); await sleep(1200)
check('(f) cartão da lista mostra o e-mail', (await row(G).textContent()).includes('jogador@exemplo.com'))
check('(f) célula do grid mostra apelido + e-mail', await page.evaluate(`(() => { const c = document.getElementById('cell-' + ${JSON.stringify(G)}); return !!c && c.textContent.includes('jogador@exemplo.com') })()`))
check('(f) a senha não aparece em lugar nenhum da tela', !(await page.evaluate('document.body.innerText')).includes('segredo-xyz'))
const bar = await page.evaluate(`(() => { const c = document.getElementById('cell-' + ${JSON.stringify(G)}); const r = c.getBoundingClientRect(); return { top: r.y + c.clientLeft, bar: c.querySelector('.bar').getBoundingClientRect().height } })()`)
const viewY = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children[0].getBounds().y)
check('(f) a view do jogo começa abaixo da faixa de título', Math.abs(viewY - (bar.top + bar.bar)) <= 2, `view.y=${viewY} faixa fim=${bar.top + bar.bar}`)
await page.evaluate(`grid.clearCredentials(${JSON.stringify(G)})`); await forceRefresh(); await sleep(600)
check('(f) apagar credenciais tira o e-mail da tela', !(await row(G).textContent()).includes('jogador@exemplo.com'))

await app.close()
process.exit(results.every(Boolean) ? 0 : 1)
