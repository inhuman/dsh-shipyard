import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import * as plugin from '../index.js'

const template = resolve(process.env.SHIPYARD_ROOT || join(import.meta.dirname, '../../shipyard'))
assert.ok(process.env.DSH_INSTALL_DIR, 'Set DSH_INSTALL_DIR to apps/cli in a built DSH checkout (see README).')
const req = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
const { Context } = req('@deepseek-ai/cordis')
const { ToolsService } = req('@deepseek-ai/dsh-tools')
const { NativeToolRegistry } = req('../../packages/core/tool-registry-native/lib/index.js')
const { CommandRuntime } = req('../../packages/interaction/commands/lib/index.js')
const { LocalFileSystem } = req('@deepseek-ai/dsh-fs-local')
const { Storage } = req('../../packages/storage/storage/lib/index.js')
const json = req('../../packages/storage/storage-json/lib/index.js')

// Every fixture starts without the kit. `prepare` fills the project root with
// the files the case needs before the plugin is mounted.
async function project(t, prepare) {
  const tmp = realpathSync(tmpdir())
  const dir = mkdtempSync(join(tmp, 'shipyard-install-'))
  const root = join(dir, 'app')
  mkdirSync(root, { recursive: true })
  prepare(root, dir)
  let ctx
  t.after(async () => {
    await ctx?.fiber.dispose()
    rmSync(dir, { recursive: true, force: true })
  })
  const session = {
    id: 'install-session', inheritedEventCount: 0, cwd: root, mode: 'workspace-write',
    get seq() { return 0 }, readEvents: async () => [], append() { return { seq: 0 } },
  }
  const agent = { session, id: 'local' }
  ctx = new Context()
  ctx.provide('systemPrompt', { tools() {} })
  new Storage(ctx)
  json.apply(ctx, { root: join(dir, 'storage') })
  new LocalFileSystem(ctx, { cwd: root, diffBasisMaxBytes: 1048576 })
  new CommandRuntime(ctx)
  new ToolsService(ctx)
  ctx.tools.setRoot(new NativeToolRegistry())
  ctx.provide('workingDirectory', { get: s => s.cwd, host: s => s.host })
  ctx.provide('sandboxPolicy', { resolve: ({ session: s }) => ({ mode: s.mode, workspaceRoot: root }) })
  await ctx.plugin(plugin)
  ctx.tools.register({ name: 'bash', description: 'bash', parameters: { type: 'object', properties: {} },
    output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] }, execute: async () => 'allowed' })
  const signal = AbortSignal.timeout(60000)
  const human = async line => {
    const { result } = await ctx.commands.execute(agent, `/shipyard ${line}`, [], signal)
    if (result.kind === 'error') throw new Error(result.text)
    return JSON.parse(result.text)
  }
  const call = async name => {
    const calls = [{ type: 'tool-call', name, id: 'install-1', arguments: '{}' }]
    const { results: [{ result }] } = await ctx.tools.execute({ agent, calls, signal })
    return result.isError ? { denied: result.content[0].text } : { text: result.content[0].text }
  }
  return { root, dir, ctx, agent, human, call }
}

// A directory with none of the kit. Copies the template's non-tool files so
// the preserved documents are realistic.
function bare(root, extra = {}) {
  for (const name of ['AGENTS.md', 'CONSTITUTION.md', 'codes.xml', 'README.md', '.gitignore']) {
    cpSync(join(template, name), join(root, name))
  }
  for (const [file, content] of Object.entries(extra)) writeFileSync(join(root, file), content)
}

test('install from a local folder deploys the kit but stays opt-out until enabled', async t => {
  const f = await project(t, root => bare(root, { 'AGENTS.md': '# My project\n', 'README.md': 'mine\n' }))
  assert.equal((await f.human('status')).installed, false)
  assert.equal((await f.call('bash')).text, 'allowed')
  const view = await f.human(`install ${template}`)
  // Install deploys the kit but does NOT enable protection (opt-in).
  assert.equal(view.phase, 'off')
  assert.equal(view.installed, true)
  assert.ok(existsSync(join(f.root, '.shipyard/common.py')))
  assert.ok(existsSync(join(f.root, '.dsh/skills/mode-code/SKILL.md')))
  assert.equal(readFileSync(join(f.root, 'README.md'), 'utf8'), 'mine\n')
  const agents = readFileSync(join(f.root, 'AGENTS.md'), 'utf8')
  assert.ok(agents.startsWith('# My project\n'))
  assert.match(agents, /Shipyard/)
  assert.equal((await f.call('bash')).text, 'allowed', 'installed project is not guarded until enabled')
  // Explicit enable now guards it.
  const enabled = await f.human(`enable ${view.token}`)
  assert.equal(enabled.phase, 'idle')
  assert.equal(enabled.enabled, true)
  assert.match((await f.call('bash')).denied, /Shipyard/)
  // A second install while enabled is refused.
  await assert.rejects(f.human(`install ${template}`), /уже подключён/)
})

test('install preserves existing project documents and rejected sources change nothing', async t => {
  const f = await project(t, root => bare(root, {
    'CONSTITUTION.md': 'own constitution\n', 'README.md': 'own readme\n', '.gitignore': 'own-ignore\n',
  }))
  // Bad sources are rejected before any file is written.
  await assert.rejects(f.human(`install ${join(f.dir, 'nope')}`), /не найден/)
  await assert.rejects(f.human(`install ${f.root}`), /совпадает|внутри/)
  const empty = join(f.dir, 'empty')
  mkdirSync(empty)
  await assert.rejects(f.human(`install ${empty}`), /\.shipyard|нет папки/)
  assert.equal(existsSync(join(f.root, '.shipyard')), false)
  assert.equal((await f.call('bash')).text, 'allowed')
  const view = await f.human(`install ${template}`)
  assert.equal(view.phase, 'off')
  assert.equal(view.installed, true)
  assert.equal(readFileSync(join(f.root, 'CONSTITUTION.md'), 'utf8'), 'own constitution\n')
  assert.equal(readFileSync(join(f.root, 'README.md'), 'utf8'), 'own readme\n')
  assert.equal(readFileSync(join(f.root, '.gitignore'), 'utf8'), 'own-ignore\n')
  assert.match(readFileSync(join(f.root, 'AGENTS.md'), 'utf8'), /Shipyard/)
  assert.equal(existsSync(join(f.root, 'codes.xml')), true)
})

test('install rejects conflicting names, accepts Git, and preserves unrelated files', async t => {
  const f = await project(t, root => bare(root, { 'app.py': 'print(1)\n', shipyard: '#!/bin/sh\necho custom\n' }))
  await assert.rejects(f.human(`install ${template}`), /уже есть файлы|shipyard/)
  assert.equal(readFileSync(join(f.root, 'shipyard'), 'utf8'), '#!/bin/sh\necho custom\n')
  assert.equal(existsSync(join(f.root, '.shipyard')), false)
  rmSync(join(f.root, 'shipyard'))
  const repo = join(f.dir, 'template-git')
  cpSync(template, repo, { recursive: true, filter: src => !src.includes('/.git') })
  execFileSync('git', ['init', '-q'], { cwd: repo })
  execFileSync('git', ['add', '-A'], { cwd: repo })
  execFileSync('git', ['-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-qm', 'template'], { cwd: repo })
  const view = await f.human(`install file://${repo}`)
  assert.equal(view.phase, 'off')
  assert.equal(view.installed, true)
  assert.ok(existsSync(join(f.root, '.shipyard/project.py')))
  assert.ok(existsSync(join(f.root, '.dsh/skills/constitution/SKILL.md')))
  assert.equal(readFileSync(join(f.root, 'app.py'), 'utf8'), 'print(1)\n')
  assert.equal(existsSync(join(f.root, '.git')), false)
  assert.equal(readFileSync(join(f.root, 'shipyard'), 'utf8') !== '#!/bin/sh\necho custom\n', true)
})

test('install rejects symlinked sources and non-Shipyard skill sets', async t => {
  const f = await project(t, root => bare(root))
  const bad = join(f.dir, 'bad')
  cpSync(template, bad, { recursive: true, filter: src => !src.includes('/.git') })
  rmSync(join(bad, '.dsh/skills/mode-code'), { recursive: true, force: true })
  symlinkSync(join(template, '.dsh/skills/mode-code'), join(bad, '.dsh/skills/mode-code'))
  await assert.rejects(f.human(`install ${bad}`), /ссылк|битая ссылка/)
  rmSync(join(bad, '.dsh/skills/mode-code'), { recursive: true, force: true })
  await assert.rejects(f.human(`install ${bad}`), /битая ссылка|навык/)
  // A foreign skill is a valid template for the validator but not for the
  // installer: only the exact 11-skill set may be deployed.
  cpSync(join(template, '.dsh/skills/mode-code'), join(bad, '.dsh/skills/mode-code'), { recursive: true })
  mkdirSync(join(bad, '.dsh/skills/unrelated'))
  writeFileSync(join(bad, '.dsh/skills/unrelated/SKILL.md'), '---\nname: unrelated\ndescription: x\n---\n')
  await assert.rejects(f.human(`install ${bad}`), /посторонние навыки/)
  assert.equal(existsSync(join(f.root, '.shipyard')), false)
  assert.equal((await f.call('bash')).text, 'allowed')
})
