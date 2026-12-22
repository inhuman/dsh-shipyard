import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The browser bundle is plain JavaScript loaded by DSH's client module loader.
// This test runs its registration against a minimal Cordis-shaped context so a
// broken apply() or a card that sinks below the start page's visible grid fails
// without a browser.
function load() {
  let registration
  globalThis.window = { __ModuleLoader__: { load(value) { registration = value } } }
  try {
    const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    new Function('window', code)(globalThis.window)
  } finally { delete globalThis.window }
  assert.equal(registration.id, '@inhuman/dsh-shipyard')
  return registration.factory
}

test('client registers the guide card inside the visible Better Sidebar grid and the install control', async () => {
  const factory = load()
  const effects = []
  const slots = []
  const tabs = []
  const dictionaries = []
  const ctx = {
    effect(fn) { effects.push(fn) },
    locale: {
      register(ns, dict) { dictionaries.push([ns, dict]); return () => {} },
      bind(ns) { return key => dictionaries.find(([name]) => name === ns)?.[1].ru?.[key] ?? `${ns}.${key}` },
    },
    sidebarRightTabs: { register(definition) { tabs.push(definition); return () => {} } },
    sidebarRight: { openTab() {} },
    slots: {
      inject(name, callback) { slots.push(name); callback(); return () => {} },
      register(definition, component) { return { definition, component } },
    },
    remote: { commands: { execute: async () => ({ ok: true, value: { result: { kind: 'success', text: '{}' } } }) } },
  }
  const api = factory(name => {
    if (name === 'react') return { createElement: (...args) => args, useState: value => [value, () => {}], useRef: v => v, useEffect() {} }
    throw new Error(`unexpected require: ${name}`)
  })
  assert.ok(api.inject.includes('sidebarRight'))
  api.apply(ctx)
  for (const fn of effects) fn()
  assert.equal(dictionaries[0][0], 'inhumanShipyard')
  assert.deepEqual(slots, ['sidebar.right.pane.tab', 'conversation.input.left'])
  assert.equal(tabs.length, 1)
  assert.equal(tabs[0].kind, 'shipyard')
  // Better Sidebar shows eleven cards plus a persistent More card; a card
  // ordered after them lands in overflow and looks like a missing plugin.
  assert.ok(tabs[0].guide[0].order < 12, `guide order ${tabs[0].guide[0].order} would fall into More`)
  assert.match(tabs[0].guide[0].description(), /установить|install/i)
  // The guide card must carry a glyph so the start-page grid does not show a
  // blank leading slot next to the Shipyard title.
  assert.equal(typeof tabs[0].guide[0].icon, 'function', 'guide card ships an icon')
  assert.equal(tabs[0].guide[0].icon({ size: 16 })[0], 'svg', 'guide icon renders an svg element')
})
