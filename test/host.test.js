import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, linkSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import * as plugin from '../index.js'
import { sha } from '../lib/project.js'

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

const request = { id: 'req.app.echo', text: 'Верни строку «да».' }
const spec = { id: 'spec.app.echo', text: 'stdout = "да" & LF', proof: 'test' }
const decision = { id: 'decision.app.runtime', text: 'Использовать Python.' }
const scope = { files: ['app.py', 'AGENTS.md'], questions: [] }
const xml = `<folder path="." purpose="Команды">
  <module id="app" file="app.py">
    <purpose>Ответ</purpose><flow>Вывод строки</flow>
    <map><entry name="main"/></map>
    <invariants><invariant id="echo" checks="main" accepts="spec.app.echo" proof="test">да</invariant></invariants>
    <links><req>req.app.echo</req><spec>spec.app.echo</spec><decision>decision.app.runtime</decision></links>
  </module>
</folder>`

async function fixture(t) {
  const tmp = realpathSync(tmpdir())
  const dir = mkdtempSync(join(tmp, 'shipyard-host-'))
  const root = join(dir, 'service')
  let ctx
  t.after(async () => {
    await ctx?.fiber.dispose()
    assert.equal(dirname(realpathSync(dir)), tmp)
    assert.equal(realpathSync(dir), dir)
    rmSync(dir, { recursive: true })
  })
  for (const name of ['shipyard', '.shipyard', '.dsh/skills', 'AGENTS.md', 'CONSTITUTION.md', 'codes.xml']) {
    cpSync(join(template, name), join(root, name), { recursive: true })
  }
  const path = file => join(root, file)
  const read = file => readFileSync(path(file), 'utf8')
  const write = (file, value) => writeFileSync(path(file), value)
  const cli = (...args) => execFileSync(path('shipyard'), args, { cwd: root, encoding: 'utf8', timeout: 5000 }).trim()
  const signal = AbortSignal.timeout(60000)
  const events = []
  const session = {
    id: 'test-session', inheritedEventCount: 0, cwd: root, mode: 'workspace-write',
    get seq() { return events.length }, readEvents: async (start, end) => events.slice(start, end),
    append(type, data) { const event = { seq: events.length, type, data }; events.push(event); return event },
  }
  const agent = { session, id: 'local' }
  const message = (text, kind = 'user') => session.append('user/message', { source: { kind }, content: [{ type: 'text', text }] })
  message(request.text)
  async function restart() {
    await ctx?.fiber.dispose()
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
    assert.equal(ctx.tools.getAll(agent).length, 11)
    for (const name of ['bash', 'write', 'apply_patch', 'terminal_open', 'subagent', 'unknown_writer', 'read']) {
      ctx.tools.register({ name, description: name, parameters: { type: 'object', properties: {} },
        output: { schema: { type: 'string' }, render: (_, text) => [{ type: 'text', text }] },
        execute: async () => 'allowed' })
    }
  }
  await restart()
  let i = 0
  async function call(name, args = {}) {
    const calls = [{ type: 'tool-call', name, id: `test-${++i}`, arguments: JSON.stringify(args) }]
    const { results: [{ result }] } = await ctx.tools.execute({ agent, calls, signal })
    const text = result.content[0].text
    if (result.isError) throw new Error(text)
    return text
  }
  async function tool(name, args) {
    const result = JSON.parse(await call('shipyard_' + name, args))
    assert.equal('token' in result, false)
    return result
  }
  async function human(action = 'status', token = '', reason = '') {
    const { result } = await ctx.commands.execute(agent, `/shipyard ${action} ${token} ${reason}`, [], signal)
    if (result.kind === 'error') throw new Error(result.text)
    return JSON.parse(result.text)
  }
  async function enable() {
    const view = await human()
    return view.phase === 'off' ? human('enable', view.token) : view
  }
  async function draft() {
    await enable()
    await tool('request', request)
    await tool('spec', spec)
    await tool('decision', decision)
  }
  async function start() {
    await draft()
    await tool('submit', scope)
    await human('approve', (await human()).token)
    await tool('start')
  }
  async function implement() {
    await start()
    const result = await tool('write', { file: 'app.py', content: 'print("да")\n', expected: 'new' })
    assert.deepEqual(result.unlinked, ['app.py'])
    const before = read('AGENTS.md')
    const { expected } = await tool('impact', { file: 'AGENTS.md' })
    assert.equal(expected, sha(before))
    const linked = await tool('link', { file: 'AGENTS.md', expected, xml })
    assert.deepEqual(linked.problems, [])
    assert.ok(read('AGENTS.md').startsWith(before))
  }
  function run(id, signal = 'ok', partial = false) {
    const state = cli('snapshot', id, ...partial ? ['app.py'] : [])
    const value = execFileSync('/usr/bin/python3', ['-ISB', 'app.py'], { cwd: root, timeout: 3000, encoding: 'utf8' })
    assert.equal(value, 'да\n')
    const file = `var/journal/${id}/stdout`
    write(file, value)
    const row = { run: id, seq: 1, state, claim: spec.id, rev: 1, at: 'app.main', invariant: 'echo', role: 'test', proof: 'test',
      attrs: { command: '/usr/bin/python3 -ISB app.py', before: 'start', input: '', expected: 'да\n', value,
        result: `${file}#L1`, ...(signal === 'ok' ? {} : { reason: 'control case' }) }, signal }
    write(`var/journal/${id}.jsonl`, JSON.stringify(row) + '\n')
    return state
  }
  return { root, dir, path, read, write, cli, session, restart, message, call, tool, human, enable, draft, start, implement, run }
}

test('real DSH registration, opt-in guarded calls, restoration and opt-out', async t => {
  const f = await fixture(t)
  // Opt-in: a project with the Shipyard marker is NOT guarded until a human
  // explicitly enables it. Tool calls succeed before that.
  f.session.cwd = f.root
  assert.equal(await f.call('bash'), 'allowed')
  const before = await f.human()
  assert.equal(before.phase, 'off')
  assert.equal(before.installed, true)
  // Enable is explicit and versioned by the status token.
  const enabled = await f.human('enable', before.token)
  assert.equal(enabled.phase, 'idle')
  // Now guarded: shell and writers are blocked, reads still allowed.
  for (const name of ['write', 'apply_patch', 'bash', 'terminal_open', 'subagent', 'unknown_writer']) {
    await assert.rejects(f.call(name), /Shipyard/)
  }
  assert.equal(await f.call('read'), 'allowed')
  // Nested directory inherits protection from its recorded root.
  f.session.cwd = f.path('.shipyard')
  const nested = await f.human()
  assert.equal(nested.phase, 'nested')
  assert.equal(nested.owner, f.root)
  await assert.rejects(f.call('bash'), /Shipyard/)
  await assert.rejects(f.tool('request', request), /Shipyard/)
  // Outside the project remains unguarded.
  f.session.cwd = f.dir
  assert.equal(await f.call('bash'), 'allowed')
  // Remote host sessions are not guarded.
  f.session.cwd = f.root
  f.session.host = { id: 'remote', cwd: f.root }
  assert.equal(await f.call('bash'), 'allowed')
  f.session.host = undefined
  // Damaged kit keeps the enabled record guarded (fail closed) and reports it.
  f.write('.shipyard/common.py', 'raise Exception("not trusted")')
  const broken = await f.human()
  assert.equal(broken.phase, 'stale')
  assert.match(broken.problems[0], /версия валидатора/)
  await assert.rejects(f.call('bash'), /Shipyard/)
  // Explicit disable must stay reachable even with a damaged kit.
  await f.human('disable', broken.token)
  await f.restart()
  assert.equal(await f.call('bash'), 'allowed')
  const off = await f.human()
  assert.equal(off.phase, 'off')
  assert.equal(off.installed, true)
  assert.equal(await f.call('bash'), 'allowed', 'a disabled project stays unguarded')
  // Re-enable on a damaged kit fails and leaves the explicit opt-out in place.
  await assert.rejects(f.human('enable', off.token), /версия валидатора/)
  assert.equal((await f.human()).phase, 'off', 'failed enable leaves the explicit opt-out in place')
  assert.equal(await f.call('bash'), 'allowed', 'failed enable must not open the guard')
})

test('approval → controlled change → full CLI proof → human acceptance → regression', async t => {
  const f = await fixture(t)
  await f.implement()
  const state = f.run('success')
  const checked = await f.tool('verify', { run: 'success' })
  assert.deepEqual(checked.problems, [])
  assert.equal(checked.phase, 'checked')
  assert.equal(checked.evidence.state, state)
  await f.tool('review', { summary: 'Проверен вывод. Решение соблюдено.' })
  await f.restart()
  const review = await f.human()
  assert.equal(review.phase, 'review')
  const accepted = await f.human('accept', review.token)
  assert.deepEqual(accepted.problems, [])
  assert.equal(accepted.phase, 'verified')
  assert.equal(accepted.state, state)
  assert.equal(f.read('codes.xml').match(/status="verified"/g).length, 3)
  assert.match(f.cli('check', '--run', 'success'), /spec.app.echo@1: ok/)
  f.message('Добавь параметр.')
  await f.tool('request', { id: 'req.app.option', text: 'Добавь параметр.' })
  await f.tool('spec', { ...spec, id: 'spec.app.option' })
  const next = await f.tool('submit', scope)
  assert.deepEqual(next.regression.sort(), [decision.id, spec.id])
  assert.deepEqual(next.requests, [request.id, 'req.app.option'])
  await f.human('approve', (await f.human()).token)
  await f.tool('start')
  const link = async xml => f.tool('link', { file: 'AGENTS.md', expected: sha(f.read('AGENTS.md')), xml })
  const both = xml.replace('</links>', '<req>req.app.option</req><spec>spec.app.option</spec></links>')
    .replace('</invariants>', '<invariant id="option" checks="main" accepts="spec.app.option" proof="test">да</invariant></invariants>')
  const removed = await link(both.replace('id="echo"', 'id="renamed"'))
  assert.match(removed.problems.join(), /Удалена прежняя связь/)
  assert.deepEqual((await link(both)).problems, [])
  f.run('regression')
  const journal = 'var/journal/regression.jsonl'
  const row = JSON.parse(f.read(journal))
  f.write(journal, JSON.stringify({ ...row, invariant: 'option', claim: 'spec.app.option' }) + '\n')
  assert.match((await f.tool('verify', { run: 'regression' })).problems.join(), /spec.app.echo@1: gap/)
})

test('provenance, revisions, questions and human-only versioned approval', async t => {
  const f = await fixture(t)
  await f.enable()
  f.message('invented', 'tool')
  await assert.rejects(f.tool('request', { ...request, text: 'invented' }), /цитата/)
  f.session.inheritedEventCount = 1
  await assert.rejects(f.tool('request', request), /цитата/)
  f.message(request.text)
  await f.tool('request', request)
  await assert.rejects(f.tool('submit', scope), /критерий/)
  await assert.rejects(f.tool('spec', { ...spec, rev: '9' }))
  await assert.rejects(f.tool('spec', { ...spec, status: 'verified' }))
  await f.tool('spec', spec)
  const draft = await f.tool('submit', { ...scope, questions: ['Формат?'] })
  assert.equal(draft.phase, 'draft')
  await assert.rejects(f.human('approve', (await f.human()).token), /pending/)
  const original = f.read('codes.xml')
  await f.tool('submit', scope)
  const pending = await f.human()
  await assert.rejects(f.tool('approve', { token: pending.token }))
  await assert.rejects(f.tool('start'), /accepted/)
  await f.human('return', pending.token, 'Уточни критерий')
  assert.equal((await f.tool('status')).feedback, 'Уточни критерий')
  const revised = { ...spec, proof: 'observe' }
  await f.tool('spec', revised)
  await f.tool('spec', revised)
  assert.equal((await f.tool('submit', scope)).checks[0].rev, '2')
  await assert.rejects(f.human('approve', pending.token), /устарела/)
  const current = (await f.human()).token
  const replies = await Promise.allSettled([f.human('approve', current), f.human('approve', current)])
  assert.equal(replies.filter(r => r.status === 'fulfilled').length, 1)
  await f.restart()
  f.write('external.txt', 'changed')
  assert.equal((await f.tool('status')).phase, 'stale')
  await assert.rejects(f.tool('start'), /списка: external.txt/)
  assert.equal(f.read('codes.xml'), original)
  await f.human('return', (await f.human()).token, 'Перепроверь изменения')
  await f.tool('submit', scope)
  await assert.rejects(f.human('approve', (await f.human()).token), /списка/)
})

test('path and write boundaries, sandbox, CAS and post-approval hard links', async t => {
  const f = await fixture(t)
  await f.draft()
  for (const file of ['../foo', '/root', 'x//file', 'codes.xml', 'shipyard', '.dsh/skills/a', 'var/journal/r',
    'src/*.py', 'a/.git/config', '.shipyard/x', '.env.local', 'credentials/x', 'roles.xml', 'CONSTITUTION.md']) {
    await assert.rejects(f.tool('submit', { ...scope, files: [file] }), /путь/)
  }
  symlinkSync(f.dir, f.path('node_modules'))
  await assert.rejects(f.tool('submit', { ...scope, files: ['node_modules/x'] }), /путь/)
  await f.tool('submit', scope)
  await f.human('approve', (await f.human()).token)
  f.session.mode = 'read-only'
  await assert.rejects(f.tool('start'), /политикой/)
  f.session.mode = 'workspace-write'
  await f.tool('start')
  const input = { file: 'app.py', expected: 'new', content: 'first' }
  await assert.rejects(f.tool('write', { ...input, file: 'other' }), /не согласован/)
  await assert.rejects(f.tool('write', { ...input, file: 'AGENTS.md' }), /только карта/)
  await assert.rejects(f.tool('link', { file: 'AGENTS.md', expected: sha(f.read('AGENTS.md')), xml: xml + '\n```' }), /без Markdown/)
  await f.tool('write', input)
  await assert.rejects(f.tool('write', input), /изменился/)
  linkSync(f.path(input.file), join(f.dir, 'alias'))
  await assert.rejects(f.tool('write', { ...input, expected: sha('first'), content: 'second' }), /ссылк/)
  assert.equal(f.read(input.file), 'first')
})

test('partial manifests, negative signals, stale results and human return', async t => {
  const f = await fixture(t)
  await f.implement()
  await assert.rejects(f.tool('review', { summary: 'ok' }), /checked/)
  for (const [run, reason] of [['partial', /полный снимок/], ['gap', /gap/], ['fault', /fault/]]) {
    f.run(run, run === 'partial' ? 'ok' : run, run === 'partial')
    const failed = await f.tool('verify', { run })
    assert.equal(failed.phase, 'active')
    assert.match(failed.problems.join(), reason)
    assert.match((await f.human()).problems.join(), reason)
    await assert.rejects(f.tool('verify', { run }), /использован/)
  }
  f.run('ok')
  await f.tool('verify', { run: 'ok' })
  await f.tool('review', { summary: 'Проверено' })
  const review = await f.human()
  await assert.rejects(f.tool('verify', { run: 'reopen' }), /review/)
  for (const file of ['app.py', 'var/journal/ok/stdout', 'var/journal/ok.jsonl', 'codes.xml']) {
    const original = f.read(file)
    f.write(file, original + ' ')
    const stale = await f.human()
    assert.equal(stale.phase, 'stale', file)
    assert.equal(stale.evidence, null)
    await assert.rejects(f.human('accept', review.token))
    f.write(file, original)
  }
  const accepted = await f.human('accept', review.token)
  assert.equal((await f.human('return', accepted.token, 'Повтори проверку')).phase, 'active')
  assert.doesNotMatch(f.read('codes.xml'), /verified/)
  await assert.rejects(f.tool('verify', { run: 'ok' }), /использован/)
  assert.equal((await f.tool('spec', { ...spec, text: 'Другая строка' })).phase, 'draft')
  await assert.rejects(f.tool('write', { file: 'app.py', expected: sha(f.read('app.py')), content: '' }), /active/)
})

test('XML round-trip and exact approval binding to registry, skill and executable flag', async t => {
  const f = await fixture(t)
  f.write('codes.xml', '<?xml version="1.0"?>\n<!-- сохранить -->\n<registry kind="codes"/>\n')
  await f.draft()
  const text = '«ё»\n<&> "hello"\t\r'
  await assert.rejects(f.tool('spec', { ...spec, text: text + '\x0b' }), /Неверное поле/)
  await f.tool('spec', { ...spec, text })
  await f.tool('submit', scope)
  const pending = await f.human()
  for (const file of ['codes.xml', '.dsh/skills/mode-code/SKILL.md', 'CONSTITUTION.md']) {
    const before = f.read(file)
    f.write(file, before + '\n')
    assert.equal((await f.human()).phase, 'stale')
    await assert.rejects(f.human('approve', pending.token))
    f.write(file, before)
  }
  await f.human('approve', pending.token)
  const result = await f.tool('start')
  assert.equal(result.checks[0].text, text)
  assert.equal(result.checks[0].status, 'active')
  assert.match(f.read('codes.xml'), /<!-- сохранить -->/)
  chmodSync(f.path('AGENTS.md'), 0o755)
  assert.deepEqual((await f.human()).changes, ['AGENTS.md'])
})

test('new kit ships aggregate module and damaged journal stays guarded', async t => {
  const f = await fixture(t)
  // Полный комплект (с aggregate) проходит probe без ошибок.
  const enabled = await f.human('enable', (await f.human()).token)
  assert.equal(enabled.phase, 'idle')
  assert.deepEqual(enabled.problems, [])
  // Файл aggregate присутствует в развёрнутом комплекте.
  assert.ok(existsSync(f.path('.shipyard/aggregate.py')))
  // Повреждение journal (импорт несуществующего модуля) — класс D2:
  // проект должен уйти в stale с понятным сообщением, а не работать.
  const before = f.read('.shipyard/journal.py')
  f.write('.shipyard/journal.py', before.replace('from aggregate import', 'from aggregate_missing import'))
  assert.equal((await f.human()).phase, 'stale')
  assert.match((await f.human()).problems[0], /версия валидатора/)
  f.write('.shipyard/journal.py', before)
  assert.equal((await f.human()).phase, 'idle')
})
