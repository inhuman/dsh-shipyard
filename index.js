import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { probe, requireThat as ensure, rootFor, sha, shipyardProject, findShipyardRoot } from './lib/project.js'
import { initial, status, transition, validate } from './lib/workflow.js'
import { installShipyard } from './lib/install.js'
import { definitions } from './lib/tools.js'

export const inject = ['tools', 'commands', 'storage', 'storage.backend.json', 'fs', 'sandboxPolicy', 'workingDirectory']

const safe = new Set(['read', 'read_image', 'glob', 'grep', 'skill', 'todo_write', 'ask_user_question', 'get_quota_status'])
const inactive = (root, installed, token = sha(root)) => ({ phase: 'off', root, token, installed, problems: [] })

export async function apply(ctx) {
  const projects = new Map()
  const unit = await ctx.storage.backend.get('json').kv.open({
    name: 'dsh_shipyard', version: 1, tables: ['projects'], hasGlobal: false, layout: 'per-record',
  })
  let queue = Promise.resolve()
  ctx.effect(() => async () => { await queue; await unit.close() }, 'shipyard: storage')
  const saved = await unit.loadAll()
  for (const [key, value] of Object.entries(saved.tables.projects)) {
    ensure(isAbsolute(value.root) && sha(value.root) === key, 'Некорректный ключ проекта Shipyard.')
    validate(value)
    projects.set(value.root, value)
  }

  async function persist(root, s) {
    s.token = randomUUID()
    validate(s)
    await unit.putRecord('projects', sha(root), s)
    projects.set(root, s)
    return s
  }

  // Protection is opt-in. Only a RECORDED project protects anything, and only
  // as long as it is not explicitly disabled. A Shipyard marker alone neither
  // guards nor inherits protection (see findShipyardRoot). Walking upward
  // finds the nearest recorded project; a nested project with its own record
  // wins over a parent.
  function ownerOf(real) {
    const found = findShipyardRoot(real, path => projects.has(path))
    if (!found) return null
    const state = projects.get(found)
    return state?.enabled === false ? null : found
  }

  async function perform(exec, action, args, human) {
    const { signal, commandId, agent: { session } } = exec
    signal?.throwIfAborted()
    const root = rootFor(ctx, session)
    const env = { session, root, signal, commandId }
    let current = projects.get(root)
    const located = findShipyardRoot(root, path => projects.has(path))
    const locatedState = located === null ? undefined : projects.get(located)
    // Protection inherited from a parent project is active unless that parent
    // is explicitly disabled. A nested recorded project wins over a parent.
    const parentActive = located !== null && located !== root && locatedState?.enabled !== false

    if (human && action === 'install') {
      if (parentActive) ensure(false, 'Установите Shipyard из корня рабочей копии проекта.')
      if (current && current.enabled !== false) {
        ensure(false, 'Shipyard уже подключён к этому проекту. Чтобы переустановить комплект, сначала отключите контроль.')
      }
      // Install only deploys the kit. Protection is opt-in: it stays off until
      // the human runs `/shipyard enable` for this project.
      await installShipyard(ctx, env, args.source)
      return inactive(root, true)
    }

    if (human && action === 'disable') {
      ensure(current, 'Контроль Shipyard не включён для этого проекта.')
      ensure(current.token === args.token, 'Карточка устарела. Обновите её.')
      const off = structuredClone(current)
      off.enabled = false
      await persist(root, off)
      return inactive(root, shipyardProject(root), off.token)
    }

    // Human enable covers both a fresh project (create the record) and a
    // previously disabled one (re-enable). Both require the kit at root.
    if (human && action === 'enable') {
      ensure(!(current && current.enabled !== false), 'Shipyard уже включён для этого проекта.')
      if (parentActive) ensure(false, 'Shipyard уже включён для родительского проекта. Откройте его корень.')
      ensure(shipyardProject(root), 'Shipyard не установлен в этом проекте. Установите его кнопкой в панели ввода.')
      const token = current ? current.token : sha(root)
      ensure(args.token === token, 'Карточка устарела. Обновите её.')
      const info = await probe(root, {}, signal)
      ensure(!info.problems.length, info.problems.join('\n'))
      const fresh = await persist(root, initial(root, info))
      return status(fresh, env)
    }

    // No record yet: opt-in means nothing is guarded. Status describes the
    // project (kit present vs absent); agent tools require an explicit enabled
    // record, which only a human can create.
    if (!current) {
      if (action === 'status') {
        if (parentActive) return { phase: 'nested', root, owner: located, token: sha(root), problems: [] }
        return inactive(root, shipyardProject(root))
      }
      ensure(!parentActive, 'Shipyard уже включён для родительского проекта. Откройте его корень.')
      ensure(false, 'Контроль Shipyard не включён для этого проекта. Включите его в панели Shipyard.')
    }

    if (current.enabled === false) {
      if (action === 'status') return inactive(root, shipyardProject(root), current.token)
      ensure(false, 'Контроль Shipyard отключён для проекта. Включите его в панели Shipyard.')
    }
    if (action === 'status') return status(current, env)

    const s = structuredClone(current)
    const result = await transition(ctx, env, s, action, args, human)
    if (action === 'impact') return result
    await persist(root, s)
    return result ? { ...result, token: s.token } : status(s, env)
  }

  function dispatch(...input) {
    const task = queue.then(() => perform(...input))
    queue = task.catch(() => {})
    return task
  }

  const own = definitions(dispatch)
  const names = new Set(own.map(def => def.name))
  ctx.tools.guard(exec => {
    if (!exec.agent) return
    const session = exec.agent.session
    if (ctx.workingDirectory.host(session)) return
    const cwd = ctx.workingDirectory.get(session)
    let real
    try { real = realpathSync(cwd) } catch { real = resolve(cwd) }
    const root = ownerOf(real)
    if (!root) return
    if (!exec.host) {
      if (safe.has(exec.name) || (names.has(exec.name) && root === real)) return
    }
    return 'Shipyard: этот инструмент запрещён в защищённом проекте. Используйте shipyard_status в корне и shipyard_write / shipyard_link после согласования.'
  })
  for (const tool of own) ctx.tools.register(tool)
  ctx.commands.register({
    name: 'shipyard', description: 'Shipyard · заявка, установка и согласование / project approvals and install',
    input: { hint: 'status | install <папка|URL> | enable | approve | return | accept | disable' }, recordInput: false,
    async handler(invocation) {
      try {
        const raw = invocation.rawInput.trim()
        const first = /^(\S+)(?:[\t\n\r ]+([\s\S]*))?$/u.exec(raw)
        const action = first?.[1] ?? 'status'
        const rest = (first?.[2] ?? '').trim()
        if (action === 'install') {
          ensure(rest && rest.length <= 2048, 'Укажите локальную папку или Git URL источника Shipyard.')
          const view = await dispatch(invocation, action, { source: rest }, true)
          return { kind: 'success', text: JSON.stringify(view) }
        }
        const [token = '', ...words] = rest.split(/\s+/u).filter(Boolean)
        const reason = words.join(' ')
        ensure(['status', 'enable', 'approve', 'return', 'accept', 'disable'].includes(action) &&
          (action === 'status' ? !rest : token) && (action === 'return' ? reason && reason.length <= 2048 : !reason),
        'Откройте Shipyard в панели ввода или запросите /shipyard status.')
        const view = await dispatch(invocation, action, { token, reason }, true)
        return { kind: 'success', text: JSON.stringify(view) }
      } catch (error) { return { kind: 'error', text: error.message } }
    },
  })
}
