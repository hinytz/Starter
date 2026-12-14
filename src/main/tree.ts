import type { Usage } from '../shared/types'

export interface Proc {
  pid: number
  ppid: number
  /** Kernel + user time in 100 ns units. */
  cpu: number
  memory: number
  created: number
}

export function parseSample(line: string): Proc[] {
  const procs: Proc[] = []
  for (const row of line.split(';')) {
    const [pid, ppid, cpu, memory, created] = row.split(',').map(Number)
    if (Number.isFinite(pid) && Number.isFinite(created)) procs.push({ pid, ppid, cpu, memory, created })
  }
  return procs
}

/** The process `rootPid` and everything it spawned, directly or indirectly. */
export function processTree(procs: Proc[], rootPid: number): Proc[] {
  const children = new Map<number, Proc[]>()
  for (const p of procs) {
    const list = children.get(p.ppid)
    if (list) list.push(p)
    else children.set(p.ppid, [p])
  }
  const root = procs.find((p) => p.pid === rootPid)
  if (!root) return []
  const tree = [root]
  const seen = new Set([rootPid])
  for (let i = 0; i < tree.length; i++) {
    for (const child of children.get(tree[i].pid) ?? []) {
      // Windows reuses PIDs: a "child" older than its parent belongs to a dead process.
      if (seen.has(child.pid) || child.created < tree[i].created) continue
      seen.add(child.pid)
      tree.push(child)
    }
  }
  return tree
}

export function usageOf(tree: Proc[], previous: Map<number, Proc>, elapsedMs: number, cores: number): Usage {
  let cpuTime = 0
  let memory = 0
  for (const p of tree) {
    memory += p.memory
    const before = previous.get(p.pid)
    if (before && before.created === p.created) cpuTime += Math.max(0, p.cpu - before.cpu)
  }
  const capacity = elapsedMs * 10_000 * cores
  return { cpu: capacity > 0 ? Math.min(100, (cpuTime / capacity) * 100) : 0, memory, processes: tree.length }
}

export function addUsage(a: Usage | undefined, b: Usage): Usage {
  if (!a) return { ...b }
  return { cpu: Math.min(100, a.cpu + b.cpu), memory: a.memory + b.memory, processes: a.processes + b.processes }
}
