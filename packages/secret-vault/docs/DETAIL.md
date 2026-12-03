# Secret vault

Encrypted secret storage for DeepSeek Harness with three granularities, secure
export and import, one-click copy, and an optional Win+O desktop picker that
pastes a chosen secret into any application.

## What it provides

- **Settings page** — Settings, "Secret vault" section: search, add, edit,
  delete, copy to clipboard, encrypted export and import, and the picker
  installer.
- **Agent tool `secret_vault`** — the agent can list, save, delete, copy, and
  export/import secrets when you ask it in a session.
- **Desktop picker (Win+O)** — a small helper that opens a search window over
  the current application, pastes the selected secret, and clears the
  clipboard afterwards. Windows only.

## Storage granularities

Each secret carries one scope:

- `global` — available everywhere.
- `workspace` — bound to one directory tree; the agent resolves it from the
  session's working directory.
- `session` — visible in one Session only.

Lookups prefer the most specific scope: session, then workspace, then global.

## Security model

- At rest, the vault file under the harness home (`~/.dsh/secret-vault/` by
  default) holds AES-256-CBC ciphertext with an HMAC-SHA256 integrity tag. The
  random master key is wrapped with Windows DPAPI for the current user, so the
  file is unreadable for other OS users and useless on another machine.
- Export and import use a passphrase-protected container (PBKDF2-HMAC-SHA256,
  600 000 iterations, AES-256-CBC + HMAC-SHA256). The passphrase never leaves
  your machine and is never stored.
- The agent tool shows masked previews by default; `copy` places a value on
  the clipboard without printing it. Only an explicit "reveal" request writes
  a plaintext value into the session log — avoid it when you can.
- What this cannot do: any process running as your Windows user (including
  agent tool subprocesses) can read the vault while the OS session is logged
  in, exactly like Windows Credential Manager vaults. Treat the agent's
  ability to read secrets with the same care as shell access to your machine.

## Using the desktop picker

Install it from the Secret vault settings page or by asking the agent to run
`secret_vault` with `action: hotkey, operation: install`. It copies the helper
script into `~/.dsh/secret-vault/`, registers a per-user autostart entry, and
starts immediately. The default hotkey is Win+O; when Windows or another
application already registered it, the picker falls back through
Win+Shift+O → Win+Alt+O → Ctrl+Alt+O → Ctrl+Shift+O and reports the combination
it actually uses. Pressing the hotkey opens a search box; Enter (or a
double-click) pastes the selected secret into the previously focused
application and schedules a clipboard clear after 30 seconds. Escape hides the
window. Remove the helper from the same settings page.

## Limitations

- Windows desktop only: DPAPI, the clipboard helper, and the picker are
  Windows features. The settings page and agent tool work wherever Node's
  `crypto` module runs, but DPAPI wrapping requires Windows.
- The picker claims its hotkey while it runs; if every candidate combination
  is already taken, installation reports the conflict.
- The vault file location follows `$DSH_HOME` when set, otherwise `~/.dsh`.
