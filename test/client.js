import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { Config } from '../index.js'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(path.join(rootDir, 'package.json'), 'utf8'))
const patch = await readFile(path.join(rootDir, pkg.dsh.bundle.patch), 'utf8')
const source = await readFile(path.join(rootDir, 'lib/client.js'), 'utf8')
const checks = []
function ok(label, fn) { fn(); checks.push(label) }

let loaded = null
const navigator = { languages: ['zh-CN'], language: 'zh-CN' }
const sandbox = {
  window: { __ModuleLoader__: { load(options) { loaded = options } } },
  navigator,
  console,
}
vm.runInNewContext(source, sandbox, { filename: 'lib/client.js' })

ok('client bundle registers the expected module id and factory', () => {
  assert.ok(loaded)
  assert.equal(loaded.id, 'dsh-grsai-image')
  assert.equal(typeof loaded.factory, 'function')
})

const fakeReact = {
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
}
const fakeJsxRuntime = {
  jsx(type, props) { return { type, props } },
  jsxs(type, props) { return { type, props } },
}
const client = loaded.factory((id) => {
  if (id === 'react') return fakeReact
  if (id === 'react/jsx-runtime') return fakeJsxRuntime
  throw new Error('unexpected client module request: ' + id)
})

ok('client exports apply/inject with the DSH service injection', () => {
  assert.equal(typeof client.apply, 'function')
  assert.deepEqual(Array.from(client.inject), ['slots'])
})

ok('row configuration key matches package name and cordis.patch.yml row id', () => {
  assert.equal(client.ROW_CONFIG_KEY, pkg.name + '#image2')
  assert.match(patch, /id:\s*image2/)
  assert.match(patch, /name:\s*dsh-grsai-image/)
})

ok('client UI fields mirror every Host Config field and match number limits', () => {
  const hostKeys = Object.keys(Config({}))
  const uiFields = client.FIELDS
  assert.deepEqual(Array.from(uiFields, field => field.key), hostKeys)
  assert.deepEqual(Array.from(uiFields, field => field.kind), ['text', 'text', 'text', 'secret', 'text', 'boolean', 'text', 'number', 'number'])
  const timeout = uiFields.find(field => field.key === 'timeoutMs')
  const poll = uiFields.find(field => field.key === 'pollIntervalMs')
  assert.deepEqual({ min: timeout.min, max: timeout.max }, { min: 1, max: 2147483647 })
  assert.deepEqual({ min: poll.min, max: poll.max }, { min: 500, max: 60000 })
})

ok('summary text reflects configurable fields in Chinese and English', () => {
  const zh = client.summaryText()
  assert.match(zh, /文档地址/)
  assert.match(zh, /轮询间隔/)
  assert.doesNotMatch(zh, /质量档位/)
  navigator.languages = ['en-US']
  const en = client.summaryText()
  assert.match(en, /docs URL/)
  assert.match(en, /poll interval/)
  navigator.languages = ['zh-CN']
})

ok('apply injects plugins.row.config and registers the expected keyed row entry', () => {
  const injections = []
  const registrations = []
  const ctx = {
    slots: {
      inject(name, callback) { injections.push(name); return callback() },
      register(options, component) { registrations.push({ options, component }); return () => {} },
    },
  }
  client.apply(ctx)
  assert.deepEqual(injections, ['plugins.row.config'])
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].options.name, 'plugins.row.config')
  assert.equal(registrations[0].options.key, pkg.name + '#image2')
  assert.equal(registrations[0].component({ view: 'summary' }), client.summaryText())
})

process.stdout.write(`grsai client: ${checks.length} checks passed\n`)
for (const label of checks) process.stdout.write('  ok  ' + label + '\n')
