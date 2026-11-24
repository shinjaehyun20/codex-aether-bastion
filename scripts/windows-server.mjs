import { spawn } from 'node:child_process'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { createReadStream } from 'node:fs'
import { access, mkdir, open, readFile, realpath, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { Socket } from 'node:net'
import { dirname, extname, isAbsolute, join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(import.meta.url)
const root = dirname(dirname(script))
const dist = join(root, 'dist')
const runtime = join(root, 'work', 'windows-server')
const sessionPath = join(runtime, 'session.json')
const lockPath = join(runtime, 'launcher.lock')
const logPath = join(runtime, 'server.log')
const host = '127.0.0.1'
const defaultPort = 8787
const control = '/__aether_server/'
const tokenEnv = 'AETHER_SERVER_SESSION_KEY'
const hex = /^[0-9a-f]{64}$/
const origin = port => 'http://' + host + ':' + port
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
}

function validPort(port) {
  return Number.isInteger(port) && port >= 1024 && port <= 65535
}

function requestedPort(text = String(defaultPort)) {
  const port = Number(text)
  if (!/^\d+$/.test(text) || !validPort(port)) throw new Error('AETHER_PORT must be an integer from 1024 to 65535.')
  return port
}

function signature(key, action, challenge, pid) {
  return createHmac('sha256', Buffer.from(key, 'hex')).update(action + ':' + challenge + ':' + pid).digest('hex')
}

function matches(actual, expected) {
  return typeof actual === 'string' && hex.test(actual) &&
    timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'))
}

function pidExists(pid) {
  try {
    process.kill(pid, 0) // Signal zero probes existence without terminating a process.
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    if (error.code === 'EPERM') return true
    throw error
  }
}

function portOpen(port) {
  return new Promise((resolve, reject) => {
    const socket = new Socket()
    socket.setTimeout(500)
    const complete = (result) => { socket.destroy(); resolve(result) }
    socket.once('connect', () => complete(true))
    socket.once('timeout', () => complete(true))
    socket.once('error', (error) => {
      socket.destroy()
      if (error.code === 'ECONNREFUSED') resolve(false)
      else reject(error)
    })
    socket.connect(port, host)
  })
}

async function commandRequest(record, action) {
  const challenge = randomBytes(32).toString('hex')
  const headers = { 'X-Aether-Challenge': challenge }
  if (action === 'stop') headers['X-Aether-Proof'] = signature(record.key, action, challenge, record.pid)
  const response = await fetch(origin(record.port) + control + action, {
    method: action === 'stop' ? 'POST' : 'GET',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(750),
  })
  if (!response.ok) return false
  const result = await response.json()
  return result.pid === record.pid && matches(result.proof, signature(record.key, action + '-reply', challenge, record.pid))
}

async function ownsListener(record) {
  try {
    return await commandRequest(record, 'status')
  } catch {
    return false
  }
}

async function waitFor(check, milliseconds) {
  const until = Date.now() + milliseconds
  while (Date.now() < until) {
    if (await check()) return true
    await delay(100)
  }
  return false
}

async function readSession() {
  let text
  try {
    text = await readFile(sessionPath, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  const record = JSON.parse(text)
  if (!record || !validPort(record.port) || !Number.isInteger(record.pid) || record.pid < 1 ||
      typeof record.key !== 'string' || !hex.test(record.key)) throw new Error('Invalid session record in ' + runtime)
  return record
}

async function withLock(action) {
  await mkdir(runtime, { recursive: true })
  const acquired = await waitFor(async () => {
    try {
      await mkdir(lockPath)
      return true
    } catch (error) {
      if (error.code === 'EEXIST') return false
      throw error
    }
  }, 15_000)
  if (!acquired) throw new Error('Another launcher command holds ' + lockPath)
  try {
    await action()
  } finally {
    await rmdir(lockPath)
  }
}

const exists = async (path) => access(path).then(() => true, error => {
  if (error.code === 'ENOENT') return false
  throw error
})

async function npm(args) {
  const windows = process.platform === 'win32'
  const child = spawn(windows ? (process.env.ComSpec || 'cmd.exe') : 'npm',
    windows ? ['/d', '/c', 'npm', ...args] : args, {
      cwd: root,
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, npm_config_cache: join(runtime, 'npm-cache') },
    })
  const [code] = await once(child, 'exit')
  if (code !== 0) throw new Error('npm ' + args.join(' ') + ' failed.')
}

async function ensureBuild() {
  if (await exists(join(dist, 'index.html'))) return
  if (!(await exists(join(root, 'package-lock.json')))) throw new Error('dist/index.html and package-lock.json are missing.')
  console.log('Building the static game in dist/...')
  const dependencies = ['vite', 'typescript'].map(name => exists(join(root, 'node_modules', name, 'package.json')))
  if (!(await Promise.all(dependencies)).every(Boolean)) await npm(['ci'])
  await npm(['run', 'build'])
  if (!(await exists(join(dist, 'index.html')))) throw new Error('Build did not generate dist/index.html.')
}

function showStarted(record, prefix) {
  const url = origin(record.port) + '/'
  console.log(prefix + ' ' + url + ' (PID ' + record.pid + ').')
  if (process.platform !== 'win32' || process.env.AETHER_NO_BROWSER === '1') return
  const opener = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], {
    detached: true, stdio: 'ignore', windowsHide: true,
  })
  opener.on('error', () => console.error('Open the game in your browser: ' + url))
  opener.unref()
}

async function start() {
  const port = requestedPort(process.env.AETHER_PORT)
  const previous = await readSession()
  if (previous) {
    if (await ownsListener(previous)) {
      showStarted(previous, 'Aether is already running at')
      return
    }
    if (pidExists(previous.pid)) throw new Error('Cannot confirm ownership of the recorded process. Server not started.')
    await unlink(sessionPath)
  }
  if (await portOpen(port)) throw new Error('Port ' + port + ' is already in use. Choose a free AETHER_PORT.')
  await ensureBuild()
  const key = randomBytes(32).toString('hex')
  const log = await open(logPath, 'a')
  let child
  try {
    child = spawn(process.execPath, [script, 'serve', String(port)], {
      cwd: root, detached: true, stdio: ['ignore', log.fd, log.fd], windowsHide: true,
      env: { ...process.env, [tokenEnv]: key },
    })
    await once(child, 'spawn')
  } finally {
    await log.close()
  }
  child.unref()
  const record = { port, key, pid: child.pid }
  await writeFile(sessionPath, JSON.stringify(record) + '\n', { flag: 'wx', mode: 0o600 })
  if (!(await waitFor(() => ownsListener(record), 8000))) {
    if (!pidExists(record.pid)) await unlink(sessionPath)
    throw new Error('Server did not become ready. See ' + logPath)
  }
  showStarted(record, 'Aether is ready at')
}

async function stop() {
  const record = await readSession()
  if (!record) {
    console.log('Aether is already stopped.')
    return
  }
  if (await ownsListener(record)) {
    if (!(await commandRequest(record, 'stop'))) throw new Error('The authenticated shutdown request failed.')
    if (!(await waitFor(() => !pidExists(record.pid), 8000))) throw new Error('The server PID is still present: ' + record.pid)
  } else if (pidExists(record.pid)) {
    throw new Error('Cannot confirm ownership of the recorded process. Server not stopped.')
  }
  await unlink(sessionPath)
  if (await portOpen(record.port)) throw new Error('PID ' + record.pid + ' exited, but port ' + record.port + ' is in use.')
  console.log('Aether stopped. PID ' + record.pid + ' exited and port ' + record.port + ' has no listener.')
}

function send(response, status, message, type = 'text/plain; charset=utf-8') {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  response.end(message)
}

async function serve(port) {
  const key = process.env[tokenEnv]
  if (!key || !hex.test(key)) throw new Error('Missing server session identity.')
  const directory = await realpath(dist)
  const server = createServer(async (request, response) => {
    try {
      const route = (request.url ?? '').split('?')[0]
      if (route.startsWith(control)) {
        const action = route.slice(control.length)
        const challenge = request.headers['x-aether-challenge']
        const method = action === 'stop' ? 'POST' : 'GET'
        if ((action !== 'status' && action !== 'stop') || request.method !== method ||
          typeof challenge !== 'string' || !hex.test(challenge) ||
          (action === 'stop' && !matches(request.headers['x-aether-proof'], signature(key, action, challenge, process.pid)))) {
          send(response, 403, 'Forbidden')
          return
        }
        if (action === 'stop') {
          response.once('finish', () => {
            server.close()
            setTimeout(() => server.closeAllConnections(), 300).unref()
          })
        }
        send(response, 200, JSON.stringify({
          pid: process.pid,
          proof: signature(key, action + '-reply', challenge, process.pid),
        }), 'application/json')
        return
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        send(response, 405, 'Method not allowed')
        return
      }
      const decoded = decodeURIComponent(route)
      if (!decoded.startsWith('/') || decoded.includes('\\') || decoded.includes('\0') ||
          decoded.includes(':') || decoded.split('/').includes('..')) {
        send(response, 404, 'Not found')
        return
      }
      const file = await realpath(join(directory, decoded === '/' ? 'index.html' : decoded.slice(1)))
      const fromDist = relative(directory, file)
      if (isAbsolute(fromDist) || fromDist === '..' || fromDist.startsWith('..' + sep)) {
        send(response, 404, 'Not found')
        return
      }
      const details = await stat(file)
      if (!details.isFile()) {
        send(response, 404, 'Not found')
        return
      }
      response.writeHead(200, {
        'Content-Type': mime[extname(file).toLowerCase()] ?? 'application/octet-stream',
        'Content-Length': details.size,
        'Cache-Control': 'no-cache',
      })
      if (request.method === 'HEAD') response.end()
      else await pipeline(createReadStream(file), response)
    } catch (error) {
      if (response.headersSent) response.destroy()
      else if (error instanceof URIError || ['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) send(response, 404, 'Not found')
      else send(response, 500, 'Unable to serve the request')
    }
  })
  server.requestTimeout = 10_000
  server.listen({ host, port, exclusive: true })
  await once(server, 'listening')
  console.log('Static server listening at ' + origin(port) + '/ (PID ' + process.pid + ').')
}

try {
  const [action, port] = process.argv.slice(2)
  if (action === 'serve') await serve(requestedPort(port))
  else if (action === 'start') await withLock(start)
  else if (action === 'stop') await withLock(stop)
  else throw new Error('Use start.bat or stop.bat.')
} catch (error) {
  console.error('Aether: ' + error.message)
  process.exitCode = 1
}
