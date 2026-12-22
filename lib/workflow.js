import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import { checkFile, digest, probe, publish, requireThat as ensure, sha } from './project.js'

const phases = ['idle', 'draft', 'pending', 'accepted', 'active', 'checked', 'review', 'verified']
const implementing = ['active', 'checked', 'review', 'verified']
const runnable = row => row && !['planned', 'deprecated'].includes(row.status)
const same = (left, right) => digest(left) === digest(right)
const at = (data, key) => Object.hasOwn(data, key) ? data[key] : undefined
const hashOf = (info, file) => at(info.files, file)?.slice(0, 64) ?? 'new'

export function initial(root, info) {
  return { root, phase: 'idle', registry: info.registry, kit: info.kit, records: [], files: [], questions: [],
    audit: [], runs: [], enabled: true, token: randomUUID() }
}

function packet(s) {
  return digest([s.root, s.kit, s.submission, s.records, s.files, s.questions, s.base, s.provenance])
}

export function validate(state) {
  ensure(phases.includes(state.phase) && typeof state.token === 'string' && Array.isArray(state.records) &&
    Array.isArray(state.files) && Array.isArray(state.runs) && Array.isArray(state.audit) &&
    (state.enabled === undefined || typeof state.enabled === 'boolean') &&
    /^[a-f0-9]{64}$/.test(state.registry) && /^[a-f0-9]{64}$/.test(state.kit), 'Повреждено состояние Shipyard.')
  if (state.phase === 'accepted' || implementing.includes(state.phase)) {
    ensure(state.approval === packet(state), 'Нет согласования этой версии.')
  }
  if (['review', 'verified', 'checked'].includes(state.phase)) ensure(state.evidence?.state, 'Нет доказательств.')
}

function phase(s, ...allowed) {
  ensure(allowed.includes(s.phase), `Сейчас ${s.phase}. Для действия нужна фаза: ${allowed.join(', ')}.`)
}

async function quote(session, text) {
  // Only a real human text block, never a tool result, injected message or a
  // different session's fork prefix. Store a reference, not the conversation.
  for (let end = session.seq; end > session.inheritedEventCount;) {
    const start = Math.max(end - 64, session.inheritedEventCount)
    const events = await session.readEvents(start, end)
    const event = events.findLast(e => e.type === 'user/message' && e.data.source.kind === 'user' &&
      e.data.content.some(block => block.type === 'text' && block.text.includes(text)))
    if (event) return { session: session.id, seq: event.seq }
    end = start
  }
  throw new Error('Нужна дословная цитата из сообщения пользователя в этой сессии.')
}

function plan(s, patch) {
  s.phase = 'draft'
  delete s.approval
  delete s.failed
  delete s.evidence
  delete s.summary
  const index = s.records.findIndex(row => row.id === patch.id)
  const old = s.records[index]
  const changed = old && ['text', 'proof', 'source'].some(key => old[key] !== patch[key])
  const rev = old ? String(BigInt(old.rev) + BigInt(Boolean(changed))) : '1'
  const row = { ...old, ...patch, rev, status: 'planned' }
  if (index < 0) s.records.push(row)
  else s.records[index] = row
}

function selectRequest(s, info, id) {
  const old = info.codes[id]
  ensure(!old || !['external', 'deprecated'].includes(old.status), 'Нельзя менять внешнюю или снятую заявку.')
  const children = Object.values(info.codes).filter(row => row.source === id && row.status !== 'deprecated')
  ensure(!children.some(row => row.status === 'external'), 'Сначала разберите внешние критерии.')
  s.records = old ? [old, ...children].map(row => ({ ...row, status: 'planned' })) : []
  s.files = []
  s.questions = []
  delete s.feedback
  delete s.base
  delete s.submission
}

function affected(modules, files) {
  const touched = new Set(files)
  const ids = new Set()
  const links = new Set()
  let added
  do {
    added = false
    for (const [file, mod] of Object.entries(modules)) {
      if (ids.has(mod.id)) continue
      if (touched.has(file) || touched.has(mod.map) || mod.dependencies.some(dep => ids.has(dep))) {
        ids.add(mod.id)
        for (const id of mod.links) links.add(id)
        added = true
      }
    }
  } while (added)
  return [...links]
}

function report(s, info) {
  const problems = [...new Set([...info.problems, ...(s.failed?.problems ?? [])])]
  const before = s.base?.files ?? info.files
  const changes = [...new Set([...Object.keys(before), ...Object.keys(info.files)])]
    .filter(file => file !== 'codes.xml' && at(before, file) !== at(info.files, file)).sort()
  const unapproved = changes.filter(file => !s.files.includes(file))
  const unlinked = changes.filter(file => basename(file) !== 'AGENTS.md' &&
    !at(info.modules, file)?.links.some(id => s.records.some(row => row.kind === 'spec' && row.id === id)))
  if (unapproved.length) problems.push(`Вне согласованного списка: ${unapproved.join(', ')}`)
  if (unlinked.length) problems.push(`Нет связи с критерием заявки: ${unlinked.join(', ')}`)
  const old = s.base?.modules ?? info.modules
  for (const [file, mod] of Object.entries(old)) {
    const now = at(info.modules, file)
    if (!now || mod.id !== now.id || mod.dependencies.some(id => !now.dependencies.includes(id)) ||
      mod.links.some(id => !now.links.includes(id)) || mod.invariants.some(([key, claim]) =>
      !now.invariants.some(([k, c]) => k === key && c === claim))) {
      problems.push(`Удалена прежняя связь или инвариант: ${file}`)
    }
  }
  const impact = [...new Set([...affected(old, s.files), ...affected(info.modules, s.files)])]
  const requests = [...new Set([s.records[0]?.id, ...impact.filter(id => id.startsWith('req.') &&
    runnable(info.codes[id]))].filter(Boolean))].sort()
  const regression = Object.values(info.codes).filter(row => requests.includes(row.source) && runnable(row) &&
    !s.records.some(record => record.id === row.id))
  const records = s.records.map(row => ({ ...row, status: implementing.includes(s.phase)
    ? s.phase === 'verified' ? 'verified' : 'active' : s.phase === 'accepted' ? 'accepted' : 'planned' }))
  const checks = [...records, ...regression].filter(row => row.kind === 'spec')
  const decisions = [...records, ...regression].filter(row => row.kind === 'decision')
  const stale = info.registry !== s.registry || info.kit !== s.kit ||
    (['pending', 'accepted'].includes(s.phase) && info.state !== s.submission?.state) ||
    Boolean(s.evidence && (info.state !== s.evidence.state || !same(s.evidence, info.evidence ?? null)))
  if (stale) problems.push('Изменились проект, комплект, реестр или доказательства. Старая версия недействительна.')
  const done = s.evidence && !stale ? s.evidence : null
  return { root: s.root, phase: stale ? 'stale' : s.phase, previous: s.phase, token: s.token, stale,
    enabled: s.enabled !== false,
    request: records[0], provenance: s.provenance, checks, decisions, regression: regression.map(row => row.id),
    files: s.files, changes, unlinked, unapproved, questions: s.questions, problems, feedback: s.feedback,
    pending: done ? [] : checks.map(row => row.id), summary: s.summary, evidence: done,
    state: info.state, requests, failedRun: s.failed?.run, lastAction: s.audit.at(-1) }
}

function clean(view) {
  ensure(!view.problems.length, view.problems.join('\n'))
}

// Re-submission can happen halfway through mapping. Missing links may still
// be repaired in development; out-of-scope edits must never get a free pass.
function ready(view) {
  ensure(!view.unapproved.length, `Вне согласованного списка: ${view.unapproved.join(', ')}`)
  ensure(!view.questions.length && !view.stale, 'Есть открытые вопросы или изменения после согласования. Нужна повторная подача.')
}

function guardSnapshot(s, info) {
  ensure(s.registry === info.registry && s.kit === info.kit,
    'Изменён комплект, конституция или реестр. Восстановите согласованную версию или переподключите проект.')
}

async function changeRegistry(ctx, env, s, info, status) {
  const records = s.records.map(row => ({ ...row, status }))
  const data = await probe(env.root, { records }, env.signal)
  guardSnapshot(s, data)
  ensure(data.state === info.state, 'Проект изменился перед записью.')
  await publish(ctx, env, 'codes.xml', data.content, s.registry)
  s.registry = sha(data.content)
  s.phase = status
}

async function inspect(s, env, input = {}) {
  const rerun = s.evidence ? { run: s.evidence.run, requests: s.evidenceRequests } : {}
  return probe(env.root, { ...rerun, ...input }, env.signal)
}

// Only the command adapter can supply human actions. The tool adapter uses an
// exhaustive, separate vocabulary. The caller serializes and commits copies.
export async function transition(ctx, env, s, action, args, human) {
  validate(s)
  if (human && action !== 'status') ensure(args.token === s.token, 'Карточка устарела. Нажмите «Обновить».')
  const info = await inspect(s, env, action === 'submit' ? { scope: args.files } : {})
  const view = report(s, info)
  if (action === 'impact') {
    const file = args.file
    return { file, expected: hashOf(info, file), current: at(info.modules, file), before: at(s.base?.modules ?? {}, file),
      affected: affected(info.modules, [file]), requests: view.requests, problems: view.problems }
  }
  guardSnapshot(s, info)
  if (human) {
    switch (action) {
      case 'approve':
        phase(s, 'pending')
        ready(view)
        s.approval = packet(s)
        s.phase = 'accepted'
        break
      case 'return':
        phase(s, 'accepted', 'pending', 'checked', 'review', 'verified')
        if (implementing.includes(s.phase)) {
          if (s.phase === 'verified') await changeRegistry(ctx, env, s, info, 'active')
          s.phase = 'active'
          delete s.evidence
          delete s.summary
        } else {
          s.phase = 'draft'
          delete s.approval
        }
        s.feedback = args.reason
        break
      case 'accept':
        phase(s, 'review')
        clean(view)
        await changeRegistry(ctx, env, s, info, 'verified')
        break
      default: throw new Error('Неизвестная команда Shipyard.')
    }
    s.audit.push({ action, session: env.session.id, commandId: env.commandId, at: new Date().toISOString(),
      request: s.records[0].id, approval: s.approval ?? null, evidence: s.evidence ? digest(s.evidence) : null })
    return
  }
  switch (action) {
    case 'request': {
      phase(s, 'idle', 'draft', 'active', 'verified')
      if (['idle', 'verified'].includes(s.phase)) {
        clean(view)
        selectRequest(s, info, args.id)
      } else ensure(s.records[0].id === args.id, 'Уже есть открытая заявка.')
      s.provenance = await quote(env.session, args.text)
      plan(s, { ...args, kind: 'request', source: 'user' })
      break
    }
    case 'spec': case 'decision': {
      phase(s, 'draft', 'active')
      const source = s.records[0].id
      ensure(!info.codes[args.id] || s.records.some(row => row.id === args.id), 'ID уже принадлежит другой записи.')
      plan(s, { ...args, kind: action, source, proof: action === 'spec' ? args.proof : 'inspect' })
      break
    }
    case 'submit': {
      phase(s, 'draft', 'active')
      ensure(s.records.some(row => row.kind === 'spec'), 'Нужен хотя бы один критерий.')
      if (!s.base) {
        clean(view)
        s.base = { files: info.files, modules: info.modules }
      }
      s.questions = args.questions
      s.files = args.files
      delete s.failed
      s.submission = { state: info.state, nonce: randomUUID() }
      s.phase = s.questions.length ? 'draft' : 'pending'
      delete s.approval
      break
    }
    case 'start':
      phase(s, 'accepted')
      ready(view)
      await changeRegistry(ctx, env, s, info, 'active')
      break
    case 'write': case 'link': {
      phase(s, 'active')
      const file = args.file
      checkFile(file)
      ensure(s.files.includes(file), 'Файл не согласован.')
      ensure((action === 'link') === (basename(file) === 'AGENTS.md'), 'Для AGENTS.md разрешена только карта через shipyard_link.')
      ensure(hashOf(info, file) === args.expected, 'Файл изменился. Обновите shipyard_impact.')
      let content = args.content
      if (action === 'link') {
        const map = await inspect(s, env, { file, xml: args.xml })
        ensure(map.state === info.state && map.registry === s.registry, 'Проект изменился перед записью карты.')
        content = map.content
      }
      await publish(ctx, env, file, content, args.expected === 'new' ? null : args.expected)
      delete s.failed
      break
    }
    case 'verify': {
      phase(s, 'active')
      ensure(!s.runs.includes(args.run), 'Этот run уже использован. Создайте новый снимок.')
      const checked = await probe(env.root, { run: args.run, requests: view.requests }, env.signal)
      guardSnapshot(s, checked)
      ensure(checked.state === info.state, 'Проект изменился во время проверки.')
      delete s.failed
      const result = report(s, checked)
      s.runs.push(args.run)
      if (result.problems.length || !checked.evidence) {
        s.failed = { run: args.run, problems: checked.problems }
        break
      }
      s.evidence = checked.evidence
      s.evidenceRequests = view.requests
      s.phase = 'checked'
      break
    }
    case 'review':
      phase(s, 'checked')
      clean(view)
      s.summary = args.summary
      s.phase = 'review'
      break
    default: throw new Error('Неизвестное действие Shipyard.')
  }
}

export async function status(s, env) {
  try {
    return report(s, await inspect(s, env))
  } catch (error) {
    env.signal?.throwIfAborted()
    // Keep recovery (including explicit deactivation) available even when
    // the local kit can no longer be loaded. Never display cached success.
    return { root: s.root, phase: 'stale', stale: true, token: s.token, problems: [error.message] }
  }
}
