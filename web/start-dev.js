/**
 * CertiNexus AI — Unified Development Server
 * Automatically starts FastAPI backend (port 8000) and Vite frontend (port 5173)
 * with zero shell-quoting deprecation warnings and clean lifecycle management.
 */

import { execFileSync, spawn } from 'node:child_process'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')

function hasUvicorn(pythonCmd) {
  try {
    execFileSync(pythonCmd, ['-c', 'import uvicorn, fastapi'], { stdio: 'ignore', timeout: 4000 })
    return true
  } catch {
    return false
  }
}

function getPythonPath() {
  const candidates = [
    process.env.PYTHON,
    path.join(projectRoot, '.venv', 'Scripts', 'python.exe'),
    path.join(projectRoot, 'venv', 'Scripts', 'python.exe'),
    path.join(__dirname, 'venv', 'Scripts', 'python.exe'),
    path.join(projectRoot, 'venv', 'bin', 'python'),
    'C:\\Users\\HP\\AppData\\Local\\Programs\\Python\\Python314\\python.exe',
    'python',
    'py',
  ].filter(Boolean)

  for (const candidate of candidates) {
    if ((candidate.includes(path.sep) || candidate.includes('/')) && !fs.existsSync(candidate)) {
      continue
    }
    if (hasUvicorn(candidate)) {
      return candidate
    }
  }
  return 'python'
}

function checkBackendAlive() {
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:8000/api/health', (res) => {
      let body = ''
      res.on('data', (chunk) => { body += chunk })
      res.on('end', () => {
        if (res.statusCode !== 200 && res.statusCode !== 204) return resolve(false)
        try {
          const data = JSON.parse(body || '{}')
          resolve(data.status ? data.status !== 'degraded' : true)
        } catch {
          resolve(true)
        }
      })
    })
    req.on('error', () => resolve(false))
    req.setTimeout(800, () => {
      req.destroy()
      resolve(false)
    })
  })
}

async function waitForBackend(maxAttempts = 60) {
  for (let i = 0; i < maxAttempts; i++) {
    if (backendProcess && backendProcess.exitCode !== null) {
      return false
    }
    const isAlive = await checkBackendAlive()
    if (isAlive) return true
    await new Promise((r) => setTimeout(r, 400))
  }
  return false
}

let backendProcess = null
let frontendProcess = null
let cleaned = false

function cleanup() {
  if (cleaned) return
  cleaned = true
  console.log('\n\x1b[33m[CertiNexus AI]\x1b[0m Shutting down development services...')
  for (const proc of [backendProcess, frontendProcess]) {
    if (!proc || proc.exitCode !== null) continue
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', proc.pid.toString(), '/f', '/t'], { stdio: 'ignore' })
      } else {
        proc.kill('SIGTERM')
      }
    } catch {
      // ignore
    }
  }
  process.exit(0)
}

process.on('SIGINT', cleanup)
process.on('SIGTERM', cleanup)
process.on('exit', cleanup)

async function main() {
  console.log('\x1b[36m╔════════════════════════════════════════════════════════════════╗\x1b[0m')
  console.log('\x1b[36m║   CertiNexus AI — Unified Development Environment              ║\x1b[0m')
  console.log('\x1b[36m╚════════════════════════════════════════════════════════════════╝\x1b[0m\n')

  const isAlreadyRunning = await checkBackendAlive()

  if (isAlreadyRunning) {
    console.log('\x1b[32m✔ [FastAPI]\x1b[0m Backend already active on http://127.0.0.1:8000')
  } else {
    const pythonExe = getPythonPath()
    console.log(`\x1b[34mℹ [FastAPI]\x1b[0m Starting backend server via ${pythonExe}...`)

    backendProcess = spawn(
      pythonExe,
      ['-m', 'uvicorn', 'app.main:app', '--app-dir', 'backend', '--host', '127.0.0.1', '--port', '8000'],
      {
        cwd: projectRoot,
        stdio: 'inherit',
        shell: false,
      }
    )

    backendProcess.on('error', (err) => {
      console.error('\x1b[31m✖ [FastAPI Error]\x1b[0m', err.message)
    })

    const ready = await waitForBackend()
    if (ready) {
      console.log('\x1b[32m✔ [FastAPI]\x1b[0m Backend is ready on http://127.0.0.1:8000\n')
    } else {
      console.log('\x1b[33m⚠ [FastAPI]\x1b[0m Backend still warming up or failed to start; inspect logs above.\n')
    }
  }

  console.log('\x1b[35mℹ [Vite]\x1b[0m Starting React frontend...\n')
  const viteCli = path.join(__dirname, 'node_modules', 'vite', 'bin', 'vite.js')

  if (fs.existsSync(viteCli)) {
    frontendProcess = spawn(process.execPath, [viteCli], {
      cwd: __dirname,
      stdio: 'inherit',
      shell: false,
      env: { ...process.env, CERTINEXUS_BACKEND_MANAGED: '1' },
    })
  } else {
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
    frontendProcess = spawn(npmCmd, ['run', 'dev:vite'], {
      cwd: __dirname,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, CERTINEXUS_BACKEND_MANAGED: '1' },
    })
  }

  frontendProcess.on('exit', () => {
    cleanup()
  })
}

main().catch((err) => {
  console.error('[Fatal Error]', err)
  cleanup()
})
