import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import os from 'node:os'
import { createInterface } from 'node:readline'
import { parseSample, type Proc } from './tree'

// One long-lived PowerShell answers a process snapshot per line we send it.
// Starting a new one every tick would cost more CPU than most dev servers.
const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$query = 'SELECT ProcessId,ParentProcessId,KernelModeTime,UserModeTime,WorkingSetSize,CreationDate FROM Win32_Process'
while ($null -ne [Console]::In.ReadLine()) {
  $rows = foreach ($p in Get-CimInstance -Query $query) {
    '{0},{1},{2},{3},{4}' -f $p.ProcessId, $p.ParentProcessId, ($p.KernelModeTime + $p.UserModeTime), $p.WorkingSetSize, $p.CreationDate.Ticks
  }
  [Console]::Out.WriteLine($rows -join ';')
}
`

export class ProcessSampler {
  private child: ChildProcessWithoutNullStreams | null = null
  private waiting: ((procs: Proc[]) => void)[] = []

  snapshot(): Promise<Proc[]> {
    return new Promise((resolve) => {
      const child = this.child ?? this.launch()
      const done = (procs: Proc[]) => {
        clearTimeout(timer)
        resolve(procs)
      }
      const timer = setTimeout(() => this.dispose(), 8000)
      this.waiting.push(done)
      child.stdin.write('\n')
    })
  }

  private launch(): ChildProcessWithoutNullStreams {
    const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64')
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      windowsHide: true
    })
    createInterface({ input: child.stdout }).on('line', (line) => this.waiting.shift()?.(parseSample(line)))
    child.stderr.resume()
    child.stdin.on('error', () => {})
    const gone = () => {
      if (this.child !== child) return
      this.child = null
      for (const done of this.waiting.splice(0)) done([])
    }
    child.on('exit', gone)
    child.on('error', gone)
    this.child = child
    return child
  }

  dispose(): void {
    const child = this.child
    this.child = null
    child?.kill()
    for (const done of this.waiting.splice(0)) done([])
  }
}

let lastCpu = cpuTimes()

function cpuTimes(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const { times } of os.cpus()) {
    idle += times.idle
    total += times.idle + times.user + times.sys + times.nice + times.irq
  }
  return { idle, total }
}

export function systemUsage(): { cpu: number; memUsed: number; memTotal: number } {
  const now = cpuTimes()
  const total = now.total - lastCpu.total
  const cpu = total > 0 ? (1 - (now.idle - lastCpu.idle) / total) * 100 : 0
  lastCpu = now
  const memTotal = os.totalmem()
  return { cpu, memUsed: memTotal - os.freemem(), memTotal }
}
