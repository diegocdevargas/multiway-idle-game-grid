import { describe, it, expect } from 'vitest'
import { collectMetrics, summarizeApp } from '../src/main/metrics'

describe('summarizeApp', () => {
  it('soma todos os processos e separa a GPU', () => {
    const p = (pid: number, type: string, kb: number, cpu: number) => ({ pid, type, cpu: { percentCPUUsage: cpu }, memory: { workingSetSize: kb } })
    const r = summarizeApp([p(1, 'Browser', 102_400, 1), p(2, 'GPU', 204_800, 5.55), p(3, 'Tab', 307_200, 2)])
    expect(r).toEqual({ memMB: 600, cpu: 8.6, gpuMemMB: 200, gpuCpu: 5.6, processes: 3 })
  })
})

const proc = (pid: number, kb: number, cpu: number) => ({ pid, cpu: { percentCPUUsage: cpu }, memory: { workingSetSize: kb } })

describe('collectMetrics', () => {
  it('converte KB em MB e casa por pid', () => {
    const r = collectMetrics([proc(10, 409_600, 3.14), proc(11, 1024, 0)], [{ id: 'a', pid: 10 }])
    expect(r).toEqual({ a: { memMB: 400, cpu: 3.1 } })
  })
  it('pid desconhecido é ignorado, não quebra', () => {
    expect(collectMetrics([proc(1, 1, 1)], [{ id: 'x', pid: 99 }])).toEqual({})
  })
})
