// Compara o idle-grid com o Google Chrome abrindo as MESMAS páginas (4 PIW + 4 IO, telas de login, sem credenciais).
// Mede pelo sistema operacional (árvore de processos de cada programa), igual para os dois lados. Uso: node scripts/compare-chrome.mjs
// Precisa de `npm run build`, do Chrome instalado e de rede. Veja docs/COMPARAR-COM-CHROME.md.
import { _electron as electron, chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sleep = ms => new Promise(r => setTimeout(r, ms))
const URLS = [
  ...Array.from({ length: 4 }, () => 'https://poke.idleworld.online/login'),
  ...Array.from({ length: 4 }, () => 'https://pokeidle.io/'),
]
const SETTLE_MS = 30_000
const SAMPLES = 6
const GAP_MS = 2_000

// Get-Process sai com código 1 se um processo morreu no meio da leitura; a saída continua válida.
const ps = cmd => { try { return execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { if (e.stdout) return String(e.stdout); throw e } }

/** Todos os pids descendentes de root (inclui root). */
function tree(root) {
  const rows = JSON.parse(ps('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId | ConvertTo-Json -Compress'))
  const kids = new Map()
  for (const r of rows) kids.set(r.ParentProcessId, [...(kids.get(r.ParentProcessId) ?? []), r.ProcessId])
  const out = [], q = [root]
  while (q.length) { const p = q.pop(); out.push(p); q.push(...(kids.get(p) ?? [])) }
  return out
}

/** RAM privada e CPU acumulada (segundos) da árvore. Memória privada não conta páginas compartilhadas duas vezes. */
function snapshot(root) {
  const ids = tree(root).join(',')
  const raw = ps(`Get-Process -Id ${ids} -ErrorAction SilentlyContinue | Select-Object Id,PrivateMemorySize64,WorkingSet64,CPU | ConvertTo-Json -Compress`)
  const list = [].concat(JSON.parse(raw || '[]'))
  return { n: list.length, privMB: list.reduce((s, p) => s + p.PrivateMemorySize64, 0) / 1048576, wsMB: list.reduce((s, p) => s + p.WorkingSet64, 0) / 1048576, cpuS: list.reduce((s, p) => s + (p.CPU ?? 0), 0) }
}

async function measure(label, root, extra = '') {
  const cores = Number(ps('(Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors').trim()) || 1
  const first = snapshot(root); const t0 = Date.now()
  const rams = [], ws = []
  for (let i = 0; i < SAMPLES; i++) { await sleep(GAP_MS); const s = snapshot(root); rams.push(s.privMB); ws.push(s.wsMB) }
  const last = snapshot(root)
  const cpuPct = ((last.cpuS - first.cpuS) / ((Date.now() - t0) / 1000)) / cores * 100
  const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length)
  const r = { label, processos: last.n, ramPrivadaMB: avg(rams), ramWorkingSetMB: avg(ws), cpuPctDaMaquina: Math.round(cpuPct * 10) / 10, nota: extra }
  if (last.n < 10) console.log('AVISO: poucos processos (' + last.n + '): as páginas provavelmente não carregaram; descarte esta medição e rode de novo.')
  console.log(JSON.stringify(r)); return r
}

/** Processo principal do Chrome aberto pelo Playwright (perfil temporário), sem confundir com o seu Chrome do dia a dia. */
function chromeRoot() {
  const rows = [].concat(JSON.parse(ps("Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -match 'playwright' -and $_.CommandLine -notmatch '--type=' } | Select-Object ProcessId | ConvertTo-Json -Compress") || '[]'))
  if (rows.length !== 1) throw new Error('não achei o processo principal do Chrome do teste (achei ' + rows.length + ')')
  return rows[0].ProcessId
}

const results = []

// ---- Chrome A: 8 abas na mesma janela (uso normal; abas em segundo plano) ----
{
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=1400,900'] })
  const ctx = await browser.newContext({ viewport: null })
  const pages = []
  for (const u of URLS) { const p = await ctx.newPage(); pages.push(p); p.goto(u, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}) }
  console.log('Chrome A: 8 abas; aguardando carregar...')
  await sleep(SETTLE_MS)
  const hidden = (await Promise.all(pages.map(p => p.evaluate('document.visibilityState').catch(() => '?')))).filter(v => v === 'hidden').length
  results.push(await measure('Chrome (8 abas, mesma janela)', chromeRoot(), `${hidden} de 8 abas em segundo plano`))
  await browser.close()
}

// ---- Chrome B: 8 janelas visíveis, uma por conta (equivalente ao grid, sem Eco) ----
{
  const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--window-size=700,450'] })
  const pages = []
  for (const u of URLS) { const c = await browser.newContext({ viewport: null }); const p = await c.newPage(); pages.push(p); p.goto(u, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {}) }
  console.log('Chrome B: 8 janelas; aguardando carregar...')
  await sleep(SETTLE_MS)
  const hidden = (await Promise.all(pages.map(p => p.evaluate('document.visibilityState').catch(() => '?')))).filter(v => v === 'hidden').length
  results.push(await measure('Chrome (8 janelas, contextos isolados)', chromeRoot(), `${hidden} de 8 páginas em segundo plano (janelas podem se cobrir)`))
  await browser.close()
}

// ---- idle-grid: Eco desligado e ligado ----
{
  const app = await electron.launch({ args: ['.', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'idle-grid-cmp-'))}`] })
  const page = await app.firstWindow()
  await page.waitForSelector('#accounts', { state: 'attached' })
  const call = e => page.evaluate(e)
  for (const [srv, n] of [['idleworld', 4], ['pokeidleio', 4]])
    for (let i = 1; i <= n; i++) { const a = await call(`grid.addAccount('${srv}','${srv}-${i}')`); const r = await call(`grid.openView(${JSON.stringify(a.value.id)})`); if (!r.ok) throw new Error(r.error) }
  console.log('idle-grid: 8 contas; aguardando carregar...')
  await sleep(SETTLE_MS)
  const pid = app.process().pid
  results.push(await measure('idle-grid (8 contas, Eco desligado)', pid))
  await call(`grid.setEco('all', true)`); await sleep(5000)
  results.push(await measure('idle-grid (8 contas, Eco ligado)', pid, 'jogos rodando, views escondidas e mudas'))
  await app.close()
}

console.log('\n| Cenário | Processos | RAM privada (MB) | RAM working set (MB) | CPU (% da máquina) | Nota |\n|---|---|---|---|---|---|')
for (const r of results) console.log(`| ${r.label} | ${r.processos} | ${r.ramPrivadaMB} | ${r.ramWorkingSetMB} | ${r.cpuPctDaMaquina} | ${r.nota} |`)
