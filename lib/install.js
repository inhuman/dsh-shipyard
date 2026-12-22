import { execFile } from 'node:child_process'
import { chmodSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { inside, probe, publish, requireThat as ensure, sha, SKILLS } from './project.js'

const PRESERVE = new Set(['AGENTS.md', 'CONSTITUTION.md', 'codes.xml', 'README.md', '.gitignore'])
const SKIP = new Set(['.git', '.hg', '.svn', '__pycache__', '.pytest_cache', '.DS_Store'])
const MAX_FILE = 1024 * 1024
const MAX_TOTAL = 16 * 1024 * 1024
const NAME = /^[A-Za-z0-9._-]+$/u

function sensitive(name) {
  return name.startsWith('.env') || ['.ssh', '.aws', '.gnupg', '.kube', '.netrc', '.npmrc', '.pypirc',
    'id_rsa', 'id_ed25519', 'credentials', 'secrets'].includes(name) || /\.(?:key|pem|pfx|p12)$/u.test(name)
}

function cleanSource(source) {
  ensure(typeof source === 'string' && source.trim() && source.length <= 2048 && source.isWellFormed() &&
    !/[\x00-\x1f\x7f]/u.test(source), 'Нужен путь или URL источника Shipyard.')
  return source.trim()
}

function gitUrl(raw) {
  if (raw.startsWith('github:')) {
    const rest = raw.slice('github:'.length)
    ensure(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u.test(rest), 'Неверный github: источник.')
    return `https://github.com/${rest.replace(/\.git$/u, '')}.git`
  }
  if (/^(?:https?|ssh|git|file):\/\//u.test(raw)) {
    ensure(!/\s/u.test(raw), 'URL источника содержит пробелы.')
    if (/^https?:\/\//u.test(raw)) {
      ensure(!/^https?:\/\/[^/]*@/u.test(raw), 'URL с учётными данными не поддерживается.')
    }
    return raw
  }
  if (/^git@[^\s:]+:[^\s]+$/u.test(raw)) return raw
  return null
}

function localPath(root, source) {
  if (source === '~' || source.startsWith('~/')) source = join(homedir(), source.slice(2))
  return isAbsolute(source) ? source : resolve(root, source)
}

function runGit(args, cwd, signal) {
  return new Promise((ok, fail) => {
    execFile('git', args, {
      cwd, timeout: 120000, maxBuffer: 4 * 1024 * 1024, signal,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: 'true' },
    }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr || stdout || error.message).trim().slice(0, 2000)
        fail(new Error(`Не удалось получить Shipyard из Git: ${detail}`))
      } else ok()
    })
  })
}

async function prepare(root, source, signal) {
  const raw = cleanSource(source)
  const url = gitUrl(raw)
  let temp = null
  try {
    if (url) {
      signal?.throwIfAborted()
      temp = mkdtempSync(join(tmpdir(), 'dsh-shipyard-src-'))
      await runGit(['clone', '--depth', '1', '--no-recurse-submodules', url, temp], root, signal)
      return { root: realpathSync(temp), cleanup: () => rmSync(temp, { recursive: true, force: true }) }
    }
    const path = localPath(root, raw)
    let stat
    try { stat = statSync(path) } catch { throw new Error(`Источник не найден: ${raw}`) }
    ensure(stat.isDirectory(), 'Источник должен быть папкой шаблона Shipyard.')
    const real = realpathSync(path)
    ensure(real !== root, 'Источник совпадает с проектом.')
    ensure(!inside(root, real), 'Источник не может находиться внутри устанавливаемого проекта.')
    ensure(!inside(real, root), 'Проект не может находиться внутри папки-источника.')
    return { root: real, cleanup: () => {} }
  } catch (error) {
    if (temp) rmSync(temp, { recursive: true, force: true })
    throw error
  }
}

function readSourceFile(root, file, total) {
  let part = root
  for (const component of file.split('/')) {
    part = join(part, component)
    const entry = lstatSync(part)
    ensure(!entry.isSymbolicLink(), `Источник содержит ссылку: ${file}`)
    if (part !== join(root, file)) ensure(entry.isDirectory(), `Источник: неверный путь ${file}`)
    else ensure(entry.isFile(), `Источник: нужен обычный файл ${file}`)
  }
  const stat = lstatSync(join(root, file))
  ensure(stat.isFile(), `Источник: нужен обычный файл ${file}`)
  ensure(stat.size <= MAX_FILE, `Файл источника слишком велик: ${file}`)
  total.bytes += stat.size
  ensure(total.bytes <= MAX_TOTAL, 'Комплект Shipyard слишком велик.')
  let content
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(join(root, file)))
  } catch {
    throw new Error(`Файл источника не является обычным UTF-8: ${file}`)
  }
  ensure(!content.includes('\0'), `Файл источника содержит NUL: ${file}`)
  return { file, content, executable: Boolean(stat.mode & 0o111) }
}

function walk(root, dir, out, total) {
  let entries
  try { entries = readdirSync(join(root, dir), { withFileTypes: true }) }
  catch { throw new Error(`В источнике нет папки ${dir}.`) }
  entries = entries
    .sort((left, right) => left.name.localeCompare(right.name))
  for (const entry of entries) {
    if (SKIP.has(entry.name) || sensitive(entry.name) || entry.name.endsWith(('.pyc', '.pyo'))) continue
    ensure(NAME.test(entry.name) && entry.name !== '.' && entry.name !== '..',
      `Источник содержит недопустимое имя: ${dir}/${entry.name}`)
    const file = `${dir}/${entry.name}`
    const stat = lstatSync(join(root, file))
    ensure(!stat.isSymbolicLink(), `Источник содержит ссылку: ${file}`)
    if (stat.isDirectory()) walk(root, file, out, total)
    else {
      ensure(stat.isFile(), `Источник: необычный файл ${file}`)
      out.push(readSourceFile(root, file, total))
    }
  }
}

function collect(root, signal) {
  signal?.throwIfAborted()
  const total = { bytes: 0 }
  const files = []
  files.push(readSourceFile(root, 'shipyard', total))
  ensure(files[0].executable, 'В шаблоне shipyard должен быть исполняемым.')
  for (const name of ['AGENTS.md', 'CONSTITUTION.md', 'codes.xml', 'README.md']) {
    files.push(readSourceFile(root, name, total))
  }
  try {
    lstatSync(join(root, '.gitignore'))
    files.push(readSourceFile(root, '.gitignore', total))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  walk(root, '.shipyard', files, total)
  walk(root, '.dsh/skills', files, total)
  const present = new Set(files.map(entry => entry.file))
  for (const name of SKILLS) {
    ensure(present.has(`.dsh/skills/${name}/SKILL.md`), `В источнике нет навыка: ${name}`)
  }
  for (const name of ['.shipyard/common.py', '.shipyard/project.py', '.shipyard/journal.py', '.shipyard/__main__.py']) {
    ensure(present.has(name), `В источнике нет файла: ${name}`)
  }
  const skills = readdirSync(join(root, '.dsh/skills'), { withFileTypes: true })
    .filter(entry => !SKIP.has(entry.name) && !entry.name.startsWith('.'))
  ensure(skills.every(entry => entry.isDirectory() && SKILLS.includes(entry.name)),
    'В источнике есть посторонние навыки: допускается только штатный набор из 11 навыков Shipyard.')
  return files
}

async function targetEntry(ctx, env, file) {
  let part = env.root
  const components = file.split('/')
  for (const [index, component] of components.entries()) {
    part = join(part, component)
    const entry = await ctx.fs.lstat(part, { cwd: env.root }, env.signal)
    if (!entry) break
    ensure(entry.type !== 'symlink', `Небезопасный путь: ${file}`)
    ensure(entry.type === (index === components.length - 1 ? 'file' : 'directory'),
      `Небезопасный путь: ${file}`)
  }
  const target = await ctx.fs.resolve(join(env.root, file), { cwd: env.root, signal: env.signal })
  const entry = await ctx.fs.lstat(file, { cwd: env.root }, env.signal)
  ensure(!entry || entry.type !== 'symlink', `Небезопасный путь: ${file}`)
  const info = await ctx.fs.stat(target, env.signal)
  ensure(!info || info.type === 'file', `Небезопасный путь: ${file}`)
  return { target, info }
}

async function targetHash(ctx, env, file) {
  const { target, info } = await targetEntry(ctx, env, file)
  return info ? sha(await ctx.fs.readBytes(target, env.signal, 4 * 1024 * 1024)) : null
}

async function targetText(ctx, env, file) {
  const { target, info } = await targetEntry(ctx, env, file)
  return info ? ctx.fs.readText(target, env.signal) : ''
}

async function preflight(ctx, env, files) {
  let updating = false
  try {
    const kit = await ctx.fs.lstat('.shipyard', { cwd: env.root }, env.signal)
    updating = Boolean(kit)
  } catch { updating = false }
  if (updating) return
  const conflicts = []
  for (const entry of files) {
    if (PRESERVE.has(entry.file)) continue
    const current = await targetHash(ctx, env, entry.file)
    if (current !== null && sha(entry.content) !== current) conflicts.push(entry.file)
  }
  ensure(!conflicts.length, `В проекте уже есть файлы с такими именами, но нет комплекта .shipyard: ` +
    `${conflicts.slice(0, 6).join(', ')}. Переименуйте или удалите их и повторите установку.`)
  const existing = await targetHash(ctx, env, 'codes.xml')
  const source = files.find(entry => entry.file === 'codes.xml')
  if (existing !== null && existing !== sha(source.content)) {
    ensure(false, 'В проекте уже есть codes.xml без комплекта .shipyard. ' +
      'Shipyard не может проверить чужой реестр; сохраните его отдельно или укажите проект Shipyard.')
  }
}

async function installFiles(ctx, env, files) {
  const sourceAgents = files.find(entry => entry.file === 'AGENTS.md').content
  for (const entry of files) {
    let { file, content, executable } = entry
    const current = await targetHash(ctx, env, file)
    if (PRESERVE.has(file) && current !== null) {
      if (file !== 'AGENTS.md') continue
      const text = await targetText(ctx, env, file)
      if (SKILLS.every(name => text.includes(`](.dsh/skills/${name}/SKILL.md)`))) continue
      content = `${text.replace(/\s*$/u, '')}\n\n---\n\n<!-- Shipyard: инструкции проекта -->\n\n${sourceAgents.trim()}\n`
      executable = false
    }
    if (current !== null && sha(content) === current) {
      if (file === 'shipyard') chmodSync(join(env.root, file), 0o755)
      continue
    }
    await publish(ctx, env, file, content, current)
    if (file === 'shipyard') chmodSync(join(env.root, file), 0o755)
  }
}

export async function installShipyard(ctx, env, source) {
  const prepared = await prepare(env.root, source, env.signal)
  try {
    env.signal?.throwIfAborted()
    await probe(prepared.root, { template: true }, env.signal)
    const files = collect(prepared.root, env.signal)
    await preflight(ctx, env, files)
    await installFiles(ctx, env, files)
    const info = await probe(env.root, {}, env.signal)
    ensure(!info.problems.length, `Shipyard установлен, но проверка проекта не прошла: ${info.problems.join('\n')}`)
    return info
  } finally {
    prepared.cleanup()
  }
}
