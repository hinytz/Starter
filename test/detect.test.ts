import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { detectCommands, findIcon, mergeCommands } from '../src/main/detect'

const roots: string[] = []

function fixture(files: Record<string, string | object>): string {
  const root = mkdtempSync(join(tmpdir(), 'starter-detect-'))
  roots.push(root)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), typeof content === 'string' ? content : JSON.stringify(content))
  }
  return root
}

const lines = (root: string) => detectCommands(root).map((c) => (c.cwd ? `${c.cwd}> ${c.command}` : c.command))

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('detectCommands', () => {
  it('offers the scripts of a Vite app without duplicating vite', () => {
    const root = fixture({ 'package.json': { scripts: { dev: 'vite', preview: 'vite preview', build: 'vite build' }, devDependencies: { vite: '^8' } } })
    expect(lines(root)).toEqual(['npm install', 'npm run dev', 'npm run preview'])
  })

  it('uses the package manager named by the lockfile', () => {
    const root = fixture({ 'package.json': { scripts: { dev: 'node s.js' } }, 'pnpm-lock.yaml': '' })
    expect(lines(root)).toEqual(['pnpm run dev'])
    const yarn = fixture({ 'package.json': { scripts: { dev: 'node s.js' } }, 'yarn.lock': '' })
    expect(lines(yarn)).toEqual(['yarn dev'])
  })

  it('adds npx expo start and ignores the native folders', () => {
    const root = fixture({
      'package.json': { scripts: { android: 'expo run:android' }, dependencies: { expo: '^55' } },
      'android/build.gradle': 'org.springframework'
    })
    expect(lines(root)).toEqual(['npm install', 'npm run android', 'npx expo start'])
  })

  it('finds apps in workspaces and first-level folders', () => {
    const root = fixture({
      'package.json': { workspaces: ['apps/*'], scripts: {} },
      'package-lock.json': '{}',
      'apps/web/package.json': { scripts: { dev: 'next dev' } },
      'api/manage.py': '',
      'node_modules/x/package.json': { scripts: { dev: 'no' } }
    })
    expect(lines(root).sort()).toEqual(['api> python manage.py runserver', 'apps/web> npm run dev', 'npm install'])
  })

  it('recognises other ecosystems', () => {
    const root = fixture({
      'docker-compose.yml': '',
      'requirements.txt': 'fastapi\nuvicorn',
      'app/main.py': '',
      '.venv/Scripts/python.exe': '',
      'rust/Cargo.toml': '[package]\nname = "x"',
      'mobile/pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter',
      'net/App.csproj': ''
    })
    expect(lines(root).sort()).toEqual([
      '.venv\\Scripts\\python -m pip install -r requirements.txt',
      '.venv\\Scripts\\python -m uvicorn app.main:app --reload',
      'docker compose up',
      'mobile> flutter pub get',
      'mobile> flutter run',
      'net> dotnet watch run',
      'rust> cargo run'
    ])
  })

  it('offers installing where there is something to install', () => {
    const root = fixture({
      'web/package.json': { dependencies: { left: '1' } },
      'web/yarn.lock': '',
      'empty/package.json': { scripts: {} },
      'py/requirements.txt': 'requests'
    })
    expect(lines(root).sort()).toEqual(['py> python -m venv .venv && .venv\\Scripts\\python -m pip install -r requirements.txt', 'web> yarn install'])
  })

  it('survives a broken package.json', () => {
    expect(lines(fixture({ 'package.json': '{ nope' }))).toEqual([])
  })
})

describe('mergeCommands', () => {
  it('keeps hidden and custom commands, adds new ones and drops stale ones', () => {
    const base = { name: 'n', command: 'c', cwd: '', env: {} }
    const current = [
      { ...base, id: 'd:a', source: 'detected' as const, hidden: true },
      { ...base, id: 'd:gone', source: 'detected' as const },
      { ...base, id: 'mine', source: 'custom' as const }
    ]
    const found = [
      { ...base, id: 'd:a', source: 'detected' as const },
      { ...base, id: 'd:new', source: 'detected' as const }
    ]
    const merged = mergeCommands(current, found)
    expect(merged.map((c) => c.id)).toEqual(['d:a', 'mine', 'd:new'])
    expect(merged[0].hidden).toBe(true)
  })
})

describe('findIcon', () => {
  it('returns the favicon as a data URL', () => {
    const root = fixture({ 'web/public/favicon.svg': '<svg/>' })
    expect(findIcon(root)).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(findIcon(fixture({}))).toBeNull()
  })
})
