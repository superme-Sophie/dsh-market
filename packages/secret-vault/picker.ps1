<#
.SYNOPSIS
Dsh Secret Vault picker: a global Win+O launcher that pastes a stored secret.

.DESCRIPTION
Runs hidden from login (installed by the Secret vault plugin). Pressing Win+O
opens a small search window over the current application; choosing an entry
copies its decrypted value to the clipboard and pastes it into the previously
focused window. The clipboard is cleared again after a configured delay.

Decrypts the vault file directly (DPAPI unwrap + AES-256-CBC + HMAC-SHA256),
so the picker works without DeepSeek Harness running. Windows only.

.NOTES
Config:  <dshHome>\secret-vault\picker.config.json  { vaultPath, clearClipboardSeconds }
Log:     <dshHome>\secret-vault\picker.log
Exit:    Task Manager, or the "Remove Win+O picker" action in the plugin.
#>

param([string]$Mode)

$ErrorActionPreference = 'Stop'

# --- Resolve paths -----------------------------------------------------------
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$configPath = Join-Path $scriptDir 'picker.config.json'
$logPath = Join-Path $scriptDir 'picker.log'
$dshHome = if ($env:DSH_HOME -and $env:DSH_HOME.Trim() -ne '') { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
if (-not (Test-Path -LiteralPath $configPath)) {
  # Installer always writes the config; fall back to defaults if it vanished.
  $configPath = Join-Path $dshHome 'secret-vault\picker.config.json'
  $logPath = Join-Path $dshHome 'secret-vault\picker.log'
}

function Write-PickerLog([string]$message) {
  try { Add-Content -LiteralPath $logPath -Value ("{0:u} {1}" -f (Get-Date), $message) -ErrorAction SilentlyContinue } catch { }
}


function New-SolidBrush([int]$rgb) {
  [Windows.Media.SolidColorBrush]::new([Windows.Media.Color]::FromRgb(
    [byte](($rgb -shr 16) -band 0xFF), [byte](($rgb -shr 8) -band 0xFF), [byte]($rgb -band 0xFF)))
}
function Stop-PickerFatal([string]$message) {
  Write-PickerLog "FATAL: $message"
  exit 1
}

# --- Single instance ---------------------------------------------------------
$mutex = New-Object System.Threading.Mutex($false, 'Local\DshSecretVaultPicker')
if (-not $mutex.WaitOne(0, $false)) { exit 0 }

# --- Config ------------------------------------------------------------------
$vaultPath = Join-Path $dshHome 'secret-vault\vault.json'
$clearSeconds = 30
$hotkeyModifiers = [uint32]8
$hotkeyVk = [uint32]0x4F
$hotkeyLabel = 'win+o'
try {
  if (Test-Path -LiteralPath $configPath) {
    $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
    if ($config.vaultPath) { $vaultPath = [string]$config.vaultPath }
    if ($config.clearClipboardSeconds) { $clearSeconds = [int]$config.clearClipboardSeconds }
    if ($config.hotkey -and $config.hotkey.modifiers -ne $null -and $config.hotkey.vk -ne $null) {
      $hotkeyModifiers = [uint32]$config.hotkey.modifiers
      $hotkeyVk = [uint32]$config.hotkey.vk
      $hotkeyLabel = [string]$config.hotkey.label
    }
  }
} catch {
  Stop-PickerFatal "config unreadable: $($_.Exception.Message)"
}
if (-not (Test-Path -LiteralPath $vaultPath)) {
  Stop-PickerFatal "vault file not found: $vaultPath"
}

# --- Assemblies and Win32 ----------------------------------------------------
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms | Out-Null
Add-Type -AssemblyName System.Security | Out-Null
if ($null -eq ('DshVault.Native' -as [type])) {
  Add-Type -Namespace DshVault -Name Native -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint modifiers, uint vk);
[DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
'@
}

# --- Vault decryption (mirror of vault-core.js) ------------------------------
function Get-VaultEntries {
  $envelope = Get-Content -LiteralPath $vaultPath -Raw | ConvertFrom-Json
  if ($envelope.format -ne 'dsh-secret-vault') { throw "unexpected vault format: $($envelope.format)" }
  $entropy = [Text.Encoding]::UTF8.GetBytes('dsh-secret-vault/dpapi/v1')
  $master = [Security.Cryptography.ProtectedData]::Unprotect(
    [Convert]::FromBase64String([string]$envelope.wrappedKey),
    $entropy,
    [Security.Cryptography.DataProtectionScope]::CurrentUser)
  $sha = [Security.Cryptography.SHA256]::Create()
  $encKey = $sha.ComputeHash([byte[]]($master + [Text.Encoding]::UTF8.GetBytes('enc')))
  $macKey = $sha.ComputeHash([byte[]]($master + [Text.Encoding]::UTF8.GetBytes('mac')))
  $iv = [Convert]::FromBase64String([string]$envelope.iv)
  $ct = [Convert]::FromBase64String([string]$envelope.ciphertext)
  $mac = [Convert]::FromBase64String([string]$envelope.mac)
  $hmac = New-Object Security.Cryptography.HMACSHA256 (,$macKey)
  $expected = $hmac.ComputeHash([byte[]]([Text.Encoding]::UTF8.GetBytes('v1') + $iv + $ct))
  if ($expected.Length -ne $mac.Length) { throw 'vault integrity check failed' }
  for ($i = 0; $i -lt $expected.Length; $i++) {
    if ($expected[$i] -ne $mac[$i]) { throw 'vault integrity check failed' }
  }
  $aes = New-Object Security.Cryptography.AesManaged
  $aes.KeySize = 256
  $aes.Mode = [Security.Cryptography.CipherMode]::CBC
  $aes.Padding = [Security.Cryptography.PaddingMode]::PKCS7
  $aes.Key = $encKey
  $aes.IV = $iv
  $ms = New-Object IO.MemoryStream (,$ct)
  $cs = New-Object Security.Cryptography.CryptoStream ($ms, $aes.CreateDecryptor(), [Security.Cryptography.CryptoStreamMode]::Read)
  $sr = New-Object IO.StreamReader ($cs, [Text.Encoding]::UTF8)
  $json = $sr.ReadToEnd()
  $sr.Close(); $aes.Dispose(); $sha.Dispose(); $hmac.Dispose()
  return @($json | ConvertFrom-Json)
}

try {
  $script:entries = Get-VaultEntries
} catch {
  Stop-PickerFatal "vault decrypt failed: $($_.Exception.Message)"
}
Write-PickerLog "loaded $($script:entries.Count) entries from $vaultPath"

# Headless self-test mode used by the plugin installer and for diagnostics.
if ($Mode -eq 'DecryptTest') {
  $output = @{
    vaultPath = $vaultPath
    count     = @($script:entries).Count
    titles    = @(@($script:entries) | ForEach-Object { [string]$_.title })
  }
  $output | ConvertTo-Json -Compress -Depth 3 | Write-Output
  exit 0
}

# --- WPF window --------------------------------------------------------------
$window = New-Object Windows.Window
$window.Title = 'Secret vault'
$window.Width = 560
$window.MinHeight = 96
$window.WindowStyle = 'None'
$window.ShowInTaskbar = $false
$window.ShowActivated = $false
$window.ResizeMode = 'NoResize'
$window.AllowsTransparency = $true
$window.Background = [Windows.Media.Brushes]::Transparent
$window.SizeToContent = 'Height'
$window.AllowDrop = $false
$window.Topmost = $true

$border = New-Object Windows.Controls.Border
$border.Background = New-SolidBrush 2105636
$border.BorderBrush = New-SolidBrush 4869458
$border.BorderThickness = [Windows.Thickness]::new(1)
$border.CornerRadius = [Windows.CornerRadius]::new(10)
$border.Padding = [Windows.Thickness]::new(10)
$border.Effect = $null

$panel = New-Object Windows.Controls.StackPanel

$search = New-Object Windows.Controls.TextBox
$search.FontSize = 15
$search.Padding = [Windows.Thickness]::new(8, 6, 8, 6)
$search.Background = New-SolidBrush 2829617
$search.Foreground = [Windows.Media.Brushes]::White
$search.BorderBrush = New-SolidBrush 4869458
$search.BorderThickness = [Windows.Thickness]::new(1)
$search.CaretBrush = [Windows.Media.Brushes]::White
$search.VerticalContentAlignment = [Windows.VerticalAlignment]::Center
$search.ToolTip = "Type to filter; Enter pastes the selected secret; Esc hides. $hotkeyLabel shows it again."

$list = New-Object Windows.Controls.ListBox
$list.MaxHeight = 260
$list.Background = [Windows.Media.Brushes]::Transparent
$list.BorderThickness = [Windows.Thickness]::new(0)
$list.Foreground = [Windows.Media.Brushes]::White
$list.Visibility = [Windows.Visibility]::Collapsed
$list.FontSize = 13

$hint = New-Object Windows.Controls.TextBlock
$hint.Text = "Enter or double-click to paste | Up/Down to choose | Esc to hide | $hotkeyLabel to reopen"
$hint.Foreground = New-SolidBrush 10132899
$hint.FontSize = 11
$hint.Margin = [Windows.Thickness]::new(4, 8, 0, 0)

[void]$panel.Children.Add($search)
[void]$panel.Children.Add($list)
[void]$panel.Children.Add($hint)
$border.Child = $panel
$window.Content = $border

$script:sourceEntries = @()
$script:prevWindow = [IntPtr]::Zero

function Format-Scope([object]$scope) {
  if ($null -eq $scope) { return 'global' }
  if ($scope.level -eq 'global') { return 'global' }
  if ($scope.level -eq 'workspace') { return 'workspace' }
  return 'session'
}

function Update-ResultList {
  param([string]$query)
  $q = ''
  if ($query) { $q = $query.Trim().ToLowerInvariant() }
  $filtered = @($script:entries)
  if ($q -ne '') {
    $filtered = @($script:entries | Where-Object {
      ($_.title -and $_.title.ToLowerInvariant().Contains($q)) -or
      ($_.group -and $_.group.ToLowerInvariant().Contains($q)) -or
      ($_.username -and $_.username.ToLowerInvariant().Contains($q)) -or
      ($_.notes -and $_.notes.ToLowerInvariant().Contains($q))
    })
  }
  $list.Items.Clear()
  $list.Visibility = [Windows.Visibility]::Collapsed
  foreach ($entry in $filtered) {
    $row = New-Object Windows.Controls.Grid
    $col1 = New-Object Windows.Controls.ColumnDefinition
    $col1.Width = [Windows.GridLength]::new(1, [Windows.GridUnitType]::Star)
    $col2 = New-Object Windows.Controls.ColumnDefinition
    $col2.Width = [Windows.GridLength]::Auto
    [void]$row.ColumnDefinitions.Add($col1)
    [void]$row.ColumnDefinitions.Add($col2)

    $titleBlock = New-Object Windows.Controls.TextBlock
    $titleBlock.Text = [string]$entry.title
    $titleBlock.FontWeight = [Windows.FontWeights]::SemiBold
    $titleBlock.Foreground = [Windows.Media.Brushes]::White
    [Windows.Controls.Grid]::SetColumn($titleBlock, 0)
    [void]$row.Children.Add($titleBlock)

    $metaParts = @()
    if ($entry.username) { $metaParts += [string]$entry.username }
    $metaParts += Format-Scope $entry.scope
    if ($entry.group) { $metaParts += [string]$entry.group }
    $metaBlock = New-Object Windows.Controls.TextBlock
    $metaBlock.Text = [string]::Join(' | ', $metaParts)
    $metaBlock.Foreground = New-SolidBrush 10132899
    $metaBlock.Margin = [Windows.Thickness]::new(12, 0, 0, 0)
    [Windows.Controls.Grid]::SetColumn($metaBlock, 1)
    [void]$row.Children.Add($metaBlock)

    $item = New-Object Windows.Controls.ListBoxItem
    $item.Content = $row
    $item.Padding = [Windows.Thickness]::new(6, 4, 6, 4)
    $item.Tag = $entry
    [void]$list.Items.Add($item)
  }
  if ($list.Items.Count -gt 0) {
    $list.Visibility = [Windows.Visibility]::Visible
    $list.SelectedIndex = 0
  } else {
    $none = New-Object Windows.Controls.ListBoxItem
    $none.IsEnabled = $false
    $none.Content = 'no matching secret'
    $none.Foreground = New-SolidBrush 10132899
    [void]$list.Items.Add($none)
  }
}

function Hide-Picker {
  if ($window.IsVisible) { $window.Hide() }
  $search.Clear()
}

function Show-Picker {
  try {
    if ($window.IsVisible) { Hide-Picker; return }  # Win+O toggles
    $script:prevWindow = [DshVault.Native]::GetForegroundWindow()
    # Reload entries so secrets saved since launch appear without a restart.
    try {
      $fresh = Get-VaultEntries
      if ($fresh.Count -ge 0) { $script:entries = $fresh }
    } catch {
      Write-PickerLog "reload failed (keeping $($script:entries.Count) cached): $($_.Exception.Message)"
    }
    Update-ResultList -query ''
    $workArea = [Windows.SystemParameters]::WorkArea
    $window.Left = $workArea.Left + (($workArea.Width - $window.Width) / 2)
    $window.Top = $workArea.Top + [Math]::Max(40, $workArea.Height * 0.25)
    $window.Show()
    $window.Activate()
    $null = $search.Focus()
  } catch {
    Write-PickerLog "show failed: $($_.Exception.Message)"
  }
}

function Invoke-Paste([object]$entry) {
  try {
    # Handlers run after this function returns, so every value they read must
    # live in script scope (function locals are $null inside delegate calls).
    $script:pasteValue = [string]$entry.value
    if ([string]::IsNullOrEmpty($script:pasteValue)) { Hide-Picker; return }
    [Windows.Clipboard]::SetText($script:pasteValue)
    Hide-Picker
    if ($script:prevWindow -ne [IntPtr]::Zero) {
      [void][DshVault.Native]::SetForegroundWindow($script:prevWindow)
    }
    # Paste into the restored window once it has focus again, then clear the
    # clipboard after the configured delay while the pasted value is still there.
    $script:pasteTimer = New-Object Windows.Threading.DispatcherTimer
    $script:pasteTimer.Interval = [TimeSpan]::FromMilliseconds(180)
    $script:pasteTimer.Add_Tick({
      try { $script:pasteTimer.Stop() } catch { }
      try {
        [Windows.Forms.SendKeys]::SendWait('^v')
      } catch {
        Write-PickerLog "paste failed: $($_.Exception.Message)"
      }
      if ($clearSeconds -gt 0) {
        $script:clearTimer = New-Object Windows.Threading.DispatcherTimer
        $script:clearTimer.Interval = [TimeSpan]::FromSeconds($clearSeconds)
        $script:clearTimer.Add_Tick({
          try { $script:clearTimer.Stop() } catch { }
          try {
            $current = ''
            if ([Windows.Clipboard]::ContainsText()) { $current = [Windows.Clipboard]::GetText() }
            if ($current -ceq $script:pasteValue) { [Windows.Clipboard]::Clear() }
          } catch { }
        })
        $script:clearTimer.Start()
      }
    })
    $script:pasteTimer.Start()
  } catch {
    Write-PickerLog "paste failed: $($_.Exception.Message)"
    Hide-Picker
  }
}

$search.Add_TextChanged({ Update-ResultList -query $search.Text })

$search.Add_PreviewKeyDown({
  param($sender, $e)
  if ($e.Key -eq [Windows.Input.Key]::Escape) {
    Hide-Picker
    $e.Handled = $true
  } elseif ($e.Key -eq [Windows.Input.Key]::Down) {
    if ($list.Items.Count -gt 0 -and $list.SelectedIndex -lt $list.Items.Count - 1) {
      $list.SelectedIndex++
    }
    $e.Handled = $true
  } elseif ($e.Key -eq [Windows.Input.Key]::Up) {
    if ($list.SelectedIndex -gt 0) { $list.SelectedIndex-- }
    $e.Handled = $true
  } elseif ($e.Key -eq [Windows.Input.Key]::Enter) {
    $selected = $list.SelectedItem
    if ($null -ne $selected -and $null -ne $selected.Tag) {
      Invoke-Paste -entry $selected.Tag
    }
    $e.Handled = $true
  }
})

$list.Add_MouseDoubleClick({
  $selected = $list.SelectedItem
  if ($null -ne $selected -and $null -ne $selected.Tag) { Invoke-Paste -entry $selected.Tag }
})

# A mouse click leaves focus on the list; keep typing and Enter working by
# returning focus (and the selection caret) to the search box.
$list.Add_PreviewMouseLeftButtonDown({
  $null = $search.Focus()
})

$window.Add_Deactivated({ Hide-Picker })

# --- Hotkey + message loop ---------------------------------------------------
# ComponentDispatcher events do not surface WM_HOTKEY reliably from PowerShell
# (ThreadFilterMessage carries no message identity), so detect the combination
# by polling physical key state. RegisterHotKey stays in place to keep the
# combination reserved for the picker.
$modVks = @()
if (($hotkeyModifiers -band 8) -ne 0) { $modVks += 0x5B; $modVks += 0x5C }  # left/right Win
if (($hotkeyModifiers -band 2) -ne 0) { $modVks += 0x11 }                   # Ctrl
if (($hotkeyModifiers -band 1) -ne 0) { $modVks += 0x12 }                   # Alt
if (($hotkeyModifiers -band 4) -ne 0) { $modVks += 0x10 }                   # Shift

$script:comboWasDown = $false
$pollTimer = New-Object Windows.Threading.DispatcherTimer
$pollTimer.Interval = [TimeSpan]::FromMilliseconds(120)
$pollTimer.Add_Tick({
  try {
    $down = $true
    foreach ($vk in (@([int]$hotkeyVk) + $modVks)) {
      if ([DshVault.Native]::GetAsyncKeyState($vk) -ge 0) { $down = $false; break }
    }
    if ($down -and -not $script:comboWasDown) {
      $script:comboWasDown = $true
      Show-Picker
    } elseif (-not $down) {
      $script:comboWasDown = $false
    }
  } catch {
    Write-PickerLog "poll failed: $($_.Exception.Message)"
  }
})

try {
  $helper = New-Object Windows.Interop.WindowInteropHelper -ArgumentList $window
  $null = $helper.EnsureHandle()
  if (-not [DshVault.Native]::RegisterHotKey($helper.Handle, 1, $hotkeyModifiers, $hotkeyVk)) {
    Stop-PickerFatal "hotkey $hotkeyLabel is already taken by another application"
  }
  $pollTimer.Start()
  Write-PickerLog "picker ready ($hotkeyLabel, polling)"
  [Windows.Threading.Dispatcher]::Run()
} catch {
  Write-PickerLog "loop failed: $($_.Exception.Message)"
} finally {
  try {
    if ($window -and $helper -and $helper.Handle -ne [IntPtr]::Zero) {
      [void][DshVault.Native]::UnregisterHotKey($helper.Handle, 1)
    }
  } catch { }
}


