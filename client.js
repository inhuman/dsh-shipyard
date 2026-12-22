window.__ModuleLoader__.load({
  id: '@inhuman/dsh-shipyard',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const id = '@inhuman/dsh-shipyard'
    const ns = 'inhumanShipyard'
    const ru = {
      title: 'Shipyard', guide: 'Согласовать заявку, установить комплект и проверить результат', refresh: 'Обновить', loading: 'Проверяем проект…',
      off: 'Контроль выключен', enable: 'Включить для проекта', disable: 'Отключить контроль', cancel: 'Отмена', close: 'Закрыть',
      setup: 'Откройте корень рабочей копии с комплектом Shipyard. Контроль ограничит инструменты всех локальных сессий в этом каталоге. Shell и делегирование будут заблокированы. Остановите уже запущенные задачи до включения.',
      nested: 'Контроль включён для родительского проекта. Управлять заявкой можно из сессии в его корне',
      openPanel: 'Открыть панель Shipyard', installButton: 'Установить Shipyard',
      installTitle: 'Установить Shipyard в проект', installHint: 'Укажите локальную папку шаблона Shipyard или Git URL. Установятся лаунчер, валидаторы, 11 навыков и шаблонные файлы проекта. Существующие CONSTITUTION.md, codes.xml, README.md, .gitignore сохранятся, а AGENTS.md дополнится инструкциями Shipyard.',
      installPlaceholder: 'Папка или Git URL, например /path/to/shipyard или github:inhuman/shipyard', install: 'Установить', installing: 'Устанавливаем Shipyard…',
      installDone: 'Shipyard установлен. Контроль остаётся выключенным — включите его кнопкой в панели.',
      installNeedsSource: 'Укажите папку или Git URL источника.',
      installOnlyLocal: 'Установка доступна только в локальной сессии DSH.',
      installedOff: 'Комплект установлен, но контроль отключён. Включите его в панели Shipyard.',
      forget: 'Ограничения будут сняты. Черновик, история и согласования в DSH будут удалены. Реестр и файлы проекта останутся.',
      confirm: 'Отключить и удалить историю', idle: 'Ожидание заявки', draft: 'Черновик', pending: 'На согласовании',
      accepted: 'Согласовано', active: 'Разработка', checked: 'Журнал проверен', review: 'На приёмке', verified: 'Принято', stale: 'Данные устарели',
      begin: 'Опишите задачу в чате. Попросите агента оформить её через shipyard_request и подать на согласование.',
      drafting: 'Обсудите вопросы в чате. После подачи нажмите «Обновить».', start: 'Агент может начать через shipyard_start.',
      run: 'Человек или CI делает полный снимок, запускает проверки и ведёт журнал. Передайте агенту ID прогона для shipyard_verify.',
      next: 'Попросите агента передать работу через shipyard_review.', check: 'Сверьте изменения и доказательства самостоятельно. Проверка журнала не подтверждает поведение.',
      old: 'Сверьте проблемы ниже. Верните работу на доработку либо восстановите исходное состояние.',
      proposal: 'Заявка', checks: 'Критерии', decisions: 'Решения', files: 'Разрешённые файлы', questions: 'Открытые вопросы',
      changed: 'Изменено', missing: 'Без связи с критерием', evidence: 'Наблюдения', notChecked: 'Нет подтверждения',
      problems: 'Показать проблемы', approve: 'Согласовать', accept: 'Принять результат', return: 'На доработку',
      why: 'Что исправить?', send: 'Вернуть с замечанием', feedback: 'Замечание', regression: 'Регрессия', summary: 'Отчёт агента',
      snapshot: 'Состояние', updated: 'Данные на', unknown: 'Команда Shipyard недоступна.', failed: 'Прогон не принят',
      proposalHint: 'Сверьте цитату, критерии, решения и список файлов. Согласование разрешает агенту начать разработку.',
      finished: 'Результат принят. Можно открыть следующую заявку.',
      installBusy: 'Подождите, идёт операция.',
    }
    const en = {
      title: 'Shipyard', guide: 'Approve a request, install the kit and review evidence', refresh: 'Refresh', loading: 'Checking project…',
      off: 'Controls are off', enable: 'Enable for this project', disable: 'Disable controls', cancel: 'Cancel', close: 'Close',
      setup: 'Open a working copy with the Shipyard kit at its root. Controls restrict tools in all local sessions in this directory, including shell and delegation. Stop ongoing jobs first.',
      nested: 'Controls are enabled by a parent project. Open a session at that root to manage the request',
      openPanel: 'Open Shipyard panel', installButton: 'Install Shipyard',
      installTitle: 'Install Shipyard into this project', installHint: 'Point to a local Shipyard template folder or a Git URL. The launcher, validators, 11 skills and template files are installed. Existing CONSTITUTION.md, codes.xml, README.md and .gitignore are kept, and AGENTS.md gains the Shipyard instructions.',
      installPlaceholder: 'Folder or Git URL, e.g. /path/to/shipyard or github:inhuman/shipyard', install: 'Install', installing: 'Installing Shipyard…',
      installDone: 'Shipyard is installed. Controls remain off — enable them from the panel.',
      installNeedsSource: 'Enter a folder or Git URL source.',
      installOnlyLocal: 'Installation is available only in a local DSH session.',
      installedOff: 'The kit is installed but controls are disabled. Enable them in the Shipyard panel.',
      forget: 'Disable controls and delete the draft, history and approvals in DSH. Project files and registry will remain.',
      confirm: 'Disable and delete history', idle: 'Waiting for request', draft: 'Draft', pending: 'Awaiting approval',
      accepted: 'Approved', active: 'Development', checked: 'Journal checked', review: 'Awaiting acceptance', verified: 'Accepted', stale: 'Out of date',
      begin: 'Describe a task in chat. Ask the agent to record it with shipyard_request and submit for approval.',
      drafting: 'Discuss questions in chat. Refresh after submission.', start: 'The agent can now use shipyard_start.',
      run: 'A human or CI takes a full snapshot, runs checks and records evidence. Give the run ID to the agent for shipyard_verify.',
      next: 'Ask the agent to submit the result with shipyard_review.', check: 'Inspect changes and evidence yourself. Journal checks do not prove behavior.',
      old: 'Review issues below. Return for changes or restore the original state.',
      proposal: 'Request', checks: 'Criteria', decisions: 'Decisions', files: 'Allowed files', questions: 'Open questions',
      changed: 'Changed', missing: 'Not linked to a criterion', evidence: 'Observations', notChecked: 'Unconfirmed',
      problems: 'Show issues', approve: 'Approve', accept: 'Accept result', return: 'Request changes',
      why: 'What needs to change?', send: 'Send feedback', feedback: 'Feedback', regression: 'Regression', summary: 'Agent report',
      snapshot: 'State', updated: 'Updated at', unknown: 'Shipyard command is unavailable.', failed: 'Run rejected',
      proposalHint: 'Check the quote, criteria, decisions and files. Approval lets the agent start development.',
      finished: 'Result accepted. You can open a new request.',
      installBusy: 'Please wait for the current operation.',
    }
    const token = name => `var(--dsw-alias-${name})`
    const line = `1px solid ${token('border-l2')}`
    const muted = { color: token('label-secondary'), fontSize: 12 }
    const row = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }
    const box = { padding: '12px 0', borderTop: line }
    const text = { whiteSpace: 'pre-wrap', margin: '6px 0' }
    const field = { font: 'inherit', background: token('bg-layer-2'), color: token('label-primary'),
      border: line, borderRadius: 8, padding: '6px 10px' }
    const quiet = { display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px',
      font: 'inherit', fontSize: 12, color: token('label-primary'), background: 'transparent', border: line,
      borderRadius: 8, cursor: 'pointer' }
    const primary = { ...field, cursor: 'pointer', color: token('label-primary-foreground'), background: token('button-primary-fill') }

    // A three-masted square-rigged sailing ship. Sails are trapezoids hung from
    // yards (a thin spar above each), so they read as square sails rather than
    // beads; a bowsprit projects forward from the bow and carries a jib.
    // Everything is FILLED (no stroke-only paths) and paints currentColor.
    const ShipIcon = ({ size = 16 }) => {
      // Hull: raised pointed bow (left), raised sharp stern (right), curved keel.
      const hull = 'M2.5 14.8 C3.1 12.9 4.7 12.3 5.8 12.4 L20.4 12.4 C21.5 12.4 21.9 12.9 22.2 13.8 L22.5 14.5 C22.1 16.6 16.5 17.8 12.5 17.8 C8.4 17.8 4.3 16.5 2.5 14.8 Z'
      // A spar from the bow outward, slightly down-forward.
      const bowsprit = 'M5.4 12.2 L1.0 12.7 L1.0 12.1 L5.6 11.8 Z'
      // Fore-and-aft jib: head at the foremast, tack at the bowsprit tip.
      const jib = 'M7.5 5.3 L1.1 12.4 L5.2 12.1 Z'
      const mast = (mx, my, mw) => h('rect', { x: mx - mw / 2, y: my, width: mw, height: 14.2 - my, rx: mw / 2 })
      // A square sail: a trapezoid widening slightly downward, plus its yard.
      const yard = (cx, y, w) => h('rect', { x: cx - w / 2, y: y - 0.22, width: w, height: 0.5, rx: 0.2 })
      const sail = (cx, y, tw, bw, hgt) => h('path', {
        d: `M${cx - tw / 2} ${y} L${cx + tw / 2} ${y} L${cx + bw / 2} ${y + hgt} L${cx - bw / 2} ${y + hgt} Z`,
      })
      const wave = (x0, cx, x1, y) => h('path', { d: `M${x0} ${y} Q${cx} ${y - 1.0} ${x1} ${y} Q${cx} ${y + 1.0} ${x0} ${y} Z` })
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true',
      },
        h('path', { d: hull }),
        mast(7.5, 5.4, 0.85), mast(12.5, 4.3, 1.0), mast(17.0, 6.4, 0.8),
        // Foremast: two square sails.
        yard(7.5, 6.7, 2.0), sail(7.5, 6.7, 1.7, 2.0, 1.6),
        yard(7.5, 9.2, 2.6), sail(7.5, 9.2, 2.2, 2.6, 2.1),
        // Mainmast: three square sails, widest.
        yard(12.5, 5.5, 2.6), sail(12.5, 5.5, 2.2, 2.6, 1.6),
        yard(12.5, 7.9, 3.2), sail(12.5, 7.9, 2.7, 3.2, 2.0),
        yard(12.5, 10.6, 3.8), sail(12.5, 10.6, 3.3, 3.8, 2.4),
        // Mizzen: two narrower sails.
        yard(17.0, 7.4, 1.9), sail(17.0, 7.4, 1.6, 1.9, 1.4),
        yard(17.0, 9.6, 2.5), sail(17.0, 9.6, 2.1, 2.5, 1.9),
        h('path', { d: bowsprit }),
        h('path', { d: jib }),
        wave(2.6, 7, 11.4, 19.6), wave(13.2, 17.2, 21.0, 19.6),
      )
    }

    return {
      inject: ['slots', 'remote', 'remote.commands', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(ns, { en, ru }), 'shipyard: dictionaries')
        const label = ctx.locale.bind(ns)
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id, kind: 'shipyard', title: () => label('title'),
          guide: [{ id: 'shipyard', order: 11, title: () => label('title'), description: () => label('guide'), icon: ShipIcon }],
        }), 'shipyard: sidebar')
        function parse(answer) {
          if (!answer || answer.kind !== 'success') throw new Error(answer?.text || label('unknown'))
          return JSON.parse(answer.text)
        }
        async function run(sessionId, line) {
          const reply = await ctx.remote.commands.execute(sessionId, line, [])
          if (!reply.ok) throw new Error(reply.error.message)
          return parse(reply.value?.result)
        }
        function openPanel() {
          try { ctx.sidebarRight.openTab('shipyard') } catch (e) { /* no on-screen session */ }
        }

        function Panel({ sessionId, t }) {
          const [view, setView] = React.useState(null)
          const [time, setTime] = React.useState('')
          const [busy, setBusy] = React.useState(false)
          const [error, setError] = React.useState('')
          const [form, setForm] = React.useState('')
          const [reason, setReason] = React.useState('')
          const [source, setSource] = React.useState('')
          const serial = React.useRef(0)
          async function send(action, extra = '') {
            const n = ++serial.current
            setBusy(true)
            setError('')
            try {
              let input
              if (action === 'install') input = ['/shipyard', 'install', extra].join(' ')
              else {
                const value = extra || (action === 'return' ? reason.trim() : '')
                input = ['/shipyard', action, action !== 'status' && view.token, value].filter(Boolean).join(' ')
              }
              const next = await run(sessionId, input)
              if (serial.current !== n) return
              setView(next)
              setTime(new Date().toLocaleTimeString())
              setForm('')
              if (action === 'install') setSource('')
              if (action !== 'status') setReason('')
            } catch (e) {
              if (serial.current === n) setError(e.message)
            } finally { if (serial.current === n) setBusy(false) }
          }
          React.useEffect(() => {
            void send('status')
            return () => { serial.current++ }
          }, [sessionId])
          const button = (key, fn, isPrimary = false, disabled = false) => h('button', {
            type: 'button', onClick: fn, disabled: busy || disabled,
            style: { ...field, cursor: busy || disabled ? 'default' : 'pointer', opacity: busy || disabled ? 0.6 : 1,
              ...(isPrimary ? { color: token('label-primary-foreground'), background: token('button-primary-fill') } : {}) },
          }, t(key))
          const section = (name, values, show = value => value) => values?.length ? h('section', { style: box },
            h('strong', null, `${t(name)} · ${values.length}`),
            values.map((value, i) => h('div', { key: i, style: text }, show(value)))) : null
          const record = item => h(React.Fragment, null,
            h('div', { style: muted }, [item.id + '@' + item.rev, item.proof, view?.regression?.includes(item.id) && t('regression')].filter(Boolean).join(' · ')), item.text)
          const phase = view?.phase
          const install = view?.phase === 'off' && view?.installed === false
          const hint = { off: 'setup', idle: 'begin', draft: 'drafting', accepted: 'start', active: 'run',
            checked: 'next', review: 'check', stale: 'old', pending: 'proposalHint', verified: 'finished' }[phase]
          const mayReturn = ['pending', 'accepted', 'review', 'checked', 'verified'].includes(view?.previous)

          const sourceInput = h('input', {
            'aria-label': t('installPlaceholder'), value: source, placeholder: t('installPlaceholder'),
            style: { ...field, flex: '1 1 240px' }, onChange: e => setSource(e.target.value),
            onKeyDown: e => { if (e.key === 'Enter' && !busy && source.trim()) void send('install', source.trim()) },
          })
          const installForm = h('section', { style: box },
            h('strong', null, t('installTitle')),
            h('p', { style: text }, t('installHint')),
            h('div', { style: row }, sourceInput,
              button('install', () => send('install', source.trim()), true, !source.trim())))

          const statusNode = view && h(React.Fragment, null,
            hint && h('p', { style: text }, t(hint)),
            phase === 'nested'
              ? h('p', { style: text, 'aria-label': t('nested') }, `${t('nested')}: ${view.owner}`)
              : phase === 'off' && !install
                ? h(React.Fragment, null,
                  h('p', { style: text }, t('installedOff')),
                  h('div', { style: row },
                    button('enable', () => send('enable'), true),
                    h('button', { type: 'button', style: { ...field, cursor: 'pointer' },
                      onClick: () => setForm('install') }, t('installButton'))),
                  form === 'install' && installForm)
                : !install && h(React.Fragment, null,
                  view.feedback && section('feedback', [view.feedback]),
                  view.request && section('proposal', [view.request], record),
                  section('questions', view.questions), section('checks', view.checks, record),
                  section('decisions', view.decisions, record), section('files', view.files), section('changed', view.changes),
                  section('missing', view.unlinked), section('notChecked', view.pending),
                  view.summary && section('summary', [view.summary]),
                  view.evidence && section('evidence', view.evidence.observations,
                    obs => `${view.evidence.run}:${obs.seq} · ${obs.claim}@${obs.rev} · ${obs.signal}\n${obs.at} → ${obs.result}`),
                  view.failedRun && h('strong', { role: 'alert' }, `${t('failed')}: ${view.failedRun}`),
                  view.problems.length > 0 && h('details', { style: box, open: phase === 'stale' || !!view.failedRun || !!view.unapproved?.length },
                    h('summary', { style: { cursor: 'pointer' } }, `${t('problems')} · ${view.problems.length}`),
                    view.problems.map((item, i) => h('p', { key: i, style: text }, item))),
                  view.state && h('div', { style: { ...muted, ...box } }, `${t('snapshot')}: ${view.state}`),
                  !form && h('div', { style: row },
                    phase === 'pending' && button('approve', () => send('approve'), true, Boolean(view.unapproved.length)),
                    phase === 'review' && button('accept', () => send('accept'), true, Boolean(view.problems.length)),
                    mayReturn && button('return', () => setForm('return'))),
                  form === 'return' && h('div', null,
                    h('label', null, t('why'), h('textarea', { value: reason, maxLength: 2048,
                      style: { ...field, width: '100%', boxSizing: 'border-box' }, onChange: e => setReason(e.target.value) })),
                    h('div', { style: row }, button('send', () => send('return'), true, !reason.trim()), button('cancel', () => setForm('')))),
                  h('div', { style: { ...box, marginTop: 24 } }, form === 'disable'
                    ? h(React.Fragment, null, h('p', null, t('forget')),
                      h('div', { style: row }, button('cancel', () => setForm('')), button('confirm', () => send('disable'))))
                    : !form && button('disable', () => setForm('disable')))))

          return h('div', { 'aria-busy': busy, style: { color: token('label-primary'), overflow: 'auto', height: '100%',
            boxSizing: 'border-box', overflowWrap: 'anywhere', padding: 16, fontSize: 14, lineHeight: 1.5 } },
          h('div', { style: { ...row, justifyContent: 'space-between' } },
            h('strong', { role: 'status' }, busy ? t('loading') : phase ? t(phase) : t('title')),
            button('refresh', () => send('status'))),
          error && h('p', { role: 'alert', style: text }, error),
          view && h(React.Fragment, null,
            h('div', { style: { ...muted, margin: '6px 0 12px' } }, view.root, h('br'), t('updated'), ' ', time),
            install ? installForm : statusNode))
        }
        function Body(props) { return h(Panel, { ...props, key: props.sessionId }) }
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab', key: id, locale: ns,
        }, Body))

        // Always-visible entry in the composer tool row. For a project without
        // the kit it says "Install Shipyard" and offers the source field; for
        // a Shipyard project it shows fresh state and opens the panel.
        function Composer({ sessionId, t, useDocumentPortal }) {
          const Portal = useDocumentPortal ? useDocumentPortal() : null
          const [view, setView] = React.useState(null)
          const [open, setOpen] = React.useState(false)
          const [busy, setBusy] = React.useState(false)
          const [error, setError] = React.useState('')
          const [source, setSource] = React.useState('')
          const [done, setDone] = React.useState(false)
          const serial = React.useRef(0)
          const alive = React.useRef(true)
          React.useEffect(() => () => { alive.current = false; serial.current++ }, [])
          const refresh = async () => {
            const n = ++serial.current
            try {
              const next = await run(sessionId, '/shipyard status')
              if (alive.current && serial.current === n) setView(next)
            } catch { /* status is supplementary here */ }
          }
          React.useEffect(() => { void refresh() }, [sessionId])
          React.useEffect(() => {
            if (!open) return
            const close = event => { if (event.key === 'Escape') setOpen(false) }
            document.addEventListener('keydown', close)
            return () => document.removeEventListener('keydown', close)
          }, [open])
          async function install() {
            if (!source.trim()) { setError(t('installNeedsSource')); return }
            const n = ++serial.current
            setBusy(true)
            setError('')
            try {
              const next = await run(sessionId, ['/shipyard', 'install', source.trim()].join(' '))
              if (!alive.current || serial.current !== n) return
              setView(next)
              setSource('')
              setDone(true)
            } catch (e) {
              if (alive.current && serial.current === n) setError(e.message)
            } finally { if (alive.current && serial.current === n) setBusy(false) }
          }
          async function enable() {
            if (!view?.token) return
            const n = ++serial.current
            setBusy(true)
            setError('')
            try {
              const next = await run(sessionId, `/shipyard enable ${view.token}`)
              if (alive.current && serial.current === n) setView(next)
            } catch (e) { if (alive.current && serial.current === n) setError(e.message) }
            finally { if (alive.current && serial.current === n) setBusy(false) }
          }
          const installable = view && view.phase === 'off' && view.installed === false
          let body
          if (installable) {
            body = h(React.Fragment, null,
              h('strong', null, t('installTitle')),
              h('p', { style: text }, t('installHint')),
              h('div', { style: row },
                h('input', { 'aria-label': t('installPlaceholder'), value: source, placeholder: t('installPlaceholder'),
                  style: { ...field, flex: '1 1 240px' }, onChange: e => setSource(e.target.value),
                  onKeyDown: e => { if (e.key === 'Enter' && !busy && source.trim()) void install() } }),
                h('button', { type: 'button', disabled: busy || !source.trim(), onClick: () => void install(),
                  style: { ...primary, opacity: busy || !source.trim() ? 0.6 : 1, cursor: busy || !source.trim() ? 'default' : 'pointer' } },
                busy ? t('installing') : t('install'))))
          } else {
            body = h(React.Fragment, null,
              done && h('p', { style: text }, t('installDone')),
              view && view.phase === 'nested' && h('p', { style: text }, `${t('nested')}: ${view.owner}`),
              view && view.phase !== 'nested' && h('p', { style: text },
                `${t('title')} · ${view.phase === 'off' ? t('off') : t(view.phase)}`),
              view && view.phase === 'off' && view.installed !== false && h('p', { style: text }, t('installedOff')),
              h('div', { style: row },
                h('button', { type: 'button', style: primary, onClick: () => { setOpen(false); openPanel() } }, t('openPanel')),
                view && view.phase === 'off' && view.installed !== false && view.token &&
                  h('button', { type: 'button', disabled: busy, onClick: () => void enable(),
                    style: { ...field, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 } }, t('enable'))))
          }
          const trigger = h('button', {
            type: 'button', style: quiet, title: t('guide'), 'aria-haspopup': 'dialog', 'aria-expanded': open,
            'data-shipyard-composer': '',
            onClick: () => { setDone(false); setError(''); setOpen(value => !value) },
          }, h(ShipIcon, { size: 15 }), installable ? t('installButton') : t('title'))
          if (!open) return trigger
          const card = h('div', {
            role: 'presentation', onClick: () => setOpen(false),
            style: { position: 'fixed', inset: 0, zIndex: 1199, background: 'rgba(0,0,0,0.35)' },
          }, h('section', {
            role: 'dialog', 'aria-modal': 'true', 'aria-label': t('title'), onClick: e => e.stopPropagation(),
            style: { position: 'fixed', zIndex: 1200, top: '12vh', left: '50%', transform: 'translateX(-50%)',
              width: 'min(520px, 92vw)', maxHeight: '76vh', overflow: 'auto', boxSizing: 'border-box', padding: 16,
              background: token('bg-layer-1'), color: token('label-primary'), border: line, borderRadius: 12,
              boxShadow: '0 12px 40px rgba(0,0,0,0.35)', fontSize: 14, lineHeight: 1.5 },
          }, h('div', { style: { ...row, justifyContent: 'space-between', marginBottom: 8 } },
            h('strong', null, t('title')),
            h('button', { type: 'button', style: quiet, onClick: () => setOpen(false), 'aria-label': t('close') }, t('close'))),
          h('p', { style: { ...muted, margin: '4px 0 12px' } }, view?.root || ''),
          error && h('p', { role: 'alert', style: { ...text, color: token('label-error') } }, error),
          body))
          return h(React.Fragment, null, trigger, Portal ? h(Portal, null, card) : card)
        }
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'inhuman-shipyard:install', locale: ns,
        }, Composer))
      },
    }
  },
})
