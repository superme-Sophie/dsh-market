/**
 * Secret vault Host half: the agent tool, the browser routes behind the
 * settings page, and the Win+O picker install actions. Storage and crypto
 * live in `vault-core.js`; the picker helper lives in `picker.ps1`.
 * @module
 */

import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  VAULT_DIR_NAME,
  Vault, vaultPathFor, resolveDshHome, runPowerShell, maskValue,
} from './vault-core.js'

export const name = 'secret-vault'
export const inject = ['tools']

const ROUTE_PREFIX = '/api/secret-vault'

/** The actions the tool and the settings page share. */
const TOOL_ACTIONS = ['list', 'get', 'set', 'delete', 'copy', 'export', 'import', 'hotkey']

const parameters = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: TOOL_ACTIONS,
      description: 'Vault operation to run.',
    },
    id: { type: 'string', description: 'Secret id from `list` (get/set/delete/copy).' },
    query: { type: 'string', description: 'Optional case-insensitive filter over title/group/username/notes for `list` and `get`.' },
    title: { type: 'string', description: 'Display name; unique per (title, scope) pair. Required for `set`.' },
    value: { type: 'string', description: 'Secret value to store. Required for `set` of a new secret; omit when only updating metadata of an existing id.' },
    scopeLevel: {
      type: 'string',
      enum: ['global', 'workspace', 'session'],
      description: 'Storage granularity: `global` (everywhere), `workspace` (one directory tree), `session` (this Session only). Defaults to `global`. `list` also accepts it as a filter.',
    },
    scopeRef: {
      type: 'string',
      description: '`workspace`: directory path (defaults to the current Session workspace). `session`: Session id (defaults to the current Session). Ignored for `global`.',
    },
    group: { type: 'string', description: 'Optional free-form folder label, e.g. `dev` or `cloud`.' },
    username: { type: 'string', description: 'Optional account name shown beside the title.' },
    url: { type: 'string', description: 'Optional related URL.' },
    notes: { type: 'string', description: 'Optional free-text notes.' },
    reveal: {
      type: 'boolean',
      description: '`get` only: return the plaintext value. The value then becomes part of the session log; prefer `copy` when the value only has to reach the clipboard.',
    },
    passphrase: { type: 'string', description: 'Export/import encryption passphrase (minimum 4 characters).' },
    path: {
      type: 'string',
      description: '`export`: absolute .svault file to write. `import`: absolute path of the .svault container to read.',
    },
    policy: {
      type: 'string',
      enum: ['merge', 'skip', 'replace'],
      description: '`import` conflict handling: `merge` updates changed twins (default), `skip` keeps existing entries, `replace` overwrites them.',
    },
    operation: {
      type: 'string',
      enum: ['install', 'uninstall', 'status'],
      description: '`hotkey` only: install or remove the desktop picker (Windows), or report its status.',
    },
  },
  required: ['action'],
  additionalProperties: false,
}

const outputSchema = {
  type: 'object',
  required: ['ok', 'action'],
  properties: {
    ok: { type: 'boolean' },
    action: { type: 'string' },
    message: { type: 'string' },
    revealed: { type: 'boolean' },
    value: { type: 'string' },
    container: { type: 'object' },
    entries: { type: 'array', items: { type: 'object' } },
    entry: { type: 'object' },
    report: { type: 'object' },
    status: { type: 'object' },
  },
  additionalProperties: false,
}

function callTitle(args) {
  const where = args.scopeLevel && args.scopeLevel !== 'global' ? ` (${args.scopeLevel})` : ''
  switch (args.action) {
    case 'list': return 'Secret vault: list'
    case 'get': return `Secret vault: get${args.title ? ` ${args.title}` : args.id ? ` ${args.id}` : ''}`
    case 'set': return `Secret vault: save ${args.title ?? ''}${where}`.trimEnd()
    case 'delete': return `Secret vault: delete ${args.id ?? args.title ?? ''}`.trimEnd()
    case 'copy': return `Secret vault: copy ${args.id ?? args.title ?? ''}`.trimEnd()
    case 'export': return 'Secret vault: export'
    case 'import': return 'Secret vault: import'
    case 'hotkey': return `Secret vault: hotkey ${args.operation ?? ''}`.trimEnd()
    default: return 'Secret vault'
  }
}

/** Views never carry the secret value or the passphrase. */
function safeRawInput(args) {
  const { value, passphrase, ...rest } = args ?? {}
  void value
  void passphrase
  return rest
}

function textBlock(text) {
  return { type: 'text', text }
}

/** Clipboard write with no quoting pitfalls: the value travels as base64. STA + retries dodge transient clipboard locks. */
function base64Utf8(text) {
  return Buffer.from(text, 'utf8').toString('base64')
}

async function copyToHostClipboard(value) {
  const snippet = `
$ErrorActionPreference = 'Stop'
$b64 = '${base64Utf8(value)}'
$done = $false
for ($i = 0; $i -lt 8 -and -not $done; $i++) {
  try {
    Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64)))
    $done = $true
  } catch [System.Runtime.InteropServices.ExternalException], [System.Runtime.InteropServices.COMException] {
    Start-Sleep -Milliseconds (250 * ($i + 1))
  }
}
if (-not $done) { throw 'clipboard is locked by another process' }
`
  // -STA keeps Set-Clipboard off the MTA threads that cannot own the clipboard.
  const encoded = Buffer.from(snippet, 'utf16le').toString('base64')
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  await promisify(execFile)('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded,
  ], { windowsHide: true, timeout: 30_000, maxBuffer: 1 * 1024 * 1024 })
}

/** The shared operation surface behind the tool and the settings page routes. */
function createVaultService(ctx, extras) {
  let cached
  let cachedError

  async function withVault() {
    if (cached !== undefined) return cached
    try {
      cached = await Vault.open(vaultPathFor())
      cachedError = undefined
    } catch (error) {
      cachedError = error
      throw error
    }
    return cached
  }

  async function op(name, body = {}, exec = {}) {
    let vault
    try {
      vault = await withVault()
    } catch (error) {
      const message = String(error?.message ?? '')
      if (message.includes('integrity check failed') || message.includes('not a dsh-secret-vault')) {
        cached = undefined
        vault = await withVault()
      } else {
        throw error
      }
    }
    switch (name) {
      case 'list': return runList(vault, body)
      case 'get': return runGet(vault, body)
      case 'set': return runSet(vault, body, exec, ctx)
      case 'delete': return runDelete(vault, body)
      case 'copy': return runCopy(vault, body)
      case 'export': return runExport(vault, body)
      case 'import': return runImport(vault, body)
      case 'hotkey': return runHotkey(body, extras)
      default: throw new Error(`unknown vault operation: ${name}`)
    }
  }

  return { op, status: () => ({ ready: cached !== undefined, error: cachedError ? String(cachedError.message) : undefined }) }
}

function filterEntries(entries, query) {
  const q = String(query ?? '').trim().toLowerCase()
  if (q === '') return entries
  return entries.filter((entry) => [entry.title, entry.group, entry.username, entry.notes, entry.scope.ref]
    .some((field) => String(field ?? '').toLowerCase().includes(q)))
}

/** Most-specific scope facts of the caller: session id and working directory when known. */
async function callerScope(exec, ctx) {
  const agent = exec?.agent
  if (agent === undefined) return {}
  const cwdService = ctx.get('workingDirectory')
  let cwd
  if (cwdService !== undefined) {
    try { cwd = await cwdService.ensure(agent) } catch { cwd = undefined }
  }
  return { sessionId: agent.id, cwd }
}

/** Shared resolution for `get` and `copy`: explicit id, else query/title over the caller's scope chain. */
async function resolveEntry(vault, body, exec, ctx) {
  if (body.id !== undefined && body.id !== '') {
    const entry = vault.get(String(body.id))
    if (entry === undefined) throw new Error(`unknown secret id: ${body.id}`)
    return entry
  }
  const chain = vault.resolveChain(await callerScope(exec, ctx))
  const matches = filterEntries(chain, body.query)
  if (matches.length === 0) throw new Error('no secret matches the query')
  const title = String(body.title ?? '').trim().toLowerCase()
  const titled = title !== '' ? matches.find((candidate) => String(candidate.title).trim().toLowerCase() === title) : undefined
  if (titled !== undefined) return titled
  if (matches.length > 1) throw new Error(`query matches ${matches.length} secrets; narrow it or pass an id from \`list\``)
  return matches[0]
}

function runList(vault, body) {
  const query = body.query
  const scopeLevel = body.scopeLevel
  let entries = vault.list()
  if (scopeLevel !== undefined && scopeLevel !== '') entries = entries.filter((entry) => entry.scope.level === scopeLevel)
  entries = filterEntries(entries, query)
  return { ok: true, action: 'list', entries }
}

async function runGet(vault, body, exec, ctx) {
  const reveal = body.reveal === true
  const entry = await resolveEntry(vault, body, exec, ctx)
  const value = vault.resolveValue(entry.id).value
  return {
    ok: true,
    action: 'get',
    revealed: reveal,
    entry: { ...entry, value: undefined, preview: maskValue(value) },
    ...(reveal ? { value } : {}),
  }
}

async function runSet(vault, body, exec, ctx) {
  if (body.id === undefined && (body.value === undefined || body.value === '')) {
    throw new Error('`value` is required when storing a new secret')
  }
  const input = { ...body }
  const needsRef = input.scopeLevel === 'workspace' || input.scopeLevel === 'session'
  if (needsRef && (input.scopeRef === undefined || String(input.scopeRef).trim() === '')) {
    const scope = await callerScope(exec, ctx)
    input.scopeRef = input.scopeLevel === 'session' ? scope.sessionId : scope.cwd
    if (input.scopeRef === undefined || String(input.scopeRef).trim() === '') {
      throw new Error(`scopeRef is required for ${input.scopeLevel} scope from this caller`)
    }
  }
  const entry = vault.upsert(input)
  return { ok: true, action: 'set', entry }
}

function runDelete(vault, body) {
  const removed = vault.remove(String(body.id ?? ''))
  return { ok: true, action: 'delete', message: `deleted "${removed.title}"` }
}

async function runCopy(vault, body, exec, ctx) {
  const entry = await resolveEntry(vault, body, exec, ctx)
  const { value } = vault.resolveValue(entry.id)
  await copyToHostClipboard(value)
  return { ok: true, action: 'copy', message: `copied "${entry.title}" to the clipboard` }
}

async function runExport(vault, body) {
  const passphrase = String(body.passphrase ?? '')
  const container = vault.exportTo(passphrase)
  if (body.path !== undefined && body.path !== '') {
    const path = String(body.path)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify(container, null, 2)}\n`, { mode: 0o600 })
    return { ok: true, action: 'export', message: `wrote ${container.count} secret(s) to ${path}`, report: { count: container.count, path } }
  }
  return { ok: true, action: 'export', container, report: { count: container.count } }
}

async function runImport(vault, body) {
  let container
  if (body.path !== undefined && body.path !== '') {
    container = JSON.parse(readFileSync(String(body.path), 'utf8'))
  } else if (typeof body.container === 'string' && body.container !== '') {
    container = JSON.parse(body.container)
  } else {
    throw new Error('`path` or `container` is required for import')
  }
  const report = vault.importFrom(container, String(body.passphrase ?? ''), body.policy ?? 'merge')
  return { ok: true, action: 'import', report }
}

const RUN_KEY_NAME = 'DSH Secret Vault Picker'

/** MOD_ALT/MOD_CONTROL/MOD_SHIFT/MOD_WIN bits, keyed by hotkey token. */
const MODIFIER_BITS = { win: 8, control: 2, ctrl: 2, alt: 1, shift: 4 }

/** Fallback combos tried in order when the configured one is already taken. */
const HOTKEY_FALLBACKS = ['win+shift+o', 'win+alt+o', 'ctrl+alt+o', 'ctrl+shift+o']

/** Parse a 'win+shift+o'-style hotkey; letters and digits only. */
function parseHotkey(hotkey) {
  const parts = String(hotkey ?? '').toLowerCase().split('+').map((part) => part.trim()).filter(Boolean)
  if (parts.length < 2) throw new Error(`hotkey must look like "win+o", got: ${hotkey}`)
  const key = parts.pop()
  let modifiers = 0
  for (const part of parts) {
    const bit = MODIFIER_BITS[part]
    if (bit === undefined) throw new Error(`unknown hotkey modifier: ${part}`)
    modifiers |= bit
  }
  let vk
  if (/^[a-z]$/.test(key)) vk = 0x41 + key.charCodeAt(0) - 97
  else if (/^[0-9]$/.test(key)) vk = 0x30 + Number(key)
  else if (/^f([1-9]|1[0-2])$/.test(key)) vk = 0x70 + Number(key.slice(1)) - 1
  else throw new Error(`unsupported hotkey key: ${key} (letters, digits, F1-F12)`)
  return { modifiers, vk, label: parts.join('+') + '+' + key }
}

function installDir() {
  return join(resolveDshHome(), 'secret-vault')
}

function pickerConfigPath() {
  return join(installDir(), 'picker.config.json')
}

async function runHotkey(body, extras) {
  const operation = body.operation ?? 'status'
  if (operation === 'install') return installPicker(extras)
  if (operation === 'uninstall') return uninstallPicker()
  return { ok: true, action: 'hotkey', status: await pickerStatus() }
}

async function installPicker(extras) {
  const source = extras?.pickerSource
  if (source === undefined || !existsSync(source)) throw new Error('picker script missing from the installed bundle')
  // A previous picker instance would keep its old hotkey registered; replace it
  // BEFORE probing so the preferred combination is evaluated fairly.
  await runPowerShell(`
$ErrorActionPreference = 'Continue'
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*-File*secret-vault*picker.ps1*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 400
`)
  const requested = parseHotkey(extras?.hotkey ?? 'win+o')
  const tried = [requested, ...HOTKEY_FALLBACKS.map(parseHotkey)]
  // Pick the first combo this process can actually register.
  let chosen = null
  for (const candidate of tried) {
    const probe = `
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool RegisterHotKey(System.IntPtr h, int i, uint m, uint k);' -Name P -Namespace Hot -ErrorAction Stop | Out-Null
Add-Type -AssemblyName PresentationFramework | Out-Null
$w = New-Object Windows.Window
$h = New-Object Windows.Interop.WindowInteropHelper -ArgumentList $w
$null = $h.EnsureHandle()
if ([Hot.P]::RegisterHotKey($h.Handle, 9, [uint32]${candidate.modifiers}, [uint32]${candidate.vk})) { 'ok' } else { 'taken' }
`
    try {
      if (await runPowerShell(probe) === 'ok') { chosen = candidate; break }
    } catch { /* probe failure: try the next candidate */ }
  }
  if (chosen === null) throw new Error(`every picker hotkey is taken (tried: ${tried.map((h) => h.label).join(', ')})`)
  const targetDir = installDir()
  mkdirSync(targetDir, { recursive: true })
  const target = join(targetDir, 'picker.ps1')
  copyFileSync(source, target)
  writeFileSync(pickerConfigPath(), `${JSON.stringify({
    vaultPath: vaultPathFor(),
    clearClipboardSeconds: 30,
    hotkey: chosen,
    requestedHotkey: requested.label,
  }, null, 2)}\n`, { mode: 0o600 })
  const escapedTarget = target.replace(/'/g, "''")
  await runPowerShell(`
$ErrorActionPreference = 'Stop'
# Migrate away from the legacy HKCU Run entry (a single autostart mechanism now).
Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name '${RUN_KEY_NAME}' -ErrorAction SilentlyContinue
# Task Scheduler launches the picker outside any parent process tree, so it
# survives the caller and starts at every logon.
schtasks /Create /TN '${RUN_KEY_NAME}' /SC ONLOGON /RL LIMITED /F /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File '${escapedTarget}'" | Out-Null
schtasks /Run /TN '${RUN_KEY_NAME}' | Out-Null
`)
  const status = await pickerStatus()
  const note = chosen.label === requested.label
    ? ''
    : ` Windows reserves ${requested.label}, so the picker uses ${chosen.label} instead (set "pickerHotkey" in the plugin config to choose another).`
  return {
    ok: true,
    action: 'hotkey',
    status: { ...status, hotkey: chosen.label, requestedHotkey: requested.label },
    message: `picker installed and started; it also starts at login.${note}`,
  }
}

async function uninstallPicker() {
  await runPowerShell(`
$ErrorActionPreference = 'Continue'
schtasks /Delete /TN '${RUN_KEY_NAME}' /F 2>$null
Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name '${RUN_KEY_NAME}' -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*-File*secret-vault*picker.ps1*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
`)
  return { ok: true, action: 'hotkey', status: await pickerStatus(), message: 'picker removed (installed files kept)' }
}

async function pickerStatus() {
  const out = await runPowerShell(`
$ErrorActionPreference = 'SilentlyContinue'
$taskText = (schtasks /Query /TN '${RUN_KEY_NAME}' 2>$null) -join ' '
$p = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*-File*secret-vault*picker.ps1*' } |
  Select-Object -First 1
@{ autostart = ($taskText.Length -gt 0); running = [bool]$p } | ConvertTo-Json -Compress
`)
  let parsed = {}
  try { parsed = JSON.parse(out) } catch { /* empty output means nothing matched */ }
  let hotkey
  let requestedHotkey
  try {
    const saved = JSON.parse(readFileSync(pickerConfigPath(), 'utf8'))
    hotkey = saved.hotkey?.label
    requestedHotkey = saved.requestedHotkey
  } catch { /* no config yet */ }
  const installed = existsSync(pickerConfigPath())
  return { autostart: parsed.autostart === true, running: parsed.running === true, installed, hotkey, requestedHotkey }
}

/** JSON POST helper for the settings page routes. */
async function readJsonBody(request) {
  try {
    return await request.json()
  } catch {
    throw new Error('request body must be JSON')
  }
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

const WS_MAGIC = '258EAFA9-E714-47DA-95CA-C5AB0DC85B11'

/** One minimal server-side WebSocket text channel (single frames, no fragmentation). */
class WsChannel {
  constructor(socket) {
    this.socket = socket
    this.buffer = Buffer.alloc(0)
    this.fragments = []
  }

  send(text) {
    if (this.socket.destroyed) return
    const payload = Buffer.from(text, 'utf8')
    const length = payload.length
    let header
    if (length <= 125) {
      header = Buffer.from([0x81, length])
    } else if (length <= 65535) {
      header = Buffer.alloc(4)
      header[0] = 0x81
      header[1] = 126
      header.writeUInt16BE(length, 2)
    } else {
      header = Buffer.alloc(10)
      header[0] = 0x81
      header[1] = 127
      header.writeBigUInt64BE(BigInt(length), 2)
    }
    this.socket.write(Buffer.concat([header, payload]))
  }

  close(code = 1000) {
    if (this.socket.destroyed) return
    const payload = Buffer.alloc(2)
    payload.writeUInt16BE(code, 0)
    this.socket.write(Buffer.concat([Buffer.from([0x88, 2]), payload]))
    this.socket.end()
  }

  /** Feed one transport chunk; dispatches each complete text frame via onMessage. */
  feed(chunk, onMessage) {
    this.buffer = Buffer.concat([this.buffer, chunk])
    for (;;) {
      if (this.buffer.length < 2) return
      const fin = (this.buffer[0] & 0x80) !== 0
      const opcode = this.buffer[0] & 0x0f
      const masked = (this.buffer[1] & 0x80) !== 0
      let length = this.buffer[1] & 0x7f
      let offset = 2
      if (length === 126) {
        if (this.buffer.length < offset + 2) return
        length = this.buffer.readUInt16BE(offset)
        offset += 2
      } else if (length === 127) {
        if (this.buffer.length < offset + 8) return
        const big = this.buffer.readBigUInt64BE(offset)
        if (big > BigInt(16 * 1024 * 1024)) { this.close(1009); return }
        length = Number(big)
        offset += 8
      }
      const maskLength = masked ? 4 : 0
      if (this.buffer.length < offset + maskLength + length) return
      const mask = this.buffer.subarray(offset, offset + maskLength)
      const payload = this.buffer.subarray(offset + maskLength, offset + maskLength + length)
      if (masked) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]
      }
      this.buffer = this.buffer.subarray(offset + maskLength + length)
      if (opcode === 0x8) { this.close(1000); return }
      if (opcode === 0x9) { this.sendControl(0xa, payload); continue }
      if (opcode === 0xa) continue
      if (opcode === 0x1 || opcode === 0x0) {
        if (fin) {
          const whole = Buffer.concat([...this.fragments, payload])
          this.fragments = []
          onMessage(whole.toString('utf8'))
        } else {
          this.fragments.push(payload)
        }
      }
    }
  }

  sendControl(opcode, payload) {
    if (this.socket.destroyed) return
    this.socket.write(Buffer.concat([Buffer.from([0x80 | opcode, payload.length]), payload]))
  }
}

/** Serve the vault over one authenticated WebSocket connection. */
function handleVaultSocket(req, socket, head, service, connection) {
  // Upgrades claim an API Peer through admitConnection (the gateway mux uses
  // the same call); the release must run when the socket dies.
  const admission = connection.admitConnection(req)
  if ('rejection' in admission) {
    try {
      socket.write(`HTTP/1.1 ${admission.rejection} Upgrade refused\r\nConnection: close\r\n\r\n`)
    } catch { /* socket already gone */ }
    socket.destroy()
    return
  }
  const release = () => {
    void admission.release().catch(() => { /* peer already released */ })
  }
  const closed = () => {
    socket.removeListener('error', release)
    release()
  }
  socket.on('error', release)
  socket.once('close', closed)
  const key = req.headers['sec-websocket-key']
  if (typeof key !== 'string') {
    socket.destroy()
    return
  }
  const accept = createHash('sha1').update(key + WS_MAGIC).digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
  const channel = new WsChannel(socket)
  socket.on('data', (chunk) => {
    try {
      channel.feed(chunk, (text) => {
        let id = null
        let op = ''
        let body = {}
        try {
          const parsed = JSON.parse(text)
          id = parsed.id
          op = String(parsed.op ?? '')
          body = parsed.body ?? {}
        } catch {
          channel.send(JSON.stringify({ id: null, ok: false, message: 'frame is not JSON' }))
          return
        }
        service.op(op, body, {})
          .then((result) => channel.send(JSON.stringify({ id, ok: true, result })))
          .catch((error) => channel.send(JSON.stringify({ id, ok: false, message: String(error?.message ?? error) })))
      })
    } catch {
      socket.destroy()
    }
  })
}

export async function apply(ctx, config = {}) {
  const service = createVaultService(ctx, {
    pickerSource: fileURLToPath(new URL('./picker.ps1', import.meta.url)),
    hotkey: String(config.pickerHotkey ?? 'win+o'),
  })
  const effects = []

  effects.push(ctx.tools.register({
    name: 'secret_vault',
    description:
      'Save and reuse secrets (API keys, passwords, tokens) at three granularities: global, per-workspace, or per-Session. '
      + '`list` shows metadata and masked previews only. `get` returns a masked preview unless `reveal` is true — a revealed value enters the session log, so prefer `copy`, which places the plaintext on the clipboard without showing it. '
      + 'Secrets a user types anywhere should live in the vault, never pasted as plain text into the conversation.',
    parameters,
    output: {
      schema: outputSchema,
      render(args, value) {
        const v = value
        if (!v.ok) return [textBlock(`Secret vault ${args.action} failed: ${v.message ?? 'unknown error'}`)]
        switch (args.action) {
          case 'list': {
            if (v.entries.length === 0) return [textBlock('Vault is empty.')]
            const lines = v.entries.map((entry) => {
              const scope = entry.scope.level === 'global' ? 'global' : `${entry.scope.level}:${entry.scope.ref}`
              const meta = [entry.group, entry.username].filter(Boolean).join(' / ')
              return `- ${entry.title} [${scope}] ${meta ? `(${meta}) ` : ''}preview=${entry.preview} id=${entry.id}`
            })
            return [textBlock(`${v.entries.length} secret(s):\n${lines.join('\n')}`)]
          }
          case 'get': {
            const head = `"${v.entry.title}" (${v.entry.scope.level}) preview=${v.entry.preview}`
            if (v.revealed) {
              return [textBlock(`${head}\nRevealed value (now part of this session log): ${v.value}`)]
            }
            return [textBlock(`${head}\nPlaintext withheld. Pass \`reveal: true\` only when the value itself must be used; prefer the \`copy\` action to place it on the clipboard.`)]
          }
          case 'set':
            return [textBlock(`Saved "${v.entry.title}" [${v.entry.scope.level}${v.entry.scope.ref ? `:${v.entry.scope.ref}` : ''}] preview=${v.entry.preview}`)]
          case 'delete':
          case 'copy':
            return [textBlock(v.message)]
          case 'export':
            return [textBlock(`Exported ${v.report.count} secret(s), encrypted with the passphrase${v.report.path ? ` → ${v.report.path}` : ''}.`)]
          case 'import':
            return [textBlock(`Imported ${v.report.total}: ${v.report.added} added, ${v.report.updated} updated, ${v.report.skipped} skipped.`)]
          case 'hotkey': {
            const s = v.status ?? {}
            const combo = s.hotkey ? `, hotkey: ${s.hotkey}${s.requestedHotkey && s.requestedHotkey !== s.hotkey ? ` (requested ${s.requestedHotkey})` : ''}` : ''
            return [textBlock(`Picker — installed: ${s.installed === true}, autostart: ${s.autostart === true}, running: ${s.running === true}${combo}${v.message ? `\n${v.message}` : ''}`)]
          }
          default:
            return [textBlock('done')]
        }
      },
    },
    execute(args, exec) {
      return service.op(args.action, args, exec ?? {})
    },
    presentCall(args) {
      return { card: 'generic', title: callTitle(args), kind: args.action === 'delete' ? 'delete' : 'other', rawInput: safeRawInput(args) }
    },
    presentResult(args, result) {
      if (result.isError) return undefined
      return { card: 'generic', title: `${callTitle(args)} — done` }
    },
    isConcurrencySafe(args) {
      return args.action === 'list' || (args.action === 'get' && args.reveal !== true)
    },
  }))

  // Settings page routes (browser owner only; Connection enforces the trust fence).
  const connection = ctx.get('connection')
  if (connection?.fetch !== undefined) {
    for (const op of TOOL_ACTIONS) {
      effects.push(ctx.effect(() => connection.fetch.register({
        path: `${ROUTE_PREFIX}/${op}`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: async (request) => {
          try {
            const body = await readJsonBody(request)
            const result = await service.op(op, body, {})
            return jsonResponse(result)
          } catch (error) {
            return jsonResponse({ ok: false, message: String(error?.message ?? error) }, 400)
          }
        },
      }), `secret-vault: route ${op}`))
    }
  }

  // Data channel over WebSocket: the desktop page runs on a custom scheme whose
  // handler does not forward /api, so the page reaches the host through the
  // stream base URL instead (same credential jar as the Remote mux).
  const webServer = ctx.get('webServer')
  if (webServer?.registerUpgrade !== undefined && connection !== undefined) {
    effects.push(webServer.registerUpgrade({
      path: `${ROUTE_PREFIX}/ws`,
      handler: (req, socket, head) => handleVaultSocket(req, socket, head, service, connection),
    }))
  }

  // Warm the vault (unwrap once per process); activation survives a missing vault.
  ctx.effect(() => {
    service.op('list', {}).catch((error) => {
      ctx.logger?.warn?.(`secret-vault: ${String(error?.message ?? error)}`)
    })
  }, 'secret-vault: warm vault')

  // Route self-test: call our own exact route through the shared handler as the
  // owner peer and record the real response, so registration/matching problems
  // are observable from the filesystem.
  if (connection?.fetch !== undefined) {
    ctx.effect(async () => {
      const result = { at: new Date().toISOString(), route: `${ROUTE_PREFIX}/list` }
      try {
        const handler = connection.createSharedFetchHandler('/api')
        const response = await handler.fetch(
          new Request(`http://localhost${result.route}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          }),
          connection.browserPeer,
        )
        result.status = response.status
        result.body = (await response.text()).slice(0, 300)
      } catch (error) {
        result.error = String(error?.stack ?? error)
      }
      try {
        writeFileSync(join(resolveDshHome(), VAULT_DIR_NAME, 'selftest.json'), `${JSON.stringify(result, null, 2)}\n`)
      } catch { /* diagnostics only */ }
    }, 'secret-vault: route self-test')
  }

  return () => {
    for (const dispose of [...effects].reverse()) {
      try { dispose() } catch { /* best effort teardown */ }
    }
  }
}

export const __internal = { installPicker, uninstallPicker, pickerStatus, pickerConfigPath, installDir }
