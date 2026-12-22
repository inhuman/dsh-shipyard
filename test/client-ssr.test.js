import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// Render the plugin's client bundle with the real DSH React (18.3.1) and
// react-dom/server so a render-side crash (the "black screen" the user saw)
// fails here instead of in the browser. The bundle is plain JS, not a module:
// we capture its window.__ModuleLoader__.load registration and drive apply().

// The built DSH worktree under DSH_INSTALL_DIR has no node_modules; the real
// React lives in the pnpm store of the main checkout. Allow an explicit
// override and fall back to the repo's canonical checkout layout.
const mainCheckout = resolve('/home/id/go/src/github.com/deepseek-ai/deepseek-harness')
const reactDir = process.env.REACT_DIST
  || resolve(mainCheckout, 'node_modules/.pnpm/react@18.3.1/node_modules/react')
const reactDomDir = process.env.REACT_DOM_DIST
  || resolve(mainCheckout, 'node_modules/.pnpm/react-dom@18.3.1_react@18.3.1/node_modules/react-dom')

function loadReact() {
  const pkg = join(reactDir, 'package.json')
  if (!existsSync(pkg)) return null
  const req = createRequire(pkg)
  return {
    createElement: req('react').createElement,
    Fragment: req('react').Fragment,
    useState: req('react').useState,
    useRef: req('react').useRef,
    useEffect: req('react').useEffect,
    renderToStaticMarkup: req(join(reactDomDir, 'server.js')).renderToStaticMarkup,
  }
}

function loadBundle() {
  let registration
  const win = { __ModuleLoader__: { load(value) { registration = value } } }
  const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  new Function('window', code)(win)
  assert.equal(registration.id, '@inhuman/dsh-shipyard')
  return registration.factory
}

// Mount the client plugin against a minimal Cordis-shaped context and hand
// back the registered slot components plus a way to switch the human view the
// remote command answers with.
function mount(React) {
  const components = {}
  const ctx = {
    effect() { return () => {} },
    locale: {
      register() { return () => {} },
      bind() { return key => key },
    },
    sidebarRightTabs: { register() { return () => {} } },
    sidebarRight: { openTab() {} },
    remote: { commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success', text: JSON.stringify(currentView) } } }) } },
    slots: {
      inject(_name, cb) { cb(); return () => {} },
      register(def, component) { components[def.name] = component; return () => {} },
    },
  }
  let currentView = {
    phase: 'idle', root: '/project', installed: true, token: 't1', files: [], checks: [],
    decisions: [], questions: [], changes: [], unlinked: [], pending: [], unapproved: [], problems: [],
    regression: [], evidence: null, request: null, feedback: null, summary: null, previous: 'idle',
    state: 'sha256:x', requests: [],
  }
  const factory = loadBundle()
  const api = factory(spec => {
    if (spec === 'react') return React
    throw new Error('unexpected require: ' + spec)
  })
  api.apply(ctx)
  return {
    components,
    setView(view) { currentView = view },
  }
}

test('sidebar panel body renders its loading state without a null-view crash', async t => {
  const React = loadReact()
  if (!React) { t.skip('React 18.3.1 not found; set DSH_INSTALL_DIR to a built checkout'); return }
  const { components } = mount(React)
  const Body = components['sidebar.right.pane.tab']
  assert.equal(typeof Body, 'function', 'sidebar body registered')
  // The body's first render happens before its status effect resolves, so
  // `view` is null. This is exactly the path that crashed the real tab.
  const translate = key => key
  const markup = React.renderToStaticMarkup(React.createElement(Body, { sessionId: 's1', t: translate }))
  assert.equal(typeof markup, 'string')
  // First render: view is still null, so the header shows the fallback title
  // key and no section contents. The important assertion is that it renders.
  assert.match(markup, /role="status"\s*>title</)
  assert.match(markup, />refresh</)
  assert.ok(markup.length > 40, `rendered markup looks empty: ${markup}`)
})

test('composer control renders for an uninstalled project', async t => {
  const React = loadReact()
  if (!React) { t.skip('React 18.3.1 not found; set DSH_INSTALL_DIR to a built checkout'); return }
  const { components, setView } = mount(React)
  setView({ phase: 'off', root: '/project', installed: false, token: 't1', problems: [] })
  const Composer = components['conversation.input.left']
  assert.equal(typeof Composer, 'function', 'composer control registered')
  const translate = key => key
  const markup = React.renderToStaticMarkup(React.createElement(Composer, { sessionId: 's1', t: translate }))
  assert.match(markup, /shipyard|Shipyard/i)
})
