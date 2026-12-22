import { checkFile, requireThat as ensure } from './project.js'

const string = description => ({ type: 'string', description })
const list = description => ({ type: 'array', items: { type: 'string' }, description })
const file = string('Exact project-relative path.')
const expected = string('Use expected from shipyard_impact after reading the file; new for an absent file.')
const text = string('One precise statement.')

const tools = {
  status: ['Read the current Shipyard proposal, progress and blocking checks.', {}],
  request: ['Open or revise a Shipyard request using a verbatim user quote from this session.', {
    id: string('req.area.name'), text: string('Exact quote, without added instructions.'),
  }],
  spec: ['Add or revise a criterion of the current proposal. Revisions invalidate approval.', {
    id: string('spec.area.name'), text, proof: { type: 'string', enum: ['test', 'observe', 'inspect', 'infer'] },
  }],
  decision: ['Record an engineering decision for human review.', { id: string('decision.area.name'), text }],
  submit: ['Freeze the proposal for human approval. Open questions keep it in draft.', {
    files: list('Exact paths to change, including module AGENTS.md files. No wildcards.'),
    questions: list('Unresolved questions, or [] when resolved.'),
  }],
  start: ['Activate an approved proposal in codes.xml. Does not approve it.', {}],
  impact: ['Read file version, module links and regression scope before writing.', { file }],
  write: ['Write one approved UTF-8 implementation file during development. Read existing content first.', {
    file, expected, content: string('Complete replacement text.'),
  }],
  link: ['Replace only the module map in an approved AGENTS.md during development.', {
    file, expected, xml: string('Complete <folder> XML, retaining existing links. No Markdown fences.'),
  }],
  verify: ['Check an external full Shipyard snapshot and journal against current work and regressions.', {
    run: string('New run ID from the human or CI. This tool does not run tests.'),
  }],
  review: ['Submit checked work for human acceptance, including decision review and limitations.', {
    summary: string('What changed, evidence, decision compliance and remaining limitations.'),
  }],
}

function validString(value, max) {
  return typeof value === 'string' && value.trim() && value.length <= max && value.isWellFormed() &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/u.test(value)
}

function parse(action, props, args) {
  ensure(args && typeof args === 'object' && !Array.isArray(args) &&
    Object.keys(args).every(key => Object.hasOwn(props, key)), 'Неизвестные параметры.')
  for (const [key, schema] of Object.entries(props)) {
    ensure(Object.hasOwn(args, key), `Нет поля: ${key}`)
    const value = args[key]
    if (schema.type === 'array') {
      ensure(Array.isArray(value) && value.length <= 128 && new Set(value).size === value.length &&
        value.every(v => validString(v, 2048)), `Нужен список без повторов: ${key}`)
    } else if (key === 'content') {
      ensure(typeof value === 'string' && value.isWellFormed() && !value.includes('\0') &&
        Buffer.byteLength(value) <= 1024 * 1024, 'Нужен текст до 1 МиБ.')
    } else {
      ensure(validString(value, key === 'xml' ? 256 * 1024 : 8192) &&
        (!schema.enum || schema.enum.includes(value)), `Неверное поле: ${key}`)
    }
  }
  // Restrict to characters accepted by Shipyard's Python validator as well as
  // by this schema: IDs must survive both sides of the bridge unchanged.
  if (args.id) ensure(args.id.length <= 160 && /^(req|spec|decision)(\.[A-Za-z0-9_-]+){2,}$/u.test(args.id) &&
    args.id.startsWith((action === 'request' ? 'req' : action) + '.'), 'Неверный ID Shipyard.')
  if (args.run) ensure(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/u.test(args.run), 'Неверный ID прогона.')
  if (args.file) checkFile(args.file)
  if (args.files) {
    ensure(args.files.length, 'Нужно указать хотя бы один файл.')
    args.files.forEach(checkFile)
  }
  return args
}

export function definitions(dispatch) {
  return Object.entries(tools).map(([action, [description, properties]]) => ({
    name: `shipyard_${action}`, description,
    parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args, exec) {
      ensure(exec.agent && !exec.host, 'Shipyard: только локальный агент DSH.')
      const result = await dispatch(exec, action, parse(action, properties, args), false)
      const json = JSON.stringify(result, (key, value) => key === 'token' ? undefined : value)
      if (json.length <= 24000) return json
      return JSON.stringify({ phase: result.phase, truncated: true, problems: result.problems?.slice(0, 3),
        expected: result.expected, pending: result.pending?.slice(0, 32), hint: 'shipyard_impact или панель Shipyard' })
    },
  }))
}
