export interface ProcLike { pid: number; type?: string; cpu: { percentCPUUsage: number }; memory: { workingSetSize: number } }
export interface AccountMetrics { memMB: number; cpu: number }
export interface AppMetrics { memMB: number; cpu: number; gpuMemMB: number; gpuCpu: number; processes: number }

/** Custo real do app: soma TODOS os processos (browser, GPU, utilitários, renderers e iframes). */
export function summarizeApp(procs: ProcLike[]): AppMetrics {
  const gpu = procs.filter(p => p.type === 'GPU')
  const sum = (l: ProcLike[], f: (p: ProcLike) => number) => l.reduce((s, p) => s + f(p), 0)
  const r1 = (n: number) => Math.round(n * 10) / 10
  return {
    memMB: Math.round(sum(procs, p => p.memory.workingSetSize) / 1024), cpu: r1(sum(procs, p => p.cpu.percentCPUUsage)),
    gpuMemMB: Math.round(sum(gpu, p => p.memory.workingSetSize) / 1024), gpuCpu: r1(sum(gpu, p => p.cpu.percentCPUUsage)),
    processes: procs.length,
  }
}

/** Casa o pid do renderer de cada view com o app.getAppMetrics(). workingSetSize vem em KB. */
export function collectMetrics(procs: ProcLike[], panes: { id: string; pid: number }[]): Record<string, AccountMetrics> {
  const byPid = new Map(procs.map(p => [p.pid, p]))
  const out: Record<string, AccountMetrics> = {}
  for (const { id, pid } of panes) {
    const p = byPid.get(pid)
    if (p) out[id] = { memMB: Math.round(p.memory.workingSetSize / 1024), cpu: Math.round(p.cpu.percentCPUUsage * 10) / 10 }
  }
  return out
}
