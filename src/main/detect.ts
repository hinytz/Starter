import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { Command } from '../shared/types'

const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'release', 'target', 'vendor', 'coverage', 'bin', 'obj'])
const SCRIPTS = ['dev', 'start', 'serve', 'preview', 'web', 'android', 'ios']
type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun'

interface PackageJson {
  scripts?: Record<string, string>
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  workspaces?: string[] | { packages?: string[] }
}

export function detectCommands(root: string): Command[] {
  const found = new Map<string, Command>()
  const rootManager = packageManager(root, 'npm')
  const members = workspaceDirs(root)
  for (const cwd of projectDirs(root)) {
    const dir = join(root, cwd)
    const add = (name: string, command: string) => {
      const id = `d:${cwd}:${command}`
      found.set(id, { id, name, command, cwd, env: {}, source: 'detected' })
    }
    detectNode(dir, packageManager(dir, rootManager), members.has(cwd), add)
    detectOther(dir, cwd === '', add)
  }
  return [...found.values()]
}

type Add = (name: string, command: string) => void

function detectNode(dir: string, manager: PackageManager, member: boolean, add: Add): void {
  const pkg = readPackage(dir)
  if (!pkg) return
  const scripts = pkg.scripts ?? {}
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const run = manager === 'yarn' ? 'yarn' : `${manager} run`

  // Installing at the root covers every workspace member.
  if (!member && (pkg.workspaces || Object.keys(deps).length)) add('install', `${manager} install`)

  for (const name of SCRIPTS) {
    if (scripts[name]) add(name, `${run} ${name}`)
  }
  // Variants such as dev:web or start:api.
  for (const name of Object.keys(scripts)) {
    if (/^(dev|start|serve):/.test(name)) add(name, `${run} ${name}`)
  }

  const covered = (tool: RegExp) => Object.values(scripts).some((s) => tool.test(s))
  if (deps.expo) {
    if (!Object.values(scripts).some((s) => s.trim() === 'expo start')) add('expo start', 'npx expo start')
  } else if (deps.next) {
    if (!covered(/\bnext (dev|start)\b/)) add('next dev', 'npx next dev')
  } else if (deps.vite) {
    if (!covered(/\b(vite|astro|remix|nuxt)\b/)) add('vite', 'npx vite')
  } else if (deps['@angular/core']) {
    if (!covered(/\bng serve\b/)) add('ng serve', 'npx ng serve')
  } else if (deps['@nestjs/core']) {
    if (!covered(/\bnest start\b/)) add('nest start', 'npx nest start --watch')
  } else if (deps['react-native']) {
    if (!covered(/\breact-native start\b/)) add('metro', 'npx react-native start')
  }
}

function detectOther(dir: string, isRoot: boolean, add: Add): void {
  const has = (...names: string[]) => names.some((n) => existsSync(join(dir, n)))
  const read = (name: string) => readText(join(dir, name))
  let files: string[] = []
  try {
    files = readdirSync(dir)
  } catch {
    return
  }

  if (has('docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml')) {
    add('compose up', 'docker compose up')
  }

  const hasVenv = has('.venv/Scripts/python.exe', 'venv/Scripts/python.exe')
  if (has('requirements.txt')) {
    // Without a virtual environment, make one rather than install into the system Python.
    add('pip install', hasVenv ? `${has('.venv/Scripts/python.exe') ? '.venv' : 'venv'}\\Scripts\\python -m pip install -r requirements.txt` : 'python -m venv .venv && .venv\\Scripts\\python -m pip install -r requirements.txt')
  }
  if (has('composer.json')) add('composer install', 'composer install')
  if (has('Gemfile')) add('bundle install', 'bundle install')

  const venv = has('.venv/Scripts/python.exe') ? '.venv\\Scripts\\python' : has('venv/Scripts/python.exe') ? 'venv\\Scripts\\python' : 'python'
  if (has('manage.py')) {
    add('django', `${venv} manage.py runserver`)
  } else {
    const python = `${read('requirements.txt')}\n${read('pyproject.toml')}`.toLowerCase()
    const module = ['main.py', 'app.py', 'app/main.py', 'src/main.py'].find((f) => has(f))?.replace(/\.py$/, '').replace('/', '.')
    if (/\bfastapi\b/.test(python)) add('uvicorn', `${venv} -m uvicorn ${module ?? 'main'}:app --reload`)
    else if (/\bflask\b/.test(python)) add('flask', `${venv} -m flask --app ${module ?? 'app'} run --debug`)
  }

  if (has('pubspec.yaml') && /\bflutter\b/.test(read('pubspec.yaml'))) {
    add('pub get', 'flutter pub get')
    add('flutter run', 'flutter run')
  }
  if (has('Cargo.toml') && /^\[package\]/m.test(read('Cargo.toml'))) add('cargo run', 'cargo run')
  if (has('go.mod') && has('main.go')) add('go run', 'go run .')
  if (files.some((f) => f.endsWith('.csproj'))) add('dotnet watch', 'dotnet watch run')
  if (has('artisan')) add('artisan serve', 'php artisan serve')
  if (has('bin/rails')) add('rails server', 'ruby bin/rails server')
  if (has('deno.json', 'deno.jsonc')) {
    const task = /"(dev|start)"\s*:/.exec(read('deno.json') || read('deno.jsonc'))?.[1]
    if (task) add(`deno ${task}`, `deno task ${task}`)
  }
  if (/spring/i.test(read('build.gradle') + read('build.gradle.kts'))) {
    add('spring boot', has('gradlew.bat') ? 'gradlew.bat bootRun' : 'gradle bootRun')
  }
  if (/spring-boot/i.test(read('pom.xml'))) {
    add('spring boot', has('mvnw.cmd') ? 'mvnw.cmd spring-boot:run' : 'mvn spring-boot:run')
  }
  if (isRoot && has('index.html') && !has('package.json')) add('static server', 'npx serve .')
}

/** The root ('') plus first-level folders and workspace packages, relative with forward slashes. */
function projectDirs(root: string): string[] {
  const dirs = new Set([''])
  const pkg = readPackage(root)
  // The native folders of a React Native app are build inputs, not separate projects.
  const mobile = Boolean(pkg?.dependencies?.expo || pkg?.dependencies?.['react-native'])
  const visible = (name: string) => !name.startsWith('.') && !SKIP.has(name) && !(mobile && (name === 'android' || name === 'ios'))

  for (const name of subfolders(root)) if (visible(name)) dirs.add(name)
  for (const dir of workspaceDirs(root)) dirs.add(dir)
  return [...dirs]
}

/** The folders named as workspace packages by package.json or pnpm. */
function workspaceDirs(root: string): Set<string> {
  const dirs = new Set<string>()
  const pkg = readPackage(root)
  const workspaces = Array.isArray(pkg?.workspaces) ? pkg.workspaces : (pkg?.workspaces?.packages ?? [])
  const pnpm = [...readText(join(root, 'pnpm-workspace.yaml')).matchAll(/^\s*-\s*['"]?([^'"#\r\n]+)/gm)].map((m) => m[1].trim())
  for (const pattern of [...workspaces, ...pnpm]) {
    if (pattern.startsWith('!')) continue
    const clean = pattern.replace(/\/\*{1,2}$/, '')
    if (clean === pattern) {
      if (existsSync(join(root, clean))) dirs.add(clean)
    } else {
      for (const name of subfolders(join(root, clean))) if (!name.startsWith('.') && !SKIP.has(name)) dirs.add(`${clean}/${name}`)
    }
  }
  return dirs
}

function subfolders(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return []
  }
}

function packageManager(dir: string, fallback: PackageManager): PackageManager {
  const has = (name: string) => existsSync(join(dir, name))
  if (has('pnpm-lock.yaml')) return 'pnpm'
  if (has('yarn.lock')) return 'yarn'
  if (has('bun.lock') || has('bun.lockb')) return 'bun'
  if (has('package-lock.json')) return 'npm'
  return fallback
}

function readText(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

function readPackage(dir: string): PackageJson | null {
  try {
    return JSON.parse(readText(join(dir, 'package.json')).replace(/^﻿/, ''))
  } catch {
    return null
  }
}

/** Keeps the user's edits and hidden commands, adds what is new, drops what disappeared. */
export function mergeCommands(current: Command[], detected: Command[]): Command[] {
  const ids = new Set(detected.map((c) => c.id))
  const kept = current.filter((c) => c.source === 'custom' || ids.has(c.id))
  const known = new Set(current.map((c) => c.id))
  return [...kept, ...detected.filter((c) => !known.has(c.id))]
}

const ICON_PLACES = [
  'assets/images/icon.png', 'assets/icon.png', 'public/favicon.ico', 'public/favicon.png', 'public/favicon.svg',
  'public/icon.png', 'public/logo.png', 'app/favicon.ico', 'src/app/favicon.ico', 'static/favicon.png',
  'static/favicon.ico', 'build/icon.png', 'favicon.ico', 'favicon.png', 'favicon.svg', 'icon.png'
]
const MIME: Record<string, string> = { '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' }

export function findIcon(root: string): string | null {
  for (const cwd of projectDirs(root)) {
    for (const place of ICON_PLACES) {
      const file = join(root, cwd, place)
      try {
        if (statSync(file).size > 400_000) continue
        return `data:${MIME[extname(file)]};base64,${readFileSync(file).toString('base64')}`
      } catch {
        // Not there.
      }
    }
  }
  return null
}
