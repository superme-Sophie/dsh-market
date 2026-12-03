/**
 * Secret vault core: at-rest encryption, passphrase-encrypted export containers,
 * and entry storage shared by the Host plugin and the Win+O picker helper.
 *
 * The bundle's Host half and the PowerShell picker helper must agree on every
 * byte of this format; the PowerShell mirror lives in `picker.ps1`.
 *
 * At-rest envelope (`vault.json`):
 *   { format: 'dsh-secret-vault', version: 1,
 *     crypto: 'dpapi+aes256-cbc+hmac-sha256',
 *     wrappedKey: base64(DPAPI(CurrentUser, entropy) of the 32-byte master key),
 *     iv, ciphertext, mac }
 *   encKey = SHA-256(masterKey || 'enc'), macKey = SHA-256(masterKey || 'mac')
 *   mac    = HMAC-SHA256(macKey, 'v1' || iv || ciphertext)
 *
 * Export container (`.svault`, portable):
 *   { format: 'dsh-secret-vault-export', version: 1,
 *     kdf: { algo: 'PBKDF2-HMAC-SHA256', iterations, salt }, iv, ciphertext, mac }
 *   dk = PBKDF2-SHA256(passphrase, salt, iterations, 64 bytes)
 *   encKey = dk[0..31], macKey = dk[32..63]
 *   mac    = HMAC-SHA256(macKey, 'e1' || iv || ciphertext)
 * @module
 */

import { createCipheriv, createDecipheriv, createHash, createHmac, pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)

/** DSH data root: configured path, then $DSH_HOME, then ~/.dsh (same precedence as dsh-home-paths). */
export function resolveDshHome() {
  const configured = process.env.DSH_HOME
  if (typeof configured === 'string' && configured.trim() !== '') return configured
  return join(homedir(), '.dsh')
}

export const VAULT_DIR_NAME = 'secret-vault'
export const vaultDirFor = (home = resolveDshHome()) => join(home, VAULT_DIR_NAME)
export const vaultPathFor = (home = resolveDshHome()) => join(vaultDirFor(home), 'vault.json')

/** Constant DPAPI entropy shared by the Host half and the picker helper. */
export const DPAPI_ENTROPY = 'dsh-secret-vault/dpapi/v1'

const AT_REST_FORMAT = 'dsh-secret-vault'
const EXPORT_FORMAT = 'dsh-secret-vault-export'
const FORMAT_VERSION = 1
const AT_REST_MAC_LABEL = 'v1'
const EXPORT_MAC_LABEL = 'e1'
export const DEFAULT_KDF_ITERATIONS = 600_000

/**SHA-256-domain-separated subkeys of one master key. */
function subKeys(masterKey) {
  return {
    encKey: createHash('sha256').update(Buffer.concat([masterKey, Buffer.from('enc', 'utf8')])).digest(),
    macKey: createHash('sha256').update(Buffer.concat([masterKey, Buffer.from('mac', 'utf8')])).digest(),
  }
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

function encryptPayload(encKey, macKey, macLabel, plaintext) {
  const iv = randomBytes(16)
  const cipher = createCipheriv('aes-256-cbc', encKey, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const mac = createHmac('sha256', macKey)
    .update(Buffer.concat([Buffer.from(macLabel, 'utf8'), iv, ciphertext]))
    .digest()
  return { iv, ciphertext, mac }
}

function decryptPayload(encKey, macKey, macLabel, { iv, ciphertext, mac }) {
  const expected = createHmac('sha256', macKey)
    .update(Buffer.concat([Buffer.from(macLabel, 'utf8'), iv, ciphertext]))
    .digest()
  if (!constantTimeEqual(expected, mac)) throw new Error('vault integrity check failed (wrong key or tampered file)')
  const decipher = createDecipheriv('aes-256-cbc', encKey, iv)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

/**
 * Run one short PowerShell snippet and return trimmed stdout. Used only for
 * the DPAPI calls (wrap/unwrap) and the picker install actions, because Node
 * has no DPAPI binding. Also exported for the Host half.
 */
export async function runPowerShell(snippet) {
  const encoded = Buffer.from(snippet, 'utf16le').toString('base64')
  const { stdout } = await execFileP(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { windowsHide: true, timeout: 30_000, maxBuffer: 1 * 1024 * 1024 },
  )
  return stdout.trim()
}

/** Wrap the master key with Windows DPAPI (CurrentUser); rejects off Windows. */
async function dpapiWrap(masterKey) {
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security | Out-Null
$bytes = [Convert]::FromBase64String('${masterKey.toString('base64')}')
$entropy = [Text.Encoding]::UTF8.GetBytes('${DPAPI_ENTROPY}')
$wrapped = [Security.Cryptography.ProtectedData]::Protect($bytes, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Out.Write([Convert]::ToBase64String($wrapped))
`
  const wrapped = await runPowerShell(script)
  if (!/^[A-Za-z0-9+/=]+$/.test(wrapped)) throw new Error('DPAPI wrap returned unexpected output')
  return wrapped
}

/** Unwrap the master key saved in a vault envelope with DPAPI. */
async function dpapiUnwrap(wrappedBase64, vaultPath) {
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security | Out-Null
$wrapped = [Convert]::FromBase64String('${wrappedBase64}')
$entropy = [Text.Encoding]::UTF8.GetBytes('${DPAPI_ENTROPY}')
$key = [Security.Cryptography.ProtectedData]::Unprotect($wrapped, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Out.Write([Convert]::ToBase64String($key))
`
  const unwrapped = await runPowerShell(script)
  if (!/^[A-Za-z0-9+/=]+$/.test(unwrapped)) throw new Error(`cannot unwrap vault key for ${vaultPath}: DPAPI failed`)
  return Buffer.from(unwrapped, 'base64')
}

/** Normalize a workspace path so equivalent spellings match one scope. */
export function normalizeWorkspaceRef(ref) {
  return String(ref ?? '').trim().replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
}

/** Human-visible masked preview; never the full value. */
export function maskValue(value) {
  const v = String(value ?? '')
  if (v.length <= 8) return '••••••'
  return `${v.slice(0, 2)}…${v.slice(-2)}`
}

function canonicalEntries(entries) {
  return [...entries].sort((a, b) => String(a.title).localeCompare(String(b.title)) || String(a.id).localeCompare(String(b.id)))
}

function nowIso() {
  return new Date().toISOString()
}

/** One loaded vault: decrypted entries plus the cached master key. */
export class Vault {
  constructor(path, masterKey, entries) {
    this.path = path
    this.masterKey = masterKey
    this.entries = entries
  }

  /** Open the vault file, creating an empty one (with a fresh DPAPI-wrapped key) when missing. */
  static async open(path = vaultPathFor()) {
    if (!existsSync(path)) {
      const masterKey = randomBytes(32)
      const wrappedKey = await dpapiWrap(masterKey)
      const vault = new Vault(path, masterKey, [])
      vault.persistEnvelope(wrappedKey)
      return vault
    }
    const envelope = JSON.parse(readFileSync(path, 'utf8'))
    if (envelope?.format !== AT_REST_FORMAT || envelope.version !== FORMAT_VERSION) {
      throw new Error(`${path} is not a dsh-secret-vault file`)
    }
    const masterKey = await dpapiUnwrap(String(envelope.wrappedKey), path)
    const { encKey, macKey } = subKeys(masterKey)
    const plaintext = decryptPayload(encKey, macKey, AT_REST_MAC_LABEL, {
      iv: Buffer.from(envelope.iv, 'base64'),
      ciphertext: Buffer.from(envelope.ciphertext, 'base64'),
      mac: Buffer.from(envelope.mac, 'base64'),
    })
    const entries = JSON.parse(plaintext)
    if (!Array.isArray(entries)) throw new Error(`${path} holds no entry list`)
    return new Vault(path, masterKey, entries)
  }

  persistEnvelope(wrappedKey) {
    const { encKey, macKey } = subKeys(this.masterKey)
    const { iv, ciphertext, mac } = encryptPayload(encKey, macKey, AT_REST_MAC_LABEL, JSON.stringify(canonicalEntries(this.entries)))
    const envelope = {
      format: AT_REST_FORMAT,
      version: FORMAT_VERSION,
      crypto: 'dpapi+aes256-cbc+hmac-sha256',
      wrappedKey,
      iv: iv.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      mac: mac.toString('base64'),
    }
    writeAtomic(this.path, `${JSON.stringify(envelope, null, 2)}\n`)
  }

  /** Re-encrypt and write the vault. */
  save() {
    // wrappedKey is stored on first creation; keep the file's existing value.
    const envelope = JSON.parse(readFileSync(this.path, 'utf8'))
    this.persistEnvelope(String(envelope.wrappedKey))
  }

  list() {
    return canonicalEntries(this.entries).map((entry) => ({ ...entry, value: undefined, preview: maskValue(entry.value) }))
  }

  get(id) {
    return this.entries.find((entry) => entry.id === id)
  }

  resolveValue(id) {
    const entry = this.get(id)
    if (entry === undefined) throw new Error(`unknown secret id: ${id}`)
    return { entry, value: entry.value }
  }

  /** First match by exact title (case-insensitive) — the helper's fallback when no id is known. */
  findByTitle(title) {
    const t = String(title ?? '').trim().toLowerCase()
    return this.entries.find((entry) => String(entry.title).trim().toLowerCase() === t)
  }

  upsert(input) {
    const title = String(input.title ?? '').trim()
    if (title === '') throw new Error('title must be a non-empty string')
    const scope = normalizeScope(input)
    const existing = input.id !== undefined ? this.get(input.id) : undefined
    if (input.id !== undefined && existing === undefined) throw new Error(`unknown secret id: ${input.id}`)
    const entry = {
      id: existing?.id ?? randomUUID(),
      title,
      group: String(input.group ?? '').trim(),
      username: String(input.username ?? ''),
      url: String(input.url ?? ''),
      notes: String(input.notes ?? ''),
      scope,
      // An omitted value keeps the stored one — metadata-only edits never wipe secrets.
      value: input.value !== undefined ? String(input.value) : (existing?.value ?? ''),
      createdAt: existing?.createdAt ?? nowIso(),
      updatedAt: nowIso(),
    }
    if (existing !== undefined) {
      Object.assign(existing, entry)
    } else {
      this.entries.push(entry)
    }
    this.save()
    return { ...entry, value: undefined, preview: maskValue(entry.value) }
  }

  remove(id) {
    const index = this.entries.findIndex((entry) => entry.id === id)
    if (index < 0) throw new Error(`unknown secret id: ${id}`)
    const [removed] = this.entries.splice(index, 1)
    this.save()
    return { ...removed, value: undefined }
  }

  /** Most-specific secret for a (sessionId, cwd) pair: session, then workspace, then global. */
  resolveChain({ sessionId, cwd } = {}) {
    const byTitle = new Map()
    const consider = (entry) => {
      const key = `${String(entry.title).trim().toLowerCase()}`
      if (!byTitle.has(key)) byTitle.set(key, entry)
    }
    if (sessionId !== undefined) {
      for (const entry of this.entries) if (entry.scope.level === 'session' && entry.scope.ref === sessionId) consider(entry)
    }
    if (cwd !== undefined) {
      const ref = normalizeWorkspaceRef(cwd)
      for (const entry of this.entries) if (entry.scope.level === 'workspace' && entry.scope.ref === ref) consider(entry)
    }
    for (const entry of this.entries) if (entry.scope.level === 'global') consider(entry)
    return [...byTitle.values()]
  }

  /** Build the portable passphrase-encrypted container. */
  exportTo(passphrase, { iterations = DEFAULT_KDF_ITERATIONS } = {}) {
    if (typeof passphrase !== 'string' || passphrase.length < 4) throw new Error('passphrase must be at least 4 characters')
    const salt = randomBytes(16)
    const dk = pbkdf2Sync(Buffer.from(passphrase, 'utf8'), salt, iterations, 64, 'sha256')
    const encKey = dk.subarray(0, 32)
    const macKey = dk.subarray(32, 64)
    const { iv, ciphertext, mac } = encryptPayload(encKey, macKey, EXPORT_MAC_LABEL, JSON.stringify(canonicalEntries(this.entries)))
    return {
      format: EXPORT_FORMAT,
      version: FORMAT_VERSION,
      exportedAt: nowIso(),
      count: this.entries.length,
      kdf: { algo: 'PBKDF2-HMAC-SHA256', iterations, salt: salt.toString('base64') },
      iv: iv.toString('base64'),
      ciphertext: ciphertext.toString('base64'),
      mac: mac.toString('base64'),
    }
  }

  /** Merge or replace entries from a container; returns applied counts. */
  importFrom(container, passphrase, policy = 'merge') {
    validateContainer(container)
    if (typeof passphrase !== 'string' || passphrase.length === 0) throw new Error('passphrase is required to decrypt the container')
    const { iterations, salt } = container.kdf
    const dk = pbkdf2Sync(Buffer.from(passphrase, 'utf8'), Buffer.from(salt, 'base64'), iterations, 64, 'sha256')
    const plaintext = decryptPayload(dk.subarray(0, 32), dk.subarray(32, 64), EXPORT_MAC_LABEL, {
      iv: Buffer.from(container.iv, 'base64'),
      ciphertext: Buffer.from(container.ciphertext, 'base64'),
      mac: Buffer.from(container.mac, 'base64'),
    })
    const incoming = JSON.parse(plaintext)
    if (!Array.isArray(incoming)) throw new Error('container holds no entry list')
    let added = 0
    let updated = 0
    let skipped = 0
    for (const raw of incoming) {
      const title = String(raw?.title ?? '').trim()
      if (title === '') { skipped++; continue }
      const scope = normalizeScope(raw)
      const twin = this.entries.find((entry) => String(entry.title).trim().toLowerCase() === title.toLowerCase()
        && entry.scope.level === scope.level && entry.scope.ref === scope.ref)
      if (twin === undefined) {
        this.entries.push({
          id: randomUUID(),
          title,
          group: String(raw.group ?? ''),
          username: String(raw.username ?? ''),
          url: String(raw.url ?? ''),
          notes: String(raw.notes ?? ''),
          scope,
          value: String(raw.value ?? ''),
          createdAt: String(raw.createdAt ?? nowIso()),
          updatedAt: nowIso(),
        })
        added++
      } else if (policy === 'replace' || (policy === 'merge' && String(raw.value ?? '') !== twin.value)) {
        twin.group = String(raw.group ?? twin.group)
        twin.username = String(raw.username ?? twin.username)
        twin.url = String(raw.url ?? twin.url)
        twin.notes = String(raw.notes ?? twin.notes)
        twin.scope = scope
        twin.value = String(raw.value ?? twin.value)
        twin.updatedAt = nowIso()
        updated++
      } else {
        skipped++
      }
    }
    if (added + updated > 0) this.save()
    return { total: incoming.length, added, updated, skipped }
  }
}

export function validateContainer(container) {
  const c = container
  if (typeof c !== 'object' || c === null) throw new Error('container must be a JSON object')
  if (c.format !== EXPORT_FORMAT || c.version !== FORMAT_VERSION) throw new Error('not a dsh-secret-vault export container')
  if (c.kdf?.algo !== 'PBKDF2-HMAC-SHA256' || !Number.isFinite(c.kdf?.iterations) || typeof c.kdf?.salt !== 'string') {
    throw new Error('container kdf block is malformed')
  }
  for (const field of ['iv', 'ciphertext', 'mac']) {
    if (typeof c[field] !== 'string') throw new Error(`container ${field} is missing`)
  }
}

function normalizeScope(input) {
  const level = input.scope?.level ?? input.scopeLevel ?? 'global'
  let ref = input.scope?.ref ?? input.scopeRef ?? ''
  if (level === 'global') return { level: 'global', ref: '' }
  if (level === 'workspace') return { level: 'workspace', ref: normalizeWorkspaceRef(ref) }
  if (level === 'session') return { level: 'session', ref: String(ref).trim() }
  throw new Error(`unknown scope level: ${level}`)
}

/** Write tmp + rename so a crash never truncates the vault. */
function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp-${randomUUID()}`
  try {
    writeFileSync(tmp, text, { mode: 0o600 })
    if (existsSync(path)) rmSync(path)
    renameSync(tmp, path)
  } catch (error) {
    try { rmSync(tmp) } catch { /* best effort */ }
    throw error
  }
}
