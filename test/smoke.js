import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Config, apply } from '../index.js'
import { Context } from '@deepseek-ai/cordis'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { NativeToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(path.join(rootDir, 'package.json'), 'utf8'))
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHAAAAABJRU5ErkJggg==', 'base64')
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>')
const KEY = 'image2-offline-test-key'
process.env.IMAGE2_OFFLINE_KEY = KEY

let behavior = 'async-success'
let pollsBeforeDone = 1
let downloadStatus = 200
let downloadBody = png
let downloadContentLength = null
let downloadAuth = null
const calls = { generate: [], result: [], image: [] }
const pollCounts = new Map()
let serverPort = 0
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  if (url.pathname === '/image') {
    calls.image.push({ authorization: req.headers.authorization })
    downloadAuth = req.headers.authorization
    if (downloadStatus !== 200) { res.writeHead(downloadStatus); res.end('download failed'); return }
    const headers = { 'content-type': 'image/png' }
    if (downloadContentLength !== null) headers['content-length'] = String(downloadContentLength)
    res.writeHead(200, headers)
    res.end(downloadBody)
    return
  }
  if (url.pathname === '/v1/api/result') {
    const id = url.searchParams.get('id')
    calls.result.push({ id, authorization: req.headers.authorization })
    if (behavior === 'poll-http-error') { res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'bad gateway' } })); return }
    if (behavior === 'poll-invalid-json') { res.writeHead(200); res.end('<html>oops</html>'); return }
    if (behavior === 'poll-failed') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id, status: 'failed', error: 'rejected ' + KEY })); return }
    if (behavior === 'poll-violation') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id, status: 'violation', error: 'policy blocked' })); return }
    if (behavior === 'poll-invalid-task') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: '', status: 'running' })); return }
    const count = (pollCounts.get(id) ?? 0) + 1
    pollCounts.set(id, count)
    res.writeHead(200, { 'content-type': 'application/json' })
    if (count <= pollsBeforeDone) { res.end(JSON.stringify({ id, status: 'running', progress: 50 })); return }
    res.end(JSON.stringify({ id, status: 'succeeded', progress: 100, results: [{ url: `http://127.0.0.1:${serverPort}/image` }] }))
    return
  }
  if (url.pathname === '/v1/api/generate' && req.method === 'POST') {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString('utf8')
    let body = null
    try { body = JSON.parse(raw) } catch {}
    calls.generate.push({ url: req.url, authorization: req.headers.authorization, body, raw })
    if (behavior === 'non-json') { res.writeHead(503); res.end('<html>Service unavailable</html>'); return }
    if (behavior === 'http-error') { res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'Rejected ' + KEY } })); return }
    if (behavior === 'initial-failed') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'task-failed', status: 'failed', error: 'Rejected ' + KEY })); return }
    if (behavior === 'initial-violation') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'task-blocked', status: 'violation', error: 'blocked' })); return }
    if (behavior === 'no-task-id') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ status: 'running' })); return }
    if (behavior === 'immediate-success') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'task-now', status: 'succeeded', results: [{ url: `http://127.0.0.1:${serverPort}/image` }] })); return }
    if (behavior === 'no-result-url') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'task-empty', status: 'succeeded', results: [] })); return }
    if (behavior === 'slow-body') { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{'); return }
    pollCounts.clear()
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ id: 'task-1', status: 'running', progress: 10 }))
    return
  }
  res.writeHead(404); res.end('not found')
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
serverPort = server.address().port
const relayUrl = `http://127.0.0.1:${serverPort}/v1`
const runRoot = await mkdtemp(path.join(os.tmpdir(), 'dsh-grsai-smoke-'))
const sessionRoot = path.join(runRoot, 'session-project')
await mkdir(sessionRoot)

const plain = value => (value !== null && typeof value === 'object' && typeof value.get === 'function' ? value.get() : value)
function rawConfig(overrides = {}) {
  return Config({ baseUrl: relayUrl, apiKeyEnv: 'IMAGE2_OFFLINE_KEY', pollIntervalMs: 500, ...overrides })
}
function toolFor(overrides = {}) {
  let tool
  apply({ tools: { register(value) { tool = value } } }, rawConfig(overrides))
  assert.equal(tool.name, 'image2_generate')
  return tool
}
function exec(extra = {}) {
  return { signal: new AbortController().signal, agent: { session: { header: { cwd: sessionRoot } } }, ...extra }
}
function reset(overrides = {}) {
  behavior = 'async-success'
  pollsBeforeDone = 1
  downloadStatus = 200
  downloadBody = png
  downloadContentLength = null
  for (const key of Object.keys(calls)) calls[key].length = 0
  pollCounts.clear()
}
const results = []
async function check(label, fn) {
  await fn()
  results.push(label)
}

try {
  await check('manifest declares future-proof DSH compatibility and no stale inline-viewer dependency', async () => {
    assert.equal(pkg.name, 'dsh-grsai-image')
    assert.equal(pkg.version, '0.11.0')
    assert.equal(pkg.dsh.manifestVersion, 1)
    assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
    assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-plugin-manager'))
    assert.equal(pkg.dependencies?.['@wisdoverse/dsh-inline-media-viewer'], undefined)
    assert.equal(pkg.optionalDependencies?.['@wisdoverse/dsh-inline-media-viewer'], undefined)
    const dshPeers = Object.entries(pkg.peerDependencies).filter(([name]) => name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'))
    assert.ok(dshPeers.length >= 1)
    for (const [, range] of dshPeers) assert.equal(range, '*')
    assert.equal(pkg.engines?.dsh, undefined)
    await readFile(path.join(rootDir, pkg.dsh.bundle.patch), 'utf8')
    await readFile(path.join(rootDir, 'lib/client.js'), 'utf8')
  })

  await check('Config exposes live volatile refs with DSH 0.3 Schemastery defaults', async () => {
    const cfg = Config({})
    assert.deepEqual(Object.keys(cfg), ['baseUrl', 'model', 'docsUrl', 'apiKey', 'apiKeyEnv', 'autoGenerateAssets', 'outputDir', 'timeoutMs', 'pollIntervalMs'])
    for (const value of Object.values(cfg)) assert.equal(typeof value.get, 'function')
    assert.equal(plain(cfg.baseUrl), 'https://grsaiapi.com/v1')
    assert.equal(plain(cfg.model), 'gpt-image-2.6')
    assert.equal(plain(cfg.autoGenerateAssets), false)
    assert.equal(plain(cfg.outputDir), 'imagegen-output')
    assert.equal(plain(cfg.timeoutMs), 180000)
    assert.equal(plain(cfg.pollIntervalMs), 3000)
  })

  await check('registers against real DSH 0.3 Cordis ToolRuntime and NativeToolRegistry', async () => {
    const ctx = new Context()
    let wire
    ctx.provide('systemPrompt')
    ctx.set('systemPrompt', { tools(callback) { wire = callback } })
    new ToolRuntime(ctx)
    ctx.tools.setRoot(new NativeToolRegistry())
    apply(ctx, rawConfig())
    const exposed = await wire({ scope: undefined })
    assert.deepEqual(exposed.schemas.map(schema => schema.name), ['image2_generate'])
    assert.deepEqual(exposed.schemas[0].parameters.required, ['prompt'])
    assert.ok(exposed.schemas[0].parameters.properties.aspectRatio)
    assert.equal(ctx.tools.get('image2_generate').name, 'image2_generate')
    await ctx.fiber.dispose()
  })

  await check('host-side argument validation rejects missing prompt before any request', async () => {
    reset()
    await assert.rejects(toolFor().execute({}, exec()), error => /invalid arguments/.test(error.message) && /prompt/.test(error.message))
    assert.equal(calls.generate.length, 0)
  })

  await check('async submit, poll until succeeded, download without forwarding key, and save file', async () => {
    reset()
    const result = await toolFor().execute({ prompt: 'offline fixture', filename: 'asset.png' }, exec())
    assert.ok(result.includes(path.join(sessionRoot, 'imagegen-output', 'asset.png')))
    assert.deepEqual(await readFile(path.join(sessionRoot, 'imagegen-output', 'asset.png')), png)
    assert.equal(calls.generate.length, 1)
    assert.equal(calls.generate[0].url, '/v1/api/generate')
    assert.equal(calls.generate[0].authorization, 'Bearer ' + KEY)
    assert.deepEqual(calls.generate[0].body, { model: 'gpt-image-2.6', prompt: 'offline fixture', aspectRatio: 'auto', replyType: 'async' })
    assert.equal(calls.result.length, 2)
    assert.deepEqual(calls.result.map(call => call.id), ['task-1', 'task-1'])
    assert.ok(calls.result.every(call => call.authorization === 'Bearer ' + KEY))
    assert.equal(calls.image.length, 1)
    assert.equal(downloadAuth, undefined)
  })

  await check('immediate succeeded response skips polling and duplicate filename keeps original', async () => {
    reset()
    behavior = 'immediate-success'
    const first = await toolFor().execute({ prompt: 'offline fixture', filename: 'dup.png' }, exec())
    const second = await toolFor().execute({ prompt: 'offline fixture', filename: 'dup.png' }, exec())
    assert.ok(first.includes(path.join('imagegen-output', 'dup.png')))
    assert.ok(second.includes(path.join('imagegen-output', 'dup-2.png')))
    assert.equal(calls.result.length, 0)
    assert.deepEqual(await readFile(path.join(sessionRoot, 'imagegen-output', 'dup.png')), png)
    assert.deepEqual(await readFile(path.join(sessionRoot, 'imagegen-output', 'dup-2.png')), png)
  })

  await check('aspectRatio normalization, size fallback, optional forwarding and invalid ratio guard', async () => {
    reset()
    behavior = 'immediate-success'
    const tool = toolFor()
    await tool.execute({ prompt: 'ratio', aspectRatio: '3:4', filename: 'r1.png' }, exec())
    assert.equal(calls.generate.at(-1).body.aspectRatio, '3:4')
    await tool.execute({ prompt: 'pixels', aspectRatio: '1024×768', filename: 'r2.png' }, exec())
    assert.equal(calls.generate.at(-1).body.aspectRatio, '1024x768')
    await tool.execute({ prompt: 'star', aspectRatio: '1280*720', filename: 'r3.png' }, exec())
    assert.equal(calls.generate.at(-1).body.aspectRatio, '1280x720')
    await tool.execute({ prompt: 'size', size: '1536x1024', filename: 'r4.png' }, exec())
    assert.equal(calls.generate.at(-1).body.aspectRatio, '1536x1024')
    await tool.execute({ prompt: 'options', aspectRatio: ' auto ', quality: ' high ', background: ' transparent ', outputFormat: ' png ', filename: 'r5.png' }, exec())
    assert.deepEqual({ aspectRatio: calls.generate.at(-1).body.aspectRatio, quality: calls.generate.at(-1).body.quality, background: calls.generate.at(-1).body.background, outputFormat: calls.generate.at(-1).body.outputFormat }, { aspectRatio: 'auto', quality: 'high', background: 'transparent', outputFormat: 'png' })
    await tool.execute({ prompt: 'empty options', quality: '  ', background: '', outputFormat: '   ', filename: 'r6.png' }, exec())
    assert.deepEqual(Object.keys(calls.generate.at(-1).body).sort(), ['aspectRatio', 'model', 'prompt', 'replyType'])
    const before = calls.generate.length
    await assert.rejects(tool.execute({ prompt: 'bad ratio', aspectRatio: 'wide' }, exec()), /aspectRatio must be/)
    assert.equal(calls.generate.length, before)
  })

  await check('image-to-image sends base64 data URL and explicit apiKey overrides environment key', async () => {
    reset()
    behavior = 'immediate-success'
    await writeFile(path.join(sessionRoot, 'reference.png'), png)
    await writeFile(path.join(sessionRoot, 'reference.jpg'), jpeg)
    const explicit = toolFor({ apiKey: 'explicit-config-key' })
    await explicit.execute({ prompt: 'edit it', image: 'reference.png', filename: 'edited.png' }, exec())
    const first = calls.generate.at(-1)
    assert.equal(first.authorization, 'Bearer explicit-config-key')
    assert.deepEqual(first.body.images, ['data:image/png;base64,' + png.toString('base64')])
    assert.equal('image' in first.body, false)
    const fromEnv = toolFor({ apiKey: '' })
    await fromEnv.execute({ prompt: 'edit jpg', image: path.join(sessionRoot, 'reference.jpg'), filename: 'edited2.png' }, exec())
    assert.equal(calls.generate.at(-1).authorization, 'Bearer ' + KEY)
    assert.deepEqual(calls.generate.at(-1).body.images, ['data:image/jpeg;base64,' + jpeg.toString('base64')])
    assert.deepEqual(await readFile(path.join(sessionRoot, 'imagegen-output', 'edited.png')), png)
  })

  await check('unusable source images fail before any request', async () => {
    reset()
    behavior = 'immediate-success'
    await writeFile(path.join(sessionRoot, 'not-an-image.png'), Buffer.from('not an image'))
    await writeFile(path.join(sessionRoot, 'animated.gif'), gif)
    await assert.rejects(toolFor().execute({ prompt: 'x', image: 'missing.png' }, exec()), /Source image not found/)
    await assert.rejects(toolFor().execute({ prompt: 'x', image: 'not-an-image.png' }, exec()), /Source image contained no supported/)
    await assert.rejects(toolFor().execute({ prompt: 'x', image: 'animated.gif' }, exec()), /PNG, JPEG or WebP/)
    await assert.rejects(toolFor().execute({ prompt: 'x', image: '..' }, exec()), /not a file/)
    assert.equal(calls.generate.length, 0)
  })

  await check('relay HTTP and body failures report status and redact API key', async () => {
    reset()
    behavior = 'http-error'
    await assert.rejects(toolFor().execute({ prompt: 'x' }, exec()), error => /HTTP 401/.test(error.message) && !error.message.includes(KEY))
    behavior = 'initial-failed'
    await assert.rejects(toolFor().execute({ prompt: 'x' }, exec()), error => /HTTP 200/.test(error.message) && /Rejected/.test(error.message) && !error.message.includes(KEY))
    behavior = 'initial-violation'
    await assert.rejects(toolFor().execute({ prompt: 'x' }, exec()), /blocked/)
    behavior = 'non-json'
    await assert.rejects(toolFor().execute({ prompt: 'x' }, exec()), /invalid JSON \(HTTP 503\)/)
    behavior = 'no-task-id'
    await assert.rejects(toolFor().execute({ prompt: 'x' }, exec()), /returned neither a finished result nor a task id/)
  })

  await check('polling failed, violation, HTTP error and invalid JSON fail fast with redaction', async () => {
    for (const [mode, pattern] of [['poll-failed', /rejected/], ['poll-violation', /blocked/], ['poll-http-error', /HTTP 502/], ['poll-invalid-json', /Result query returned invalid JSON/]]) {
      reset()
      behavior = mode
      const started = Date.now()
      await assert.rejects(toolFor({ timeoutMs: 60000, pollIntervalMs: 500 }).execute({ prompt: 'x' }, exec()), error => pattern.test(error.message) && !error.message.includes(KEY))
      assert.ok(Date.now() - started < 5000, mode + ' should fail quickly')
    }
  })

  await check('no result url, failed download and invalid image bytes never save a file', async () => {
    reset()
    behavior = 'no-result-url'
    await assert.rejects(toolFor().execute({ prompt: 'x', filename: 'bad.png' }, exec()), /no image url/)
    reset()
    behavior = 'immediate-success'
    downloadStatus = 404
    await assert.rejects(toolFor().execute({ prompt: 'x', filename: 'bad.png' }, exec()), /Image download failed: HTTP 404/)
    reset()
    behavior = 'immediate-success'
    downloadBody = Buffer.from('not an image')
    await assert.rejects(toolFor().execute({ prompt: 'x', filename: 'bad.png' }, exec()), /contained no supported/)
    const files = await readdir(path.join(sessionRoot, 'imagegen-output'))
    assert.equal(files.includes('bad.png'), false)
  })

  await check('declared download size over 64 MB cap fails before saving', async () => {
    reset()
    behavior = 'immediate-success'
    downloadContentLength = 64 * 1024 * 1024 + 1
    await assert.rejects(toolFor().execute({ prompt: 'x', filename: 'huge.png' }, exec()), /64 MB cap/)
  })

  await check('request timeout covers stalled response body', async () => {
    reset()
    behavior = 'slow-body'
    const started = Date.now()
    await assert.rejects(toolFor({ timeoutMs: 100 }).execute({ prompt: 'x' }, exec()))
    assert.ok(Date.now() - started < 3000)
  })

  await check('abort signal cancels polling delay', async () => {
    reset()
    behavior = 'async-success'
    pollsBeforeDone = 99
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('cancelled by test')), 100)
    try {
      await assert.rejects(toolFor({ timeoutMs: 10000, pollIntervalMs: 500 }).execute({ prompt: 'x' }, exec({ signal: controller.signal })))
    } finally { clearTimeout(timer) }
  })

  await check('outputDir confinement rejects relative escape, junction escape and absolute outside paths', async () => {
    reset()
    const before = calls.generate.length
    await assert.rejects(toolFor({ outputDir: '../outside' }).execute({ prompt: 'x' }, exec()), /inside the active project/)
    await assert.rejects(toolFor({ outputDir: path.join(runRoot, 'elsewhere') }).execute({ prompt: 'x' }, exec()), /inside the active project/)
    await symlink(runRoot, path.join(sessionRoot, 'escape'), 'junction')
    await assert.rejects(toolFor({ outputDir: 'escape/other' }).execute({ prompt: 'x' }, exec()), /inside the active project/)
    assert.equal(calls.generate.length, before)
  })

  await check('exec.cwd fallback works without agent session and filename sanitization blocks traversal', async () => {
    reset()
    behavior = 'immediate-success'
    const result = await toolFor().execute({ prompt: 'fallback cwd', filename: '../../evil name.png' }, exec({ agent: undefined, cwd: sessionRoot }))
    assert.ok(result.includes(path.join('imagegen-output', 'evil-name.png')))
    const missingModel = toolFor({ model: '   ' })
    await assert.rejects(missingModel.execute({ prompt: 'x' }, exec()), /Configure the image2 model/)
    const missingKey = toolFor({ apiKeyEnv: 'IMAGE2_TEST_MISSING_KEY' })
    await assert.rejects(missingKey.execute({ prompt: 'x' }, exec()), /environment variable/)
  })

  await check('GIF and SVG magic bytes map to correct output extensions', async () => {
    reset()
    behavior = 'immediate-success'
    downloadBody = gif
    const gifResult = await toolFor().execute({ prompt: 'gif', filename: 'anim' }, exec())
    assert.ok(gifResult.includes('anim.gif'))
    downloadBody = svg
    const svgResult = await toolFor().execute({ prompt: 'svg', filename: 'vector' }, exec())
    assert.ok(svgResult.includes('vector.svg'))
    assert.deepEqual(await readFile(path.join(sessionRoot, 'imagegen-output', 'vector.svg')), svg)
  })

  await check('volatile live config refs are re-read on every call', async () => {
    reset()
    behavior = 'immediate-success'
    const live = { model: 'model-a' }
    let tool
    apply({ tools: { register(value) { tool = value } } }, {
      baseUrl: { get: () => relayUrl },
      model: { get: () => live.model },
      docsUrl: { get: () => '' },
      apiKey: { get: () => '' },
      apiKeyEnv: { get: () => 'IMAGE2_OFFLINE_KEY' },
      autoGenerateAssets: { get: () => false },
      outputDir: { get: () => 'imagegen-output' },
      timeoutMs: { get: () => 60000 },
      pollIntervalMs: { get: () => 500 },
    })
    await tool.execute({ prompt: 'first', filename: 'live-1.png' }, exec())
    assert.equal(calls.generate.at(-1).body.model, 'model-a')
    live.model = 'model-b'
    await tool.execute({ prompt: 'second', filename: 'live-2.png' }, exec())
    assert.equal(calls.generate.at(-1).body.model, 'model-b')
  })

  process.stdout.write(`grsai smoke: ${results.length} checks passed\n`)
  for (const label of results) process.stdout.write('  ok  ' + label + '\n')
} finally {
  delete process.env.IMAGE2_OFFLINE_KEY
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(runRoot, { recursive: true, force: true })
}
