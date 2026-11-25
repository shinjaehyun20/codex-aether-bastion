import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const script = new URL('../../scripts/windows-server.mjs', import.meta.url)

async function fixture(t, built = true) {
  const root = await mkdtemp(join(tmpdir(), 'Aether Bastion proof & spaces '))
  t.after(async () => {
    await run('stop', 8787).catch(() => {})
    await rm(root, { recursive: true, force: true })
  })
  await mkdir(join(root, 'scripts'))
  await copyFile(script, join(root, 'scripts', 'windows-server.mjs'))
  if (built) {
    await mkdir(join(root, 'dist'))
    await writeFile(join(root, 'dist', 'index.html'), '<title>Aether Bastion 3D</title>')
    await writeFile(join(root, 'dist', 'manifest.webmanifest'), '{"name":"Aether Bastion 3D"}')
    await writeFile(join(root, 'dist', 'sw.js'), 'self.addEventListener("install", () => {})')
    await writeFile(join(root, 'outside.txt'), 'private fixture')
  }

  function run(command, port) {
    return exec(process.execPath, [join(root, 'scripts', 'windows-server.mjs'), command], {
      env: { ...process.env, AETHER_PORT: String(port), AETHER_NO_BROWSER: '1', npm_config_offline: 'true' },
      timeout: 18_000,
    })
  }
  return { root, run, state: join(root, 'work', 'windows-server', 'session.json') }
}

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

async function close(server) {
  const closed = once(server, 'close')
  server.close()
  await closed
}

function pidExists(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    throw error
  }
}

test('serves the build, shares one PID across starts, and releases the listener and PID', async t => {
  const project = await fixture(t)
  const reservation = createServer()
  const port = await listen(reservation)
  await close(reservation)
  const origin = 'http://127.0.0.1:' + port
  const [started, duplicate] = await Promise.all([project.run('start', port), project.run('start', port)])
  const session = JSON.parse(await readFile(project.state, 'utf8'))
  assert.equal(session.port, port)
  assert.equal(pidExists(session.pid), true)
  assert.match(started.stdout, new RegExp('PID ' + session.pid))
  assert.match(duplicate.stdout, new RegExp('PID ' + session.pid))
  assert.match(started.stdout + duplicate.stdout, /already running/)
  assert.equal((await fetch(origin)).status, 200)
  assert.match(await (await fetch(origin)).text(), /Aether Bastion 3D/)
  assert.match((await fetch(origin + '/manifest.webmanifest')).headers.get('content-type'), /application\/manifest\+json/)
  const worker = await fetch(origin + '/sw.js', { method: 'HEAD' })
  assert.match(worker.headers.get('content-type'), /javascript/)
  assert.equal(await worker.text(), '')
  const outside = await fetch(origin + '/%2e%2e%5coutside.txt')
  assert.notEqual(outside.status, 200)

  assert.equal(JSON.parse(await readFile(project.state, 'utf8')).pid, session.pid)

  const unauthorized = await fetch(origin + '/__aether_server/stop', { method: 'POST' })
  assert.equal(unauthorized.status, 403)
  assert.equal(pidExists(session.pid), true)

  const interrupted = connect(port, '127.0.0.1')
  await once(interrupted, 'connect')
  interrupted.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n')
  t.after(() => interrupted.destroy())
  const stopped = await project.run('stop', port + 1)
  assert.match(stopped.stdout, new RegExp('PID ' + session.pid + ' exited'))
  assert.equal(pidExists(session.pid), false)
  await assert.rejects(fetch(origin))
  await assert.rejects(stat(project.state), { code: 'ENOENT' })
  const free = createServer()
  await new Promise((resolve, reject) => {
    free.once('error', reject)
    free.listen(port, '127.0.0.1', resolve)
  })
  await close(free)
  assert.match((await project.run('stop', port)).stdout, /already stopped/)
  t.diagnostic('Port ' + port + ' and PID ' + session.pid + ' active during run, absent after stop; port rebound successfully.')
})

test('rejects an unrelated listener even when its PID was written into a bad session', async t => {
  const project = await fixture(t)
  let shutdownRequests = 0
  const unrelated = createServer((request, response) => {
    if (request.method === 'POST') shutdownRequests++
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({ pid: process.pid, proof: '0'.repeat(64) }))
  })
  const port = await listen(unrelated)
  t.after(() => close(unrelated))
  await assert.rejects(project.run('start', port), /already in use/)
  await mkdir(join(project.root, 'work', 'windows-server'), { recursive: true })
  await writeFile(project.state, JSON.stringify({ port, pid: process.pid, key: '1'.repeat(64) }))
  await assert.rejects(project.run('stop', port), /ownership/)
  assert.equal(shutdownRequests, 0)
  assert.equal((await fetch('http://127.0.0.1:' + port)).status, 200)
  assert.equal(pidExists(process.pid), true)
})

test('bootstraps a missing dist with npm ci and the package build', async t => {
  const project = await fixture(t, false)
  const name = 'aether-launcher-build-fixture'
  const version = '1.0.0'
  await writeFile(join(project.root, 'package.json'), JSON.stringify({
    name, version, scripts: { build: 'node scripts/fixture-build.mjs' },
  }))
  await writeFile(join(project.root, 'package-lock.json'), JSON.stringify({
    name, version, lockfileVersion: 3, requires: true, packages: { '': { name, version } },
  }))
  await writeFile(join(project.root, 'scripts', 'fixture-build.mjs'), `
    import { mkdir, writeFile } from 'node:fs/promises'
    await mkdir('dist')
    await writeFile('dist/index.html', '<title>Aether build proof</title>')
  `)
  const reservation = createServer()
  const port = await listen(reservation)
  await close(reservation)
  const started = await project.run('start', port)
  assert.match(started.stdout, /Building the static game/)
  assert.match(started.stdout, /node scripts\/fixture-build\.mjs/)
  assert.match(await (await fetch('http://127.0.0.1:' + port)).text(), /Aether build proof/)
  assert.match((await project.run('stop', port)).stdout, /has no listener/)
})
