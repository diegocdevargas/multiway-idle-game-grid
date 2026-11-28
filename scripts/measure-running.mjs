// Mede um programa QUE JÁ ESTÁ ABERTO (somente leitura, pelo Windows): RAM e CPU da soma dos processos dele.
// Uso:  node scripts/measure-running.mjs chrome [segundos]   -> todos os chrome.exe do seu Chrome (feche as abas que não são do teste)
//       node scripts/measure-running.mjs app    [segundos]   -> o idle-grid (electron.exe/idle-grid.exe desta pasta)
// Não abre, não fecha e não altera nada. Rode um de cada vez, com o mesmo conjunto de contas abertas.
import { execFileSync } from 'node:child_process'

const target = process.argv[2]
const seconds = Number(process.argv[3] ?? 60)
if (!['chrome', 'app'].includes(target)) { console.error('use: chrome ou app'); process.exit(2) }

const ps = cmd => { try { return execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { if (e.stdout) return String(e.stdout); throw e } }
const cores = Number(ps('(Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors').trim()) || 1

function pids() {
  const rows = [].concat(JSON.parse(ps('Get-CimInstance Win32_Process | Select-Object ProcessId,Name,ExecutablePath,CommandLine | ConvertTo-Json -Compress') || '[]'))
  const keep = target === 'chrome'
    ? r => r.Name === 'chrome.exe' && !/playwright/i.test(r.CommandLine ?? '')
    : r => (r.Name === 'electron.exe' || r.Name === 'idle-grid.exe') && /multiway-idle-game-grid|idle-grid/i.test((r.ExecutablePath ?? '') + (r.CommandLine ?? '')) && !/playwright|compare-chrome/i.test(r.CommandLine ?? '')
  return rows.filter(keep).map(r => r.ProcessId)
}

function snap(ids) {
  if (!ids.length) return { n: 0, priv: 0, ws: 0, cpu: 0 }
  const list = [].concat(JSON.parse(ps(`Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Select-Object Id,PrivateMemorySize64,WorkingSet64,CPU | ConvertTo-Json -Compress`) || '[]'))
  return { n: list.length, priv: list.reduce((s, p) => s + p.PrivateMemorySize64, 0) / 1048576, ws: list.reduce((s, p) => s + p.WorkingSet64, 0) / 1048576, cpu: list.reduce((s, p) => s + (p.CPU ?? 0), 0) }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
let ids = pids()
if (!ids.length) { console.error(`Nenhum processo de "${target}" encontrado. Ele está aberto?`); process.exit(1) }
console.log(`Medindo "${target}" por ${seconds}s (${ids.length} processos)...`)
const first = snap(ids); const t0 = Date.now()
const rams = [], wss = []
while ((Date.now() - t0) / 1000 < seconds) {
  await sleep(5000)
  ids = pids()
  const s = snap(ids); rams.push(s.priv); wss.push(s.ws)
}
const last = snap(ids)
const cpuPct = ((last.cpu - first.cpu) / ((Date.now() - t0) / 1000)) / cores * 100
const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length)
console.log(JSON.stringify({ alvo: target, processos: last.n, ramPrivadaMB: avg(rams), ramWorkingSetMB: avg(wss), cpuPctDaMaquina: Math.round(cpuPct * 10) / 10 }))
console.log('Dica: o CPU soma só o que os processos atuais gastaram; abra e feche as mesmas contas nos dois lados e meça com o jogo em uso normal.')
