// Bench de desempenho: 4 PIW + 4 IO (paginas de login), Eco desligado x ligado. Precisa de rede e de `npm run build`.
// Uso: node scripts/bench.mjs   (BENCH_FLAGS='--enable-low-end-device-mode' para testar flags do Chromium)
import { _electron as electron } from 'playwright-core'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sleep = ms => new Promise(r => setTimeout(r, ms))
const app = await electron.launch({ args: ['.', ...(process.env.BENCH_FLAGS ? process.env.BENCH_FLAGS.split(' ') : []), `--user-data-dir=${mkdtempSync(join(tmpdir(), 'idle-grid-bench-'))}`] })
const page = await app.firstWindow()
await page.waitForSelector('#accounts', { state: 'attached' })
const call = expr => page.evaluate(expr)

const ids = []
for (const [srv, n] of [['idleworld', 4], ['pokeidleio', 4]])
  for (let i = 1; i <= n; i++) ids.push((await call(`grid.addAccount('${srv}', '${srv}-${i}')`)).value.id)
for (const id of ids) { const r = await call(`grid.openView(${JSON.stringify(id)})`); if (!r.ok) throw new Error(r.error) }
console.log(`flags: ${process.env.BENCH_FLAGS || '(padrao)'} | ${ids.length} views abertas; aguardando carregar...`)
await sleep(25000)

// CPU do Electron e delta entre getAppMetrics; mede por 12 s e tira a media
async function sample(label) {
  const rows = []
  for (let i = 0; i < 6; i++) { await sleep(2000); rows.push((await call('grid.getMetrics()')).app) }
  const avg = k => Math.round(rows.reduce((s, r) => s + r[k], 0) / rows.length * 10) / 10
  const out = { label, ramMB: avg('memMB'), cpuPct: avg('cpu'), gpuMB: avg('gpuMemMB'), gpuCpuPct: avg('gpuCpu'), processos: rows.at(-1).processes }
  console.log(JSON.stringify(out)); return out
}
const off = await sample('Eco OFF')
await call(`grid.setEco('all', true)`); await sleep(5000)
const on = await sample('Eco ON ')
const pct = (a, b) => `${Math.round((1 - b / a) * 100)}%`
console.log(`Reducao com Eco: RAM ${pct(off.ramMB, on.ramMB)} · CPU total ${pct(off.cpuPct, on.cpuPct)} · GPU CPU ${pct(off.gpuCpuPct || 1, on.gpuCpuPct)}`)
await app.close()
