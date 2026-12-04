/**
 * Secret vault browser half: a Settings page that manages the vault — list,
 * add/edit, delete, copy, passphrase-encrypted export/import, and the Win+O
 * picker install — over the package-private `/api/secret-vault/*` routes.
 * All visible text comes from the Client locale service; styling uses only
 * `--dsw-alias-*` theme tokens.
 */
window.__ModuleLoader__.load({
  id: 'dsh-secret-vault',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'secretVault'
    const ROUTE = '/api/secret-vault/'

    const DICTS = {
      en: {
        sectionTitle: 'Secret vault',
        intro: 'Encrypted secrets at three granularities — global, per-workspace, per-Session. The desktop picker pastes them anywhere with a hotkey.',
        searchPlaceholder: 'Search title, group, user, notes…',
        add: 'Add secret',
        refresh: 'Refresh',
        empty: 'No secrets yet. Add one, or ask the agent to run the secret_vault tool.',
        noMatch: 'No secret matches this search.',
        global: 'global',
        workspace: 'workspace',
        session: 'session',
        copy: 'Copy',
        copyDone: 'Copied “{title}” to the clipboard',
        edit: 'Edit',
        delete: 'Delete',
        confirmDelete: 'Delete “{title}”? The value is removed from the vault.',
        confirmTitle: 'Delete secret',
        exportTitle: 'Export encrypted',
        exportIntro: 'Writes a passphrase-encrypted .svault file you can keep or move to another machine.',
        importTitle: 'Import encrypted',
        importIntro: 'Reads an .svault container exported by this plugin. Existing entries stay unless you choose to update them.',
        passphrase: 'Passphrase',
        passphraseConfirm: 'Repeat passphrase',
        chooseFile: 'Choose .svault file',
        policy: 'When a secret already exists',
        policyMerge: 'Update changed values (merge)',
        policySkip: 'Keep existing (skip)',
        policyReplace: 'Overwrite (replace)',
        exportDownload: 'Export and download',
        importRun: 'Import',
        importDone: 'Imported {total}: {added} added, {updated} updated, {skipped} skipped.',
        hotkeyTitle: 'Desktop picker',
        hotkeyIntro: 'Installs a small helper that opens a search window over any application, pastes the chosen secret, and clears the clipboard afterwards. It starts at login. The default hotkey is Win+O; when Windows already reserves it, the next free combination is chosen automatically.',
        hotkeyInstall: 'Install picker',
        hotkeyRemove: 'Remove picker',
        hotkeyStatus: 'Installed: {installed} · Autostart: {autostart} · Running: {running} · Hotkey: {hotkey}',
        hotkeyFallback: 'Windows reserves {requested} on this machine, so the picker uses {hotkey} instead (set "pickerHotkey" in the plugin config to choose another).',
        yes: 'yes',
        no: 'no',
        cancel: 'Cancel',
        save: 'Save',
        editTitle: 'Edit secret',
        addTitle: 'Add secret',
        fieldTitle: 'Title',
        fieldGroup: 'Group (optional)',
        fieldUsername: 'Username (optional)',
        fieldUrl: 'URL (optional)',
        fieldValue: 'Secret value',
        fieldNotes: 'Notes (optional)',
        fieldScope: 'Granularity',
        fieldScopeRef: 'Applies to (directory path or Session id)',
        errTitleRequired: 'Title is required.',
        errValueRequired: 'Secret value is required.',
        errScopeRefRequired: 'A directory path (or Session id) is required for this granularity.',
        errPassMin: 'The passphrase must be at least 4 characters.',
        errPassMismatch: 'The passphrases do not match.',
        errChooseFile: 'Choose an .svault file first.',
        showValue: 'Show value',
        hideValue: 'Hide value',
        updatingExisting: 'Editing an existing secret: leave the value empty to keep it.',
        vaultPathHint: 'Stored encrypted under the harness home; the agent tool and the desktop picker read the same vault.',
        busy: 'Working…',
      },
      zh: {
        sectionTitle: '密钥保险库',
        intro: '以三种粒度保存加密密钥：全局、工作区、会话。桌面选择器用一个快捷键在任意应用中直接粘贴。',
        searchPlaceholder: '搜索名称、分组、用户名、备注…',
        add: '新增密钥',
        refresh: '刷新',
        empty: '还没有保存任何密钥。新增一条，或让助手调用 secret_vault 工具。',
        noMatch: '没有匹配的密钥。',
        global: '全局',
        workspace: '工作区',
        session: '会话',
        copy: '复制',
        copyDone: '已复制“{title}”到剪贴板',
        edit: '编辑',
        delete: '删除',
        confirmDelete: '确定删除“{title}”？密钥值将从保险库中移除。',
        confirmTitle: '删除密钥',
        exportTitle: '加密导出',
        exportIntro: '生成带口令加密的 .svault 文件，可保存或迁移到其他设备。',
        importTitle: '加密导入',
        importIntro: '读取本插件导出的 .svault 容器。已有条目默认保留，除非你选择更新。',
        passphrase: '口令',
        passphraseConfirm: '重复口令',
        chooseFile: '选择 .svault 文件',
        policy: '遇到同名同粒度的已有条目时',
        policyMerge: '更新变化的值（合并）',
        policySkip: '保留现有（跳过）',
        policyReplace: '覆盖（替换）',
        exportDownload: '导出并下载',
        importRun: '导入',
        importDone: '已导入 {total}：新增 {added}，更新 {updated}，跳过 {skipped}。',
        hotkeyTitle: '桌面选择器',
        hotkeyIntro: '安装一个小型助手：在任何应用上方弹出搜索窗口，选中密钥后直接粘贴，并在稍后自动清空剪贴板。助手会随登录自启。默认快捷键为 Win+O；若 Windows 已占用该组合，会自动改用下一个可用的组合。',
        hotkeyInstall: '安装选择器',
        hotkeyRemove: '移除选择器',
        hotkeyStatus: '已安装：{installed} · 开机自启：{autostart} · 运行中：{running} · 快捷键：{hotkey}',
        hotkeyFallback: '本机 Windows 保留了 {requested}，选择器改用 {hotkey}（可在插件配置 pickerHotkey 中自定义）。',
        yes: '是',
        no: '否',
        cancel: '取消',
        save: '保存',
        editTitle: '编辑密钥',
        addTitle: '新增密钥',
        fieldTitle: '名称',
        fieldGroup: '分组（可选）',
        fieldUsername: '用户名（可选）',
        fieldUrl: '链接（可选）',
        fieldValue: '密钥值',
        fieldNotes: '备注（可选）',
        fieldScope: '粒度',
        fieldScopeRef: '适用范围（目录路径或会话 id）',
        errTitleRequired: '请填写名称。',
        errValueRequired: '请填写密钥值。',
        errScopeRefRequired: '该粒度需要填写目录路径（或会话 id）。',
        errPassMin: '口令至少需要 4 个字符。',
        errPassMismatch: '两次输入的口令不一致。',
        errChooseFile: '请先选择 .svault 文件。',
        showValue: '显示值',
        hideValue: '隐藏值',
        updatingExisting: '正在编辑已有密钥：留空密钥值表示保持不变。',
        vaultPathHint: '密钥加密保存在 Harness 主目录下；助手工具与桌面选择器读取同一保险库。',
        busy: '处理中…',
      },
    }

    async function api(op, body) {
      // The desktop page runs on a custom scheme whose handler does not
      // forward /api, so prefer the WebSocket channel on the stream base URL
      // (same credential jar as the Remote mux) and fall back to page fetch.
      let wsError = null
      if (typeof WebSocket === 'function') {
        try {
          return await wsApi(op, body)
        } catch (error) {
          wsError = error
          console.error('secret-vault: websocket channel failed, falling back to fetch:', error)
        }
      }
      try {
        return await httpApi(op, body)
      } catch (error) {
        if (wsError !== null) throw new Error(`WS: ${String(wsError.message ?? wsError)} | HTTP: ${String(error.message ?? error)}`)
        throw error
      }
    }

    let ws = null
    let wsNextId = 1
    const wsPending = new Map()

    function wsUrl() {
      const transport = typeof globalThis !== 'undefined' ? globalThis.__DSH_TRANSPORT__ : undefined
      const base = transport && typeof transport.streamBaseUrl === 'string' && transport.streamBaseUrl !== ''
        ? transport.streamBaseUrl
        : document.baseURI
      const url = new URL('api/secret-vault/ws', base)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      return url.href
    }

    function connectWs() {
      return new Promise((resolve, reject) => {
        const socket = new WebSocket(wsUrl())
        socket.onopen = () => resolve(socket)
        socket.onerror = () => reject(new Error('websocket connect failed'))
        socket.onmessage = (event) => {
          let message
          try { message = JSON.parse(event.data) } catch { return }
          const pending = wsPending.get(message.id)
          if (pending === undefined) return
          wsPending.delete(message.id)
          clearTimeout(pending.timer)
          if (message.ok) pending.resolve(message.result)
          else pending.reject(new Error(String(message.message ?? 'vault request failed')))
        }
        socket.onclose = () => {
          ws = null
          for (const pending of wsPending.values()) {
            clearTimeout(pending.timer)
            pending.reject(new Error('vault connection closed'))
          }
          wsPending.clear()
        }
      })
    }

    function wsApi(op, body) {
      const request = (socket) => new Promise((resolve, reject) => {
        const id = wsNextId++
        const timer = setTimeout(() => {
          wsPending.delete(id)
          reject(new Error(`vault request timed out over ${socket.url}`))
        }, 15000)
        wsPending.set(id, { resolve, reject, timer })
        socket.send(JSON.stringify({ id, op, body }))
      })
      const run = async () => {
        if (ws !== null && ws.readyState === 1) return await request(ws)
        const socket = await connectWs()
        ws = socket
        return await request(socket)
      }
      return run().catch((error) => {
        ws = null
        throw error
      })
    }

    async function httpApi(op, body) {
      let response
      try {
        response = await fetch(ROUTE + op, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body ?? {}),
        })
      } catch (error) {
        throw new Error(String(error && error.message ? error.message : error))
      }
      let json = null
      try { json = await response.json() } catch { /* non-JSON failure */ }
      if (!response.ok || !json || json.ok !== true) {
        // The final URL in the message pinpoints path-resolution problems.
        throw new Error(`HTTP ${response.status}${response.url ? ` (${response.url})` : ''}${json && json.message ? ` — ${json.message}` : ''}`)
      }
      return json
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', 'true')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.append(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        return ok
      }
    }

    function translate(t, key, vars) {
      let text = t(key)
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.split(`{${name}}`).join(String(value))
        }
      }
      return text
    }

    function scopeLabel(t, entry) {
      const level = t(entry.scope.level)
      return entry.scope.ref ? `${level} · ${entry.scope.ref}` : level
    }

    function formatDate(iso) {
      try {
        return new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
      } catch {
        return ''
      }
    }

    const CSS = `
.svault-page { max-width: 760px; color: var(--dsw-alias-label-primary); }
.svault-intro { margin: 4px 0 12px; font-size: 13px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }
.svault-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0 0 12px; }
.svault-search { flex: 1; min-width: 0; padding: 7px 12px; font-size: 13px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; color: var(--dsw-alias-label-primary); outline: none; }
.svault-search:focus { border-color: var(--dsw-alias-border-l2); }
.svault-btn { padding: 7px 12px; font-size: 13px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); cursor: pointer; white-space: nowrap; }
.svault-btn:hover { background: var(--dsw-alias-bg-overlay); }
.svault-btn.primary { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-bg-base); font-weight: 600; }
.svault-btn.danger { color: var(--dsw-alias-state-error-primary); }
.svault-btn:disabled { opacity: 0.55; cursor: default; }
.svault-list { display: flex; flex-direction: column; gap: 8px; }
.svault-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; }
.svault-main { min-width: 0; }
.svault-title { font-weight: 600; font-size: 14px; }
.svault-sub { font-size: 12px; color: var(--dsw-alias-label-secondary); margin-top: 2px; }
.svault-badge { flex-shrink: 0; font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); white-space: nowrap; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
.svault-actions { margin-left: auto; display: flex; gap: 6px; flex-shrink: 0; }
.svault-iconbtn { padding: 5px 9px; font-size: 12px; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); cursor: pointer; }
.svault-iconbtn:hover { background: var(--dsw-alias-bg-overlay); }
.svault-empty { padding: 28px 16px; text-align: center; font-size: 13px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); border: 1px dashed var(--dsw-alias-border-l1); border-radius: 10px; }
.svault-notice { padding: 8px 12px; border-radius: 8px; font-size: 13px; margin: 0 0 10px; }
.svault-notice.ok { color: var(--dsw-alias-state-success-primary); background: var(--dsw-alias-bg-layer-2); }
.svault-notice.error { color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-2); }
.svault-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 12px 14px; margin-top: 16px; }
.svault-card h3 { margin: 0 0 6px; font-size: 14px; }
.svault-card p { margin: 0 0 10px; font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }
.svault-card .svault-toolbar { margin-bottom: 0; }
.svault-overlay { position: fixed; inset: 0; background: var(--dsw-alias-bg-overlay); display: flex; align-items: center; justify-content: center; z-index: 1000; }
.svault-modal { width: 460px; max-width: 92vw; max-height: 86vh; overflow: auto; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 16px; }
.svault-modal h3 { margin: 0 0 4px; font-size: 15px; }
.svault-modal p.hint { margin: 0 0 12px; font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }
.svault-field { display: flex; flex-direction: column; gap: 4px; margin: 0 0 10px; }
.svault-field label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.svault-input, .svault-select, .svault-textarea { width: 100%; box-sizing: border-box; padding: 7px 10px; font-size: 13px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; color: var(--dsw-alias-label-primary); outline: none; font-family: inherit; }
.svault-input:focus, .svault-select:focus, .svault-textarea:focus { border-color: var(--dsw-alias-border-l2); }
.svault-textarea { resize: vertical; min-height: 52px; }
.svault-value-wrap { position: relative; }
.svault-value-wrap .svault-input { padding-right: 64px; }
.svault-value-wrap .svault-iconbtn { position: absolute; right: 5px; top: 50%; transform: translateY(-50%); }
.svault-modal-foot { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.svault-radios { display: flex; flex-direction: column; gap: 6px; font-size: 13px; margin-bottom: 10px; }
.svault-radios label { display: flex; gap: 6px; align-items: center; }
.svault-hint { margin-top: 10px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
`

    let fieldIdCounter = 0

    /** Label + control pair sharing one generated id (accessible name without extra props). */
    function Field(props) {
      const { label, children } = props
      const id = React.useMemo(() => { fieldIdCounter += 1; return `svault-field-${fieldIdCounter}` }, [])
      return h('div', { className: 'svault-field' },
        h('label', { htmlFor: id }, label),
        React.cloneElement(React.Children.only(children), { id }))
    }

    /** Escape-to-close + overlay-click-to-close shared by every modal. */
    function useModalDismiss(onClose) {
      React.useEffect(() => {
        function onKey(e) { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
    }

    function Modal(props) {
      const { title, onClose, children } = props
      const id = React.useMemo(() => { fieldIdCounter += 1; return `svault-modal-${fieldIdCounter}` }, [])
      useModalDismiss(onClose)
      return h('div', {
        className: 'svault-overlay',
        onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() },
      }, h('div', { className: 'svault-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id }, title, children))
    }

    function EditorModal(props) {
      const { t, initial, onClose, onSaved } = props
      const editing = Boolean(initial && initial.id)
      const [title, setTitle] = React.useState(initial?.title ?? '')
      const [value, setValue] = React.useState('')
      const [showValue, setShowValue] = React.useState(!editing)
      const [group, setGroup] = React.useState(initial?.group ?? '')
      const [username, setUsername] = React.useState(initial?.username ?? '')
      const [url, setUrl] = React.useState(initial?.url ?? '')
      const [notes, setNotes] = React.useState(initial?.notes ?? '')
      const [scopeLevel, setScopeLevel] = React.useState(initial?.scope?.level ?? 'global')
      const [scopeRef, setScopeRef] = React.useState(initial?.scope?.ref ?? '')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')

      function submit() {
        if (!title.trim()) { setError(t('errTitleRequired')); return }
        if (!editing && value === '') { setError(t('errValueRequired')); return }
        if (scopeLevel !== 'global' && !scopeRef.trim()) { setError(t('errScopeRefRequired')); return }
        setBusy(true)
        api('set', {
          id: editing ? initial.id : undefined,
          title: title.trim(),
          value: value === '' ? undefined : value,
          group, username, url, notes,
          scopeLevel,
          scopeRef: scopeLevel === 'global' ? '' : scopeRef,
        })
          .then(() => { onSaved() })
          .catch((e) => { setError(String(e.message ?? e)); setBusy(false) })
      }

      return h(Modal, { title: h('h3', null, editing ? t('editTitle') : t('addTitle')), onClose },
        editing ? h('p', { className: 'hint' }, t('updatingExisting')) : null,
        error ? h('div', { className: 'svault-notice error' }, error) : null,
        h(Field, { label: t('fieldTitle') },
          h('input', { className: 'svault-input', value: title, autoFocus: true, onChange: (e) => setTitle(e.target.value) })),
        h(Field, { label: t('fieldValue') },
          h('div', { className: 'svault-value-wrap' },
            h('input', {
              className: 'svault-input', type: showValue ? 'text' : 'password', value,
              placeholder: editing ? '••••••' : '',
              onChange: (e) => setValue(e.target.value),
            }),
            h('button', { className: 'svault-iconbtn', type: 'button', onClick: () => setShowValue(!showValue) }, showValue ? t('hideValue') : t('showValue')))),
        h(Field, { label: t('fieldGroup') },
          h('input', { className: 'svault-input', value: group, onChange: (e) => setGroup(e.target.value) })),
        h(Field, { label: t('fieldUsername') },
          h('input', { className: 'svault-input', value: username, onChange: (e) => setUsername(e.target.value) })),
        h(Field, { label: t('fieldUrl') },
          h('input', { className: 'svault-input', value: url, onChange: (e) => setUrl(e.target.value) })),
        h(Field, { label: t('fieldScope') },
          h('select', { className: 'svault-select', value: scopeLevel, onChange: (e) => setScopeLevel(e.target.value) },
            h('option', { value: 'global' }, t('global')),
            h('option', { value: 'workspace' }, t('workspace')),
            h('option', { value: 'session' }, t('session')))),
        scopeLevel !== 'global'
          ? h(Field, { label: t('fieldScopeRef') },
            h('input', { className: 'svault-input', value: scopeRef, onChange: (e) => setScopeRef(e.target.value) }))
          : null,
        h(Field, { label: t('fieldNotes') },
          h('textarea', { className: 'svault-textarea', value: notes, onChange: (e) => setNotes(e.target.value) })),
        h('div', { className: 'svault-modal-foot' },
          h('button', { className: 'svault-btn', type: 'button', onClick: onClose, disabled: busy }, t('cancel')),
          h('button', { className: 'svault-btn primary', type: 'button', onClick: submit, disabled: busy }, busy ? t('busy') : t('save'))),
      )
    }

    function ExportModal(props) {
      const { t, onClose, notify } = props
      const [pass1, setPass1] = React.useState('')
      const [pass2, setPass2] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')

      function submit() {
        if (pass1.length < 4) { setError(t('errPassMin')); return }
        if (pass1 !== pass2) { setError(t('errPassMismatch')); return }
        setBusy(true)
        api('export', { passphrase: pass1 })
          .then((result) => {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
            const blob = new Blob([JSON.stringify(result.container, null, 2)], { type: 'application/json' })
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a')
            a.href = url
            a.download = `secret-vault-export-${stamp}.svault`
            document.body.append(a)
            a.click()
            a.remove()
            URL.revokeObjectURL(url)
            notify(`${t('exportTitle')} ✓ (${result.report.count})`)
            onClose()
          })
          .catch((e) => { setError(String(e.message ?? e)); setBusy(false) })
      }

      return h(Modal, { title: h('h3', null, t('exportTitle')), onClose },
        h('p', { className: 'hint' }, t('exportIntro')),
        error ? h('div', { className: 'svault-notice error' }, error) : null,
        h(Field, { label: t('passphrase') },
          h('input', { className: 'svault-input', type: 'password', value: pass1, autoFocus: true, onChange: (e) => setPass1(e.target.value) })),
        h(Field, { label: t('passphraseConfirm') },
          h('input', { className: 'svault-input', type: 'password', value: pass2, onChange: (e) => setPass2(e.target.value) })),
        h('div', { className: 'svault-modal-foot' },
          h('button', { className: 'svault-btn', type: 'button', onClick: onClose, disabled: busy }, t('cancel')),
          h('button', { className: 'svault-btn primary', type: 'button', onClick: submit, disabled: busy }, busy ? t('busy') : t('exportDownload'))),
      )
    }

    function ImportModal(props) {
      const { t, onClose, onDone } = props
      const [fileText, setFileText] = React.useState('')
      const [fileName, setFileName] = React.useState('')
      const [passphrase, setPassphrase] = React.useState('')
      const [policy, setPolicy] = React.useState('merge')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState('')

      function onFile(e) {
        const file = e.target.files && e.target.files[0]
        if (!file) return
        setFileName(file.name)
        const reader = new FileReader()
        reader.onload = () => setFileText(String(reader.result ?? ''))
        reader.onerror = () => setError(String(reader.error?.message ?? 'read failed'))
        reader.readAsText(file)
      }

      function submit() {
        if (!fileText) { setError(t('errChooseFile')); return }
        if (!passphrase) { setError(t('errPassMin')); return }
        setBusy(true)
        api('import', { container: fileText, passphrase, policy })
          .then((result) => { onDone(result.report) })
          .catch((e) => { setError(String(e.message ?? e)); setBusy(false) })
      }

      return h(Modal, { title: h('h3', null, t('importTitle')), onClose },
        h('p', { className: 'hint' }, t('importIntro')),
        error ? h('div', { className: 'svault-notice error' }, error) : null,
        h(Field, { label: t('chooseFile') },
          h('input', { className: 'svault-input', type: 'file', accept: '.svault,.json,application/json', onChange: onFile })),
        fileName ? h('div', { className: 'svault-sub', style: { margin: '-6px 0 10px' } }, fileName) : null,
        h(Field, { label: t('passphrase') },
          h('input', { className: 'svault-input', type: 'password', value: passphrase, onChange: (e) => setPassphrase(e.target.value) })),
        h('div', { className: 'svault-field' },
          h('label', null, t('policy')),
          h('div', { className: 'svault-radios' },
            h('label', null, h('input', { type: 'radio', name: 'svault-policy', checked: policy === 'merge', onChange: () => setPolicy('merge') }), t('policyMerge')),
            h('label', null, h('input', { type: 'radio', name: 'svault-policy', checked: policy === 'skip', onChange: () => setPolicy('skip') }), t('policySkip')),
            h('label', null, h('input', { type: 'radio', name: 'svault-policy', checked: policy === 'replace', onChange: () => setPolicy('replace') }), t('policyReplace')))),
        h('div', { className: 'svault-modal-foot' },
          h('button', { className: 'svault-btn', type: 'button', onClick: onClose, disabled: busy }, t('cancel')),
          h('button', { className: 'svault-btn primary', type: 'button', onClick: submit, disabled: busy }, busy ? t('busy') : t('importRun'))),
      )
    }

    function ConfirmDeleteModal(props) {
      const { t, entry, onClose, onConfirm } = props
      const [busy, setBusy] = React.useState(false)
      return h(Modal, { title: h('h3', null, t('confirmTitle')), onClose },
        h('p', { className: 'hint' }, translate(t, 'confirmDelete', { title: entry.title })),
        h('div', { className: 'svault-modal-foot' },
          h('button', { className: 'svault-btn', type: 'button', onClick: onClose, disabled: busy }, t('cancel')),
          h('button', {
            className: 'svault-btn primary', type: 'button', disabled: busy,
            style: { background: 'var(--dsw-alias-state-error-primary)' },
            onClick: () => { setBusy(true); onConfirm() },
          }, busy ? t('busy') : t('delete'))),
      )
    }

    function VaultPage(props) {
      const { t } = props
      const [entries, setEntries] = React.useState(null)
      const [query, setQuery] = React.useState('')
      const [notice, setNotice] = React.useState(null)
      const [error, setError] = React.useState('')
      const [editorFor, setEditorFor] = React.useState(undefined) // undefined closed, null new, entry edit
      const [showExport, setShowExport] = React.useState(false)
      const [showImport, setShowImport] = React.useState(false)
      const [deleteFor, setDeleteFor] = React.useState(undefined)
      const [hotkey, setHotkey] = React.useState(null)
      const [hotkeyBusy, setHotkeyBusy] = React.useState(false)

      const refresh = React.useCallback(() => {
        api('list', {})
          .then((result) => { setEntries(result.entries ?? []); setError('') })
          .catch((e) => setError(String(e.message ?? e)))
      }, [])

      const refreshHotkey = React.useCallback(() => {
        api('hotkey', { operation: 'status' })
          .then((result) => setHotkey(result.status ?? null))
          .catch(() => setHotkey(null))
      }, [])

      React.useEffect(() => { refresh(); refreshHotkey() }, [refresh, refreshHotkey])

      function notify(text) {
        setNotice(text)
        window.setTimeout(() => {
          setNotice((current) => (current === text ? null : current))
        }, 3500)
      }

      async function copyEntry(entry) {
        try {
          const result = await api('get', { id: entry.id, reveal: true })
          const ok = await copyText(result.value)
          if (ok) notify(translate(t, 'copyDone', { title: entry.title }))
          else setError(`${t('copy')} ✗`)
        } catch (e) {
          setError(String(e.message ?? e))
        }
      }

      function removeEntry(entry) {
        api('delete', { id: entry.id })
          .then(() => { setDeleteFor(undefined); refresh(); notify(`${t('delete')} ✓`) })
          .catch((e) => setError(String(e.message ?? e)))
      }

      function hotkeyOperation(operation) {
        setHotkeyBusy(true)
        api('hotkey', { operation })
          .then((result) => {
            setHotkey(result.status ?? null)
            if (result.message) notify(result.message)
            const status = result.status ?? {}
            if (status.requestedHotkey && status.hotkey && status.requestedHotkey !== status.hotkey) {
              notify(translate(t, 'hotkeyFallback', { requested: status.requestedHotkey, hotkey: status.hotkey }))
            }
          })
          .catch((e) => setError(String(e.message ?? e)))
          .finally(() => setHotkeyBusy(false))
      }

      const q = query.trim().toLowerCase()
      const filtered = (entries ?? []).filter((entry) => q === '' || [entry.title, entry.group, entry.username, entry.notes, entry.scope.ref]
        .some((field) => String(field ?? '').toLowerCase().includes(q)))

      return h('div', { className: 'svault-page' },
        h('p', { className: 'svault-intro' }, t('intro')),
        notice ? h('div', { className: 'svault-notice ok', role: 'status', 'aria-live': 'polite' }, notice) : null,
        error ? h('div', { className: 'svault-notice error', role: 'status', 'aria-live': 'polite' }, error) : null,
        h('div', { className: 'svault-toolbar' },
          h('input', {
            className: 'svault-search', value: query, placeholder: t('searchPlaceholder'),
            onChange: (e) => setQuery(e.target.value),
          }),
          h('button', { className: 'svault-btn', type: 'button', onClick: () => { refresh(); refreshHotkey() } }, t('refresh')),
          h('button', { className: 'svault-btn', type: 'button', onClick: () => setShowExport(true) }, t('exportTitle')),
          h('button', { className: 'svault-btn', type: 'button', onClick: () => setShowImport(true) }, t('importTitle')),
          h('button', { className: 'svault-btn primary', type: 'button', onClick: () => setEditorFor(null) }, t('add'))),
        entries === null
          ? h('div', { className: 'svault-empty' }, t('busy'))
          : filtered.length === 0
            ? h('div', { className: 'svault-empty' }, (entries ?? []).length === 0 ? t('empty') : t('noMatch'))
            : h('div', { className: 'svault-list' }, filtered.map((entry) =>
              h('div', { className: 'svault-row', key: entry.id },
                h('div', { className: 'svault-main' },
                  h('div', { className: 'svault-title' }, entry.title),
                  h('div', { className: 'svault-sub' },
                    [entry.username, entry.preview, formatDate(entry.updatedAt)].filter(Boolean).join(' · '))),
                h('span', { className: 'svault-badge', title: scopeLabel(t, entry) }, scopeLabel(t, entry)),
                h('div', { className: 'svault-actions' },
                  h('button', { className: 'svault-iconbtn', type: 'button', onClick: () => copyEntry(entry) }, t('copy')),
                  h('button', { className: 'svault-iconbtn', type: 'button', onClick: () => setEditorFor(entry) }, t('edit')),
                  h('button', { className: 'svault-iconbtn danger', type: 'button', onClick: () => setDeleteFor(entry) }, t('delete')))))),
        h('div', { className: 'svault-card' },
          h('h3', null, t('hotkeyTitle')),
          h('p', null, t('hotkeyIntro')),
          hotkey
            ? h('p', null, translate(t, 'hotkeyStatus', {
              installed: hotkey.installed ? t('yes') : t('no'),
              autostart: hotkey.autostart ? t('yes') : t('no'),
              running: hotkey.running ? t('yes') : t('no'),
              hotkey: hotkey.hotkey ?? 'win+o',
            }))
            : null,
          h('div', { className: 'svault-toolbar' },
            h('button', {
              className: 'svault-btn primary', type: 'button', disabled: hotkeyBusy,
              onClick: () => hotkeyOperation('install'),
            }, hotkeyBusy ? t('busy') : t('hotkeyInstall')),
            h('button', {
              className: 'svault-btn', type: 'button', disabled: hotkeyBusy,
              onClick: () => hotkeyOperation('uninstall'),
            }, t('hotkeyRemove')))),
        h('p', { className: 'svault-hint' }, t('vaultPathHint')),
        editorFor !== undefined
          ? h(EditorModal, { t, initial: editorFor, onClose: () => setEditorFor(undefined), onSaved: () => { setEditorFor(undefined); refresh(); notify(`${t('save')} ✓`) } })
          : null,
        showExport ? h(ExportModal, { t, onClose: () => setShowExport(false), notify }) : null,
        showImport
          ? h(ImportModal, {
            t,
            onClose: () => setShowImport(false),
            onDone: (report) => {
              setShowImport(false)
              refresh()
              notify(translate(t, 'importDone', {
                total: report?.total ?? 0,
                added: report?.added ?? 0,
                updated: report?.updated ?? 0,
                skipped: report?.skipped ?? 0,
              }))
            },
          })
          : null,
        deleteFor !== undefined
          ? h(ConfirmDeleteModal, { t, entry: deleteFor, onClose: () => setDeleteFor(undefined), onConfirm: () => removeEntry(deleteFor) })
          : null,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        // Lifecycle-owned registration: the dictionary is withdrawn with this
        // activation, so a later re-activation cannot hit "already has locale".
        for (const [locale, dict] of Object.entries(DICTS)) {
          ctx.effect(() => ctx.locale.register(NS, locale, dict), `secret-vault: locale ${locale}`)
        }
        const t = ctx.locale.bind(NS)

        const style = document.createElement('style')
        style.textContent = CSS
        style.setAttribute('data-plugin', 'dsh-secret-vault')
        document.head.append(style)
        ctx.effect(() => () => style.remove(), 'secret-vault: styles')

        return ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'secret-vault',
          order: 64,
          label: () => t('sectionTitle'),
        }, function SecretVaultSection(slotProps) {
          void slotProps
          return h(VaultPage, { t })
        }))
      },
    }
  },
})
