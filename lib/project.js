import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const sha = data => createHash('sha256').update(data).digest('hex')
export const digest = value => sha(JSON.stringify(value))
export const SKILLS = ['autonomous-review', 'constitution', 'delivery', 'mode-architect', 'mode-code',
  'mode-consolidate', 'mode-review', 'orchestration', 'review-bundle', 'roles', 'semantic-template']
export function requireThat(value, message) {
  if (!value) throw new Error(message)
}

export function inside(root, path) {
  const suffix = relative(root, path)
  return suffix !== '..' && !suffix.startsWith('..' + sep) && !isAbsolute(suffix)
}

export function rootFor(ctx, session) {
  requireThat(session && !ctx.workingDirectory.host(session), 'Shipyard: нужна локальная сессия DSH.')
  const root = realpathSync(ctx.workingDirectory.get(session))
  requireThat(root !== '/' && ctx.fs.processPathFromHostPath(root) === root,
    'Shipyard: нужен локальный проект, доступный файловой системе DSH.')
  return root
}

function safeDir(path) {
  const entry = lstatSync(path)
  return !entry.isSymbolicLink() && entry.isDirectory()
}

function safeFile(path) {
  const entry = lstatSync(path)
  return !entry.isSymbolicLink() && entry.isFile()
}

// Auto-activation is keyed by the Shipyard project marker, not by a complete
// kit: a damaged kit must fail closed (guarded, with a reachable disable),
// never silently turn protection off. The template probe still decides whether
// a project can be initialized.
export function shipyardProject(root) {
  try {
    if (!root || root === '/') return false
    if (!(safeDir(join(root, '.shipyard')) &&
      (safeFile(join(root, 'shipyard')) || safeFile(join(root, '.shipyard', 'common.py')) ||
        safeFile(join(root, '.shipyard', '__main__.py'))))) return false
    // A nested DSH session's cwd is often a subfolder of the project. Walk up
    // to the nearest project root, but never past a recorded Shipyard state:
    // an opted-out project must stop inheritance from its parent.
    return true
  } catch {
    return false
  }
}

// Nearest recorded Shipyard project from `path` upward, bounded below the
// filesystem root. `recorded` reports whether a directory already has plugin
// state (including an explicit opt-out). The project marker alone never guards:
// protection is opt-in, so a marker without a recorded state does not inherit
// nor protect anything.
export function findShipyardRoot(path, recorded) {
  let dir = path
  for (let depth = 0; depth < 128; depth++) {
    if (recorded(dir)) return dir
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

// Match the exclusions in Shipyard's full snapshot; never grant a glob, an
// alternate spelling of a path or access to the runner, policy or evidence.
const blocked = new Set(['.', '..', '.git', '.hg', '.svn', '.dsh', '.shipyard', '.venv', '__pycache__',
  '.pytest_cache', 'node_modules', 'dist', 'build', 'target', 'vendor', '.ssh', '.aws', '.gnupg', '.kube',
  'credentials', 'secrets', '.netrc', '.npmrc', '.pypirc', 'id_rsa', 'id_ed25519', 'CONSTITUTION.md',
  'codes.xml', 'shipyard', 'roles.xml'])

export function checkFile(file) {
  requireThat(typeof file === 'string' && file.length <= 512 && !/[\x00-\x1f\x7f\\:*?\[\]~]/u.test(file) &&
    !/^(?:var|reports\/review)(?:\/|$)/u.test(file) && !/\.py[co]$/u.test(file) &&
    file.split('/').every(part => part && part.trim() === part && !blocked.has(part) &&
      !part.startsWith('.env') && !/\.(?:key|pem|pfx|p12)$/u.test(part)), `Недопустимый путь: ${file}`)
}

const adapter = fileURLToPath(new URL('./adapter.py', import.meta.url))

export function probe(root, input = {}, signal) {
  return new Promise((ok, fail) => {
    const child = execFile('/usr/bin/python3', ['-ISB', adapter], {
      cwd: root, env: { LANG: 'C.UTF-8' }, timeout: 30000, maxBuffer: 16 * 1024 * 1024, signal,
    }, (error, stdout) => {
      if (error) return fail(error)
      try {
        const info = JSON.parse(stdout)
        if (info.error) throw new Error(info.error)
        ok(info)
      } catch (e) { fail(e) }
    })
    child.stdin.on('error', fail)
    child.stdin.end(JSON.stringify(input))
  })
}

export async function publish(ctx, { session, signal, root }, file, content, expected) {
  const fs = ctx.fs
  const path = join(root, file)
  const parent = await fs.resolve(root, { signal })
  const target = await fs.resolve(path, { cwd: root, signal })
  requireThat(fs.contains(parent, target) && fs.processPath(target) === path, 'Путь выходит за пределы проекта.')
  let part = root
  for (const component of file.split('/')) {
    part = join(part, component)
    const entry = await fs.lstat(part, { cwd: root }, signal)
    requireThat(!entry || entry.type === (part === path ? 'file' : 'directory'), `Небезопасный путь: ${part}`)
  }
  const info = await fs.stat(target, signal)
  const actual = info ? sha(await fs.readBytes(target, signal, 4 * 1024 * 1024)) : null
  requireThat(actual === expected, 'Файл изменился. Перечитайте его и вызовите shipyard_impact.')
  const intent = info ? { kind: 'replaceIfVersion', version: info.version } : { kind: 'createIfAbsent' }
  const policy = ctx.sandboxPolicy.resolve({ session })
  requireThat(rootFor(ctx, session) === root && (policy.mode === 'danger-full-access' ||
    (policy.mode === 'workspace-write' && inside(resolve(policy.workspaceRoot), path))),
  'Запись запрещена текущей политикой DSH или изменился рабочий каталог.')
  signal?.throwIfAborted()
  if (info) requireThat(lstatSync(path).nlink === 1, 'Нельзя писать в файл с несколькими ссылками.')
  await fs.writeText(target, content, intent, signal, policy)
}
