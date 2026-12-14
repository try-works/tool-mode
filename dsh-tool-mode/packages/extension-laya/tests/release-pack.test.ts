/**
 * Release-pack verification (task-126).
 *
 * The extension can be green in the workspace and still ship a broken package:
 * a config file can be left out of files[], a schema can be omitted, a manifest
 * tool can lack an implementation row, or a declared implementation id can be
 * absent from the built entrypoint graph (a declared-but-dead tool).
 *
 * This test asks npm itself what the tarball would contain and inspects the
 * BUILT JavaScript, not the TypeScript sources. It is intentionally a package
 * test so npm test in the extension package includes it.
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

const EXTENSION_DIR = join(import.meta.dirname, '..')
const REPO_ROOT = resolve(EXTENSION_DIR, '..', '..')
const HOST_DIR = join(REPO_ROOT, 'packages', 'dsh-tool-mode')
// SAFETY: this file is the shipped manifest; the fields asserted below are the
// manifest's declared shape, and a malformed manifest is a release failure.
const MANIFEST = JSON.parse(readFileSync(join(EXTENSION_DIR, 'tool-mode.extension.json'), 'utf8')) as Manifest

interface PackedFile { readonly path: string }
interface PackResult { readonly files: readonly string[] }
interface NpmCommand { readonly file: string, readonly args: readonly string[] }
interface ManifestTool {
  readonly name: string
  readonly contractId: string
  readonly contractVersion: string
  readonly inputSchema: string
  readonly outputSchema: string
}
interface ManifestImplementation {
  readonly id: string
  readonly contractId: string
  readonly contractVersion: string
}
interface Manifest {
  readonly tools: readonly ManifestTool[]
  readonly implementations: readonly ManifestImplementation[]
}

function npmCommand(args: readonly string[]): NpmCommand {
  // The Windows sandbox cannot spawn npm.cmd directly (EINVAL); use cmd /c,
  // matching scripts/verify-packed-install.mjs.
  if (process.platform === 'win32') {
    return { file: process.env.ComSpec ?? 'cmd.exe', args: ['/d', '/s', '/c', ['npm', ...args].join(' ')] }
  }
  return { file: 'npm', args }
}

function packDryRun(packageDir: string): PackResult {
  const command = npmCommand(['pack', '--dry-run', '--json', '--ignore-scripts'])
  const result = spawnSync(command.file, command.args, {
    cwd: packageDir,
    encoding: 'utf8',
    timeout: 120_000,
    maxBuffer: 16 * 1024 * 1024,
  })
  const output = String(result.stdout ?? '') + String(result.stderr ?? '')
  assert.equal(result.status, 0, 'npm pack --dry-run failed in ' + packageDir + ':\n' + output.slice(-4000))
  // npm may print notices before the JSON array; parse from the first array.
  const start = output.indexOf('[')
  assert.notEqual(start, -1, 'npm pack --json produced no JSON array:\n' + output.slice(-2000))
  // SAFETY: npm --json emitted an array; the shape is checked immediately below
  // by the length assertion and the files[] use.
  const parsed = JSON.parse(output.slice(start)) as readonly { readonly files?: readonly PackedFile[] }[]
  assert.equal(parsed.length, 1, 'npm pack --json must describe exactly one package')
  return { files: (parsed[0]?.files ?? []).map(file => file.path) }
}

function assertShips(packageName: string, packed: PackResult, required: readonly string[]): void {
  const present = new Set(packed.files)
  const missing = required.filter(path => !present.has(path))
  assert.deepEqual(missing, [], packageName + ' pack is missing required file(s): ' + missing.join(', '))
}

/**
 * Built entrypoint graph: index.js delegates the typed surfaces to
 * typed-decision.js, so a sound dead-tool check follows local relative imports
 * from the built entrypoint rather than requiring every literal in index.js.
 */
function builtClosure(entry: string): readonly { readonly file: string, readonly source: string }[] {
  const seen = new Set<string>()
  const sources: { file: string, source: string }[] = []
  const visit = (file: string): void => {
    const absolute = resolve(file)
    if (seen.has(absolute)) return
    seen.add(absolute)
    const source = readFileSync(absolute, 'utf8')
    sources.push({ file: absolute, source })
    for (const match of source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const target = resolve(dirname(absolute), match[1] ?? '')
      if (existsSync(target) && target.endsWith('.js')) visit(target)
    }
  }
  visit(entry)
  return sources
}

test('the extension tarball ships the manifest, every schema, and both config files', () => {
  const packed = packDryRun(EXTENSION_DIR)
  const schemaNames = readdirSync(join(EXTENSION_DIR, 'schema'))
    .filter(name => name.endsWith('.json'))
    .sort()
  const required = [
    'tool-mode.extension.json',
    ...schemaNames.map(name => 'schema/' + name),
    'config/decision-thresholds.json',
    'config/shadow-graduation.json',
  ]
  assertShips('@try-works/extension-laya', packed, required)
  // Every manifest-declared schema is a real file in the tarball, not just a
  // path in the manifest that the workspace happens to resolve.
  for (const tool of MANIFEST.tools) {
    for (const path of [tool.inputSchema, tool.outputSchema]) {
      assert.ok(path.startsWith('./schema/'), tool.name + ' schema must live under schema/: ' + path)
      assert.ok(packed.files.includes(path.slice(2)), tool.name + ' ships ' + path)
    }
  }
})

test('the host tarball ships the R23 task-shape pattern config', () => {
  const packed = packDryRun(HOST_DIR)
  assertShips('@try-works/dsh-tool-mode', packed, ['config/task-shape-patterns.json'])
})

test('every manifest tool has exactly one matching implementation row', () => {
  const implementations = MANIFEST.implementations
  const seen = new Set<string>()
  for (const tool of MANIFEST.tools) {
    const matches = implementations.filter(implementation =>
      implementation.contractId === tool.contractId
      && implementation.contractVersion === tool.contractVersion)
    assert.equal(matches.length, 1,
      tool.name + ' must have exactly one implementations[] row for ' + tool.contractId + '@' + tool.contractVersion
      + '; found ' + String(matches.length))
    const implementation = matches[0]
    assert.ok(implementation !== undefined)
    assert.equal(seen.has(implementation.id), false, 'implementation id is reused by two tools: ' + implementation.id)
    seen.add(implementation.id)
  }
  // The reverse direction catches an implementation row that is declared but
  // cannot be reached by any manifest tool.
  for (const implementation of implementations) {
    assert.ok(MANIFEST.tools.some(tool =>
      tool.contractId === implementation.contractId
      && tool.contractVersion === implementation.contractVersion),
    'implementation ' + implementation.id + ' has no manifest tool')
  }
})

test('the built entrypoint graph handles every implementation id the manifest declares', () => {
  const entry = join(EXTENSION_DIR, 'lib', 'index.js')
  assert.ok(existsSync(entry), 'lib/index.js must be built before the release-pack test')
  const sources = builtClosure(entry)
  for (const implementation of MANIFEST.implementations) {
    const handled = sources.some(source =>
      source.source.includes("implementationId === '" + implementation.id + "'"))
    assert.ok(handled,
      'built lib/ does not dispatch implementation id ' + implementation.id
      + ' (declared but dead); index.js closure: ' + sources.map(source => relative(EXTENSION_DIR, source.file)).join(', '))
  }
})
