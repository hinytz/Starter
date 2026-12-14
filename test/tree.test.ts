import { describe, expect, it } from 'vitest'
import { addUsage, parseSample, processTree, usageOf } from '../src/main/tree'

const proc = (pid: number, ppid: number, created: number, cpu = 0, memory = 100) => ({ pid, ppid, created, cpu, memory })

describe('process tree', () => {
  it('parses a sample line and skips junk', () => {
    expect(parseSample('1,0,50,2048,10;;bad')).toEqual([proc(1, 0, 10, 50, 2048)])
  })

  it('collects descendants but not strangers that reuse a parent PID', () => {
    const procs = [proc(10, 1, 100), proc(11, 10, 110), proc(12, 11, 120), proc(13, 10, 50), proc(20, 1, 100)]
    expect(processTree(procs, 10).map((p) => p.pid)).toEqual([10, 11, 12])
    expect(processTree(procs, 99)).toEqual([])
  })

  it('computes CPU from the change between samples as a share of all cores', () => {
    const before = new Map([[10, proc(10, 1, 100, 0)]])
    // 1 s of CPU time over 1 s of wall time on 4 cores.
    const usage = usageOf([proc(10, 1, 100, 10_000_000), proc(11, 10, 110, 5_000_000)], before, 1000, 4)
    expect(usage).toEqual({ cpu: 25, memory: 200, processes: 2 })
  })

  it('ignores a previous process that only shares the PID', () => {
    const before = new Map([[10, proc(10, 1, 1, 0)]])
    expect(usageOf([proc(10, 1, 100, 10_000_000)], before, 1000, 1).cpu).toBe(0)
  })

  it('sums sessions into a project', () => {
    const one = { cpu: 60, memory: 1, processes: 1 }
    expect(addUsage(addUsage(undefined, one), one)).toEqual({ cpu: 100, memory: 2, processes: 2 })
  })
})
