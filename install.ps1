# Flarefox installer for Windows 10/11 (Windows PowerShell 5.1+).
#
#   irm https://raw.githubusercontent.com/sanhua1/flarefox/main/install.ps1 -OutFile $env:TEMP\flarefox-install.ps1; powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\flarefox-install.ps1
#
# Fully unattended: detects Firefox and its profile (creating one if Firefox was
# never started), refuses to install while Sidebery is installed, warns about
# other extensions that overlap with Flarefox, closes Firefox gracefully, backs up
# everything it replaces, installs, and starts Firefox again.
# The only interaction is one UAC prompt when the Firefox program directory is not writable.
#
# Options:  -CheckOnly      only detect and report, change nothing
#           -Uninstall      remove Flarefox completely, Firefox back to stock
#           -KeepSettings   with -Uninstall: keep flarefox.* settings for a reinstall
# Env:      FLAREFOX_PROFILE, FLAREFOX_REPO, FLAREFOX_REF, FLAREFOX_FIREFOX_ROOT
[CmdletBinding()]
param([switch]$CheckOnly, [switch]$Uninstall, [switch]$KeepSettings)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$FlarefoxRepo = if ($env:FLAREFOX_REPO) { $env:FLAREFOX_REPO } else { 'sanhua1/flarefox' }
$FlarefoxRef = if ($env:FLAREFOX_REF) { $env:FLAREFOX_REF } else { 'main' }
$SideberyId = '{3c078156-979c-498b-8990-85f7987dd929}'
$script:TempRoot = $null
$ZH = ((Get-UICulture).Name -like 'zh*') -or ((Get-Culture).Name -like 'zh*')

function M([string]$En, [string]$Zh) { if ($ZH) { $Zh } else { $En } }
function Write-Log([string]$Message) { Write-Host "[flarefox] $Message" }
function Write-Warn([string]$Message) { Write-Host "[flarefox] $Message" -ForegroundColor Yellow }
function Stop-Install([string]$Message) { throw $Message }

# ---------------------------------------------------------------- Firefox
function Get-FirefoxInstall {
    $candidates = New-Object System.Collections.Generic.List[string]
    if ($env:FLAREFOX_FIREFOX_ROOT) { $candidates.Add($env:FLAREFOX_FIREFOX_ROOT) }
    foreach ($key in @(
            'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe',
            'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe',
            'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\firefox.exe')) {
        if (Test-Path $key) {
            $value = (Get-Item $key).GetValue('')
            if ($value) { $candidates.Add((Split-Path -Parent ($value.Trim('"')))) }
        }
    }
    if ($env:ProgramFiles) { $candidates.Add((Join-Path $env:ProgramFiles 'Mozilla Firefox')) }
    $pf86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
    if ($pf86) { $candidates.Add((Join-Path $pf86 'Mozilla Firefox')) }
    if ($env:LOCALAPPDATA) { $candidates.Add((Join-Path $env:LOCALAPPDATA 'Mozilla Firefox')) }

    foreach ($root in ($candidates | Select-Object -Unique)) {
        $exe = Join-Path $root 'firefox.exe'
        if ((Test-Path $exe) -and (Test-Path (Join-Path $root 'defaults\pref'))) {
            return [pscustomobject]@{ Root = $root; Exe = $exe }
        }
    }
    return $null
}

function Test-FirefoxRunning { return [bool](Get-Process firefox -ErrorAction SilentlyContinue) }

# Graceful quit only (taskkill without /F asks every window to close); never force-kill.
function Stop-FirefoxGracefully {
    if (-not (Test-FirefoxRunning)) { return }
    Write-Log (M 'Closing Firefox (normal quit, your session is saved)...' '正在关闭 Firefox（正常退出，会话会被保存）...')
    # taskkill (no /F) prints "cannot terminate process" for Firefox's windowless child processes;
    # they exit with the main process anyway. Under $ErrorActionPreference='Stop', Windows PowerShell 5.1
    # turns redirected native stderr into a terminating error, so relax it for this call only.
    # Success is decided by the wait loop below, not by taskkill's exit code.
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try { & taskkill.exe /IM firefox.exe *> $null } catch { } finally { $ErrorActionPreference = $prevEap }
    for ($i = 0; $i -lt 120; $i++) {
        if (-not (Test-FirefoxRunning)) { Start-Sleep -Seconds 1; return }
        Start-Sleep -Milliseconds 250
    }
    Stop-Install (M 'Firefox did not close (maybe a "close tabs?" dialog is open). Close it yourself and run the installer again.' `
            'Firefox 没有退出（可能弹出了“确定关闭标签页？”之类的对话框）。请手动关闭 Firefox 后重新运行安装。')
}

# ---------------------------------------------------------------- profile
$ProfilesBase = Join-Path $env:APPDATA 'Mozilla\Firefox'

function Get-DefaultProfile {
    $relative = $null
    $installs = Join-Path $ProfilesBase 'installs.ini'
    if (Test-Path $installs) {
        foreach ($line in Get-Content -LiteralPath $installs -Encoding UTF8) {
            if ($line -match '^Default=(.+)$') { $relative = $Matches[1].Trim(); break }
        }
    }
    $profilesIni = Join-Path $ProfilesBase 'profiles.ini'
    if (-not $relative -and (Test-Path $profilesIni)) {
        $path = $null; $isDefault = $false
        foreach ($line in (Get-Content -LiteralPath $profilesIni -Encoding UTF8) + '[End]') {
            if ($line -match '^\[') {
                if ($isDefault -and $path) { $relative = $path; break }
                $path = $null; $isDefault = $false
            } elseif ($line -match '^Path=(.+)$') { $path = $Matches[1].Trim() }
            elseif ($line -eq 'Default=1') { $isDefault = $true }
        }
    }
    if (-not $relative) { return $null }
    $candidate = if ([IO.Path]::IsPathRooted($relative)) { $relative } else { Join-Path $ProfilesBase ($relative -replace '/', '\') }
    if (Test-Path $candidate -PathType Container) { return (Resolve-Path $candidate).Path }
    return $null
}

# parent.lock stays on disk after Firefox exits; it is in use only while Firefox holds it exclusively.
function Test-ProfileInUse([string]$ProfilePath) {
    $lockPath = Join-Path $ProfilePath 'parent.lock'
    if (-not (Test-Path $lockPath -PathType Leaf)) { return $false }
    $stream = $null
    try {
        $stream = [IO.File]::Open($lockPath, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::None)
        return $false
    } catch [IO.IOException] { return $true } catch { return $false } finally { if ($stream) { $stream.Dispose() } }
}

function Get-FirefoxProfile {
    if ($env:FLAREFOX_PROFILE) {
        if (-not (Test-Path $env:FLAREFOX_PROFILE -PathType Container)) { Stop-Install "FLAREFOX_PROFILE does not exist: $env:FLAREFOX_PROFILE" }
        return (Resolve-Path $env:FLAREFOX_PROFILE).Path
    }
    if (-not (Test-Path (Join-Path $ProfilesBase 'profiles.ini'))) { return $null }
    $profilesDir = Join-Path $ProfilesBase 'Profiles'
    # Prefer the profile Firefox is using right now (it may not be the default one).
    $active = @(Get-ChildItem $profilesDir -Directory -ErrorAction SilentlyContinue | Where-Object { Test-ProfileInUse $_.FullName })
    if ($active.Count -eq 1) { return $active[0].FullName }
    if ($active.Count -gt 1) {
        Stop-Install (M 'Several Firefox profiles are running. Close the extra ones, or set FLAREFOX_PROFILE to the profile path.' `
                '同时运行着多个 Firefox 配置文件。请关掉多余的，或设置环境变量 FLAREFOX_PROFILE 为配置文件路径。')
    }
    $default = Get-DefaultProfile
    if ($default) { return $default }
    $latest = Get-ChildItem $profilesDir -Directory -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($latest) { return $latest.FullName }
    return $null
}

# Firefox was installed but never started: start it once in the background so it creates its default profile.
function New-FirefoxProfile($Firefox) {
    Write-Log (M 'No Firefox profile yet; creating one (Firefox runs briefly in the background)...' `
            '还没有 Firefox 配置文件，正在后台启动一次 Firefox 来创建...')
    $proc = Start-Process $Firefox.Exe -ArgumentList '--headless', '--no-remote', 'about:blank' -PassThru -WindowStyle Hidden
    $profilePath = $null
    for ($i = 0; $i -lt 120; $i++) {
        $profilePath = Get-DefaultProfile
        if ($profilePath -and (Test-Path (Join-Path $profilePath 'prefs.js'))) { break }
        Start-Sleep -Milliseconds 500
    }
    Start-Sleep -Seconds 2
    # Headless instance on a brand-new profile: safe to stop.
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 40 -and (Test-FirefoxRunning); $i++) { Start-Sleep -Milliseconds 250 }
    if (-not $profilePath) {
        Stop-Install (M 'Could not create a Firefox profile. Start Firefox once, close it, and run the installer again.' `
                '无法自动创建 Firefox 配置文件。请先手动打开一次 Firefox 再关闭，然后重新运行安装。')
    }
}

# ---------------------------------------------------------------- extensions
function Test-SideberyPresent([string]$ProfilePath, [string]$Raw) {
    $ext = Join-Path $ProfilePath 'extensions'
    if ((Test-Path (Join-Path $ext "$SideberyId.xpi")) -or (Test-Path (Join-Path $ext $SideberyId))) { return $true }
    return ($Raw -and $Raw.Contains("""id"":""$SideberyId"""))
}

function Get-Prop($Object, [string]$Name) {
    if ($null -eq $Object) { return $null }
    $prop = $Object.PSObject.Properties[$Name]
    if ($prop) { return $prop.Value } else { return $null }
}

function Get-AddonName($Addon) {
    $name = [string](Get-Prop (Get-Prop $Addon 'defaultLocale') 'name')
    if ($name) { return $name } else { return [string](Get-Prop $Addon 'id') }
}

function Get-ConflictCategory($Addon) {
    $id = [string](Get-Prop $Addon 'id')
    switch ($id) {
        '{c2c003ee-bd69-42a2-b0e9-6f34222cb046}' { return 'discard' }   # Auto Tab Discard
        'treestyletab@piro.sakura.ne.jp' { return 'tabs' }              # Tree Style Tab
        'tabcenter-reborn@ariasuni' { return 'tabs' }                   # Tab Center Reborn
    }
    $text = "$(Get-AddonName $Addon) $id"
    if ($text -match 'discard|suspend|hibernat|unload|tab ?sleep|sleep ?tab|snooze|休眠|冻结|挂起|释放') { return 'discard' }
    if ($text -match 'tree ?style|tree ?tabs?|vertical ?tabs?|tab ?center|side ?tabs?|sidebar ?tabs?|树状|树形|竖向标签|垂直标签') { return 'tabs' }
    if ($text -match 'history|历史') { return 'history' }
    return $null
}

function Test-Extensions([string]$ProfilePath, $Firefox) {
    $manifest = Join-Path $ProfilePath 'extensions.json'
    $raw = $null
    if (Test-Path $manifest) { $raw = [IO.File]::ReadAllText($manifest, [Text.Encoding]::UTF8) }

    if (Test-SideberyPresent $ProfilePath $raw) {
        Write-Warn (M 'Sidebery is installed. Flarefox has its own tree-tabs sidebar and cannot be installed alongside Sidebery.' `
                '检测到已安装 Sidebery。Flarefox 自带原生树形标签侧栏，不能与 Sidebery 同时安装。')
        Write-Warn (M 'Uninstall it first: Firefox menu > Add-ons and themes (about:addons) > Sidebery > Remove. Then run the installer again.' `
                '请先手动卸载：Firefox 菜单 > 扩展和主题（about:addons）> Sidebery > 移除，然后重新运行安装。')
        if (-not $CheckOnly) { Start-Process $Firefox.Exe -ArgumentList 'about:addons' }
        Stop-Install (M 'Installation stopped: Sidebery must be removed first.' '安装已中止：必须先卸载 Sidebery。')
    }
    if (-not $raw) { Write-Log (M 'Extensions: no conflicts found.' '扩展检查：未发现冲突。'); return }

    $addons = @()
    try { $addons = @(($raw | ConvertFrom-Json).addons) } catch {
        Write-Log (M 'Could not parse extensions.json; skipped the extension conflict scan.' '无法解析 extensions.json，跳过扩展冲突扫描。')
        return
    }
    $count = 0
    foreach ($a in $addons) {
        if (-not (Get-Prop $a 'active') -or (Get-Prop $a 'type') -ne 'extension') { continue }
        if ([string](Get-Prop $a 'location') -match '^(app-builtin|app-system-)') { continue }
        $cat = Get-ConflictCategory $a
        if (-not $cat) { continue }
        $name = Get-AddonName $a
        $count++
        switch ($cat) {
            'discard' { Write-Warn (M "Possible conflict: ""$name"" also unloads/suspends tabs. Flarefox has built-in auto-discard; keep only one of them (Flarefox Settings > Tab discard can turn ours off)." `
                            "可能冲突：「$name」也会休眠 / 卸载标签页。Flarefox 自带自动休眠，建议二选一（可在 Flarefox 设置 > 标签休眠 中关闭自带功能）。") }
            'tabs' { Write-Warn (M "Possible conflict: ""$name"" is another tab sidebar. It duplicates the Flarefox tree-tabs sidebar and may fight over the sidebar." `
                            "可能冲突：「$name」是另一个标签侧栏，与 Flarefox 原生树形侧栏功能重复，可能抢占侧栏。") }
            'history' { Write-Warn (M "Possible conflict: ""$name"" may also take over history (Ctrl+H). Flarefox Settings > History lets you turn our takeover off." `
                            "可能冲突：「$name」可能也会接管历史记录（Ctrl+H）。可在 Flarefox 设置 > 历史记录 中关闭 Flarefox 的接管。") }
        }
    }
    if ($count -gt 0) { Write-Warn (M 'These are warnings only; installation continues.' '以上仅为提示，安装会继续。') }
    else { Write-Log (M 'Extensions: no conflicts found.' '扩展检查：未发现冲突。') }
}

# ---------------------------------------------------------------- install helpers
# Do not use Expand-Archive: when PowerShell 7's module directory is first on
# PSModulePath (e.g. Firefox was started from a pwsh session and the updater
# inherits that environment), Windows PowerShell 5.1 loads Microsoft.PowerShell.Archive
# 1.2.7 from inside the .NET Framework runtime. Its -Force path calls the 3-argument
# ZipFile.ExtractToDirectory(source, dest, overwrite), an overload that .NET Framework
# does not have, so the install dies with:
#   Cannot find an overload for "ExtractToDirectory" and the argument count: "3".
# Call the 2-argument API directly instead; it exists in both .NET Framework and .NET.
function Expand-ArCompat([string]$ZipPath, [string]$Destination) {
    try { Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop } catch {}
    [System.IO.Compression.ZipFile]::ExtractToDirectory($ZipPath, $Destination)
}

function Get-SourceRoot {
    if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot 'payload\profile\chrome\userChrome.css'))) { return $PSScriptRoot }
    $script:TempRoot = Join-Path $env:TEMP ('flarefox-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $script:TempRoot | Out-Null
    $archive = Join-Path $script:TempRoot 'flarefox.zip'
    Write-Log (M "Downloading Flarefox ($FlarefoxRepo@$FlarefoxRef)..." "正在下载 Flarefox（$FlarefoxRepo@$FlarefoxRef）...")
    Invoke-WebRequest -UseBasicParsing -Headers @{ 'Cache-Control' = 'no-cache' } -Uri "https://github.com/$FlarefoxRepo/archive/$FlarefoxRef.zip" -OutFile $archive
    Expand-ArCompat $archive $script:TempRoot
    $payload = Get-ChildItem $script:TempRoot -Directory -Recurse -Filter payload | Select-Object -First 1
    if (-not $payload) { Stop-Install 'Downloaded archive does not contain payload/.' }
    return $payload.Parent.FullName
}

# config.js + config-prefs.js live in the Firefox program directory (usually needs admin rights).
#   Install: copy them from the payload.  Remove: delete them, only if they are fx-autoconfig's.
$ProgramFilesScript = @'
param([string]$Mode, [string]$Payload, [string]$FirefoxRoot)
$ErrorActionPreference = 'Stop'
$prefsDir = Join-Path $FirefoxRoot 'defaults\pref'
$configJs = Join-Path $FirefoxRoot 'config.js'
$configPrefs = Join-Path $prefsDir 'config-prefs.js'
if ($Mode -eq 'Install') {
    New-Item -ItemType Directory -Path $prefsDir -Force | Out-Null
    Copy-Item (Join-Path $Payload 'firefox\config.js') $configJs -Force
    Copy-Item (Join-Path $Payload 'firefox\defaults\pref\config-prefs.js') $configPrefs -Force
} elseif ((Test-Path $configJs) -and ([IO.File]::ReadAllText($configJs) -match 'userchromejs')) {
    Remove-Item -LiteralPath $configJs -Force
    if ((Test-Path $configPrefs) -and ([IO.File]::ReadAllText($configPrefs) -match 'general\.config\.filename')) {
        Remove-Item -LiteralPath $configPrefs -Force
    }
}
'@

function Invoke-ProgramFiles([string]$Mode, [string]$Payload, [string]$FirefoxRoot) {
    try {
        & ([scriptblock]::Create($ProgramFilesScript)) -Mode $Mode -Payload $Payload -FirefoxRoot $FirefoxRoot
        return
    } catch {
        Write-Log (M 'Administrator permission is needed for the Firefox program directory (UAC prompt).' '修改 Firefox 程序目录需要管理员权限（会弹出 UAC 确认）。')
    }
    $helper = Join-Path $env:TEMP ('flarefox-elevated-' + [guid]::NewGuid().ToString('N') + '.ps1')
    [IO.File]::WriteAllText($helper, $ProgramFilesScript, (New-Object Text.UTF8Encoding($true)))
    $arguments = "-NoProfile -ExecutionPolicy Bypass -File ""$helper"" -Mode $Mode -Payload ""$Payload"" -FirefoxRoot ""$FirefoxRoot"""
    $p = $null
    try {
        $p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList $arguments
    } catch {
        Stop-Install (M 'Administrator permission was refused.' '未获得管理员权限，操作中止。')
    } finally {
        Remove-Item -LiteralPath $helper -Force -ErrorAction SilentlyContinue
    }
    if ($p.ExitCode -ne 0) { Stop-Install (M 'Changing the Firefox program directory failed.' '修改 Firefox 程序目录失败。') }
}

# Prefs written into user.js. Older versions also forced the sidebar prefs there; they are
# listed so re-installs and the uninstaller remove those lines too.
$UserJsPrefs = @(
    'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
    'user_pref("userChromeJS.enabled", true);',
    'user_pref("svg.context-properties.content.enabled", true);'
)
$UserJsLegacy = @(
    'user_pref("sidebar.revamp", false);',
    'user_pref("sidebar.verticalTabs", false);',
    'user_pref("sidebar.visibility", "hide-sidebar");'
)
# Firefox's own sidebar prefs Flarefox needs while it is on: normal user prefs in prefs.js
# (not user.js) so turning Flarefox off can return them to Firefox defaults (FlarefoxPower.sys.mjs).
$RuntimePrefs = @(
    'user_pref("sidebar.revamp", false);',
    'user_pref("sidebar.verticalTabs", false);',
    'user_pref("sidebar.visibility", "hide-sidebar");'
)
$Utf8NoBom = New-Object Text.UTF8Encoding($false)

# user.js: drop Flarefox's managed block (and loose lines from older versions);
# Install appends a fresh block. The user's own prefs are kept as they are.
function Update-UserJs([string]$ProfilePath, [string]$Mode) {
    $userJs = Join-Path $ProfilePath 'user.js'
    if (-not (Test-Path $userJs) -and $Mode -ne 'Install') { return }
    $own = $UserJsPrefs + $UserJsLegacy
    $kept = New-Object System.Collections.Generic.List[string]
    if (Test-Path $userJs) {
        $skip = $false
        foreach ($line in [IO.File]::ReadAllLines($userJs, [Text.Encoding]::UTF8)) {
            if ($line.StartsWith('// >>> Flarefox')) { $skip = $true; continue }
            if ($line.StartsWith('// <<< Flarefox')) { $skip = $false; continue }
            if ($skip -or $line -eq '// Flarefox' -or $line -eq '// Zenfox' -or $own -contains $line) { continue }
            if ($kept.Count -eq 0 -and $line.Trim() -eq '') { continue }
            $kept.Add($line)
        }
    }
    if ($Mode -eq 'Install') {
        $kept.Add('// >>> Flarefox (managed by the installer; edits inside this block are overwritten)')
        foreach ($p in $UserJsPrefs) { $kept.Add($p) }
        $kept.Add('// <<< Flarefox')
    }
    if ($Mode -ne 'Install' -and -not ($kept | Where-Object { $_.Trim() -ne '' })) {
        Remove-Item -LiteralPath $userJs -Force
        return
    }
    [IO.File]::WriteAllText($userJs, (($kept -join "`r`n") + "`r`n"), $Utf8NoBom)
}

# prefs.js (Firefox is closed at this point):
#   Install    turn Flarefox on: drop flarefox.disabled, set the runtime prefs
#   Uninstall  drop runtime / user.js prefs (back to Firefox defaults), the Sync control prefs,
#              and all flarefox.* settings unless -KeepSettings
function Update-PrefsJs([string]$ProfilePath, [string]$Mode) {
    $prefsJs = Join-Path $ProfilePath 'prefs.js'
    if (-not (Test-Path $prefsJs)) {
        if ($Mode -ne 'Install') { return }
        [IO.File]::WriteAllText($prefsJs, '', $Utf8NoBom)
    }
    $always = @('sidebar.revamp', 'sidebar.verticalTabs', 'sidebar.visibility', 'flarefox.disabled')
    $onUninstall = @('toolkit.legacyUserProfileCustomizations.stylesheets', 'userChromeJS.enabled', 'svg.context-properties.content.enabled')
    $ownHome = $false
    $kept = New-Object System.Collections.Generic.List[string]
    foreach ($line in [IO.File]::ReadAllLines($prefsJs, [Text.Encoding]::UTF8)) {
        $name = if ($line -match '^user_pref\("([^"]+)"') { $Matches[1] } else { '' }
        if ($always -contains $name) { continue }
        if ($Mode -eq 'Uninstall') {
            # New windows set to the Flarefox new tab page -> back to Firefox Home (+ the sync flag Flarefox turned off)
            if ($name -eq 'browser.startup.homepage' -and $line.Contains('"about:flarefox-newtab"')) { $ownHome = $true; continue }
            if ($name -eq 'services.sync.prefs.sync.browser.startup.homepage' -and $ownHome -and $line.Contains('false')) { continue }
            if ($onUninstall -contains $name) { continue }
            if ($name.StartsWith('services.sync.prefs.sync.flarefox.') -or $name.StartsWith('services.sync.prefs.sync-seen.flarefox.') -or $name.StartsWith('services.sync.prefs.sync-seen.services.sync.prefs.sync.flarefox.') -or $name.StartsWith('zenfox.')) { continue }
            if (-not $KeepSettings -and $name.StartsWith('flarefox.')) { continue }
        }
        $kept.Add($line)
    }
    if ($Mode -eq 'Install') { foreach ($p in $RuntimePrefs) { $kept.Add($p) } }
    [IO.File]::WriteAllText($prefsJs, (($kept -join "`n") + "`n"), $Utf8NoBom)
}

# Firefox caches chrome:// modules; drop the cache so changes are picked up.
function Clear-StartupCache([string]$ProfilePath) {
    $leaf = Split-Path $ProfilePath -Leaf
    if (-not $leaf) { return }
    $cache = Join-Path $env:LOCALAPPDATA ('Mozilla\Firefox\Profiles\' + $leaf + '\startupCache')
    if (Test-Path $cache) { Remove-Item -LiteralPath $cache -Recurse -Force -ErrorAction SilentlyContinue }
}

# Copies everything Flarefox may replace or remove.
function Backup-Current([string]$ProfilePath, $Firefox, [string]$Suffix) {
    $backup = Join-Path $ProfilePath ("flarefox-backups\" + (Get-Date -Format 'yyyyMMdd-HHmmss') + $Suffix)
    New-Item -ItemType Directory -Path (Join-Path $backup 'profile'), (Join-Path $backup 'firefox\defaults\pref') -Force | Out-Null
    $chrome = Join-Path $ProfilePath 'chrome'
    if (Test-Path $chrome) { Copy-Item $chrome (Join-Path $backup 'profile\chrome') -Recurse -Force }
    foreach ($name in @('user.js', 'prefs.js')) {
        $src = Join-Path $ProfilePath $name
        if (Test-Path $src) { Copy-Item $src (Join-Path $backup "profile\$name") -Force }
    }
    foreach ($rel in @('config.js', 'defaults\pref\config-prefs.js')) {
        $src = Join-Path $Firefox.Root $rel
        if (Test-Path $src) { Copy-Item $src (Join-Path $backup "firefox\$rel") -Force }
    }
    return $backup
}

function Uninstall-Flarefox([string]$ProfilePath, $Firefox) {
    Write-Log (M 'Removing Flarefox...' '正在卸载 Flarefox...')
    Stop-FirefoxGracefully
    [void](Backup-Current $ProfilePath $Firefox '-uninstall')
    Invoke-ProgramFiles 'Uninstall' '' $Firefox.Root

    # Profile chrome\: Flarefox files only; stylesheets only when they are Flarefox's.
    $chrome = Join-Path $ProfilePath 'chrome'
    if (Test-Path $chrome) {
        foreach ($dir in @('utils', 'settings')) {
            $target = Join-Path $chrome $dir
            if (Test-Path $target) { Remove-Item -LiteralPath $target -Recurse -Force }
        }
        foreach ($name in @('JS\LeftChrome.uc.js', 'VERSION', 'flarefox-install-token', 'zenfox-install-token', 'sidebery-companion.css')) {
            Remove-Item -LiteralPath (Join-Path $chrome $name) -Force -ErrorAction SilentlyContinue
        }
        foreach ($css in @('userChrome.css', 'platform-windows-linux.css')) {
            $target = Join-Path $chrome $css
            if ((Test-Path $target) -and ([IO.File]::ReadAllText($target) -match 'flarefox|uc-left-width')) { Remove-Item -LiteralPath $target -Force }
        }
        foreach ($dir in @((Join-Path $chrome 'JS'), $chrome)) {
            if ((Test-Path $dir) -and -not (Get-ChildItem -LiteralPath $dir -Force)) { Remove-Item -LiteralPath $dir -Force }
        }
    }
    foreach ($name in @('flarefox-quit.request', 'flarefox-discard-debug.json')) {
        Remove-Item -LiteralPath (Join-Path $ProfilePath $name) -Force -ErrorAction SilentlyContinue
    }

    Update-UserJs $ProfilePath 'Uninstall'
    Update-PrefsJs $ProfilePath 'Uninstall'
    Clear-StartupCache $ProfilePath

    $backups = Join-Path $ProfilePath 'flarefox-backups'
    Write-Log (M "Flarefox removed; Firefox is back to stock. Backups (safe to delete): $backups" "Flarefox 已卸载，Firefox 已恢复原样。备份目录（可自行删除）：$backups")
    if ($KeepSettings) { Write-Log (M 'Flarefox settings (flarefox.* prefs) were kept for a later reinstall.' '已保留 Flarefox 设置（flarefox.* 偏好），重新安装后会继续使用。') }
    else { Write-Log (M 'Cloud-synced Flarefox settings in your Firefox Account are untouched and will be pulled back on reinstall.' 'Firefox 账号云端已同步的 Flarefox 设置不会被删除，以后重装后会自动拉回。') }
    Start-Process $Firefox.Exe
}

# ================================================================= main
$exitCode = 0
try {
    $firefox = Get-FirefoxInstall
    if (-not $firefox) {
        if (-not $CheckOnly -and -not $Uninstall) { Start-Process 'https://www.mozilla.org/firefox/new/' }
        Stop-Install (M 'Firefox was not found. Install Firefox from https://www.mozilla.org/firefox/ and run the installer again.' `
                '没有找到 Firefox。请先从 https://www.mozilla.org/firefox/ 安装 Firefox，再重新运行安装。')
    }
    Write-Log "Firefox: $($firefox.Exe)"

    $profilePath = Get-FirefoxProfile
    if (-not $profilePath) {
        if ($Uninstall) {
            Write-Log (M 'No Firefox profile found; nothing to remove.' '没有找到 Firefox 配置文件，无需卸载。')
            exit 0
        }
        if ($CheckOnly) { Stop-Install (M 'No Firefox profile yet (the installer would create one).' '还没有 Firefox 配置文件（正式安装时会自动创建）。') }
        New-FirefoxProfile $firefox
        $profilePath = Get-FirefoxProfile
        if (-not $profilePath) { Stop-Install 'No Firefox profile found.' }
    }
    Write-Log "Profile: $profilePath"

    if ($Uninstall) {
        Uninstall-Flarefox $profilePath $firefox
    } else {
        Test-Extensions $profilePath $firefox
    }

    if ($Uninstall) {
        # done
    } elseif ($CheckOnly) {
        Write-Log (M 'Check complete; nothing was changed.' '检查完成，未做任何修改。')
    } else {
        $sourceRoot = Get-SourceRoot
        $payload = Join-Path $sourceRoot 'payload'
        $versionFile = Join-Path $sourceRoot 'VERSION'
        if (-not ((Test-Path (Join-Path $payload 'firefox\config.js')) -and (Test-Path $versionFile))) { Stop-Install 'Flarefox package is incomplete.' }
        $version = ([IO.File]::ReadAllText($versionFile)).Trim()
        Write-Log (M "Installing Flarefox v$version" "正在安装 Flarefox v$version")

        Stop-FirefoxGracefully
        $backup = Backup-Current $profilePath $firefox ''

        $chrome = Join-Path $profilePath 'chrome'
        foreach ($dir in @('JS', 'utils', 'settings')) { New-Item -ItemType Directory -Path (Join-Path $chrome $dir) -Force | Out-Null }
        Copy-Item (Join-Path $payload 'profile\chrome\userChrome.css') (Join-Path $chrome 'userChrome.css') -Force
        Copy-Item (Join-Path $payload 'profile\chrome\platform-windows-linux.css') (Join-Path $chrome 'platform-windows-linux.css') -Force
        Copy-Item (Join-Path $payload 'profile\chrome\JS\LeftChrome.uc.js') (Join-Path $chrome 'JS\LeftChrome.uc.js') -Force
        Copy-Item (Join-Path $payload 'profile\chrome\utils\*') (Join-Path $chrome 'utils') -Recurse -Force
        Copy-Item (Join-Path $payload 'profile\chrome\settings\*') (Join-Path $chrome 'settings') -Recurse -Force
        # Leftovers from older (Zenfox / Sidebery-based) versions.
        foreach ($old in @('sidebery-companion.css', 'zenfox-install-token', 'settings\modules\ZenfoxDiscard.sys.mjs',
                'settings\modules\ZenfoxHistory.sys.mjs', 'settings\modules\ZenfoxTabs.sys.mjs')) {
            Remove-Item -LiteralPath (Join-Path $chrome $old) -Force -ErrorAction SilentlyContinue
        }
        # Tells Flarefox on next start that a (re)install happened, so it re-syncs theme colors.
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
        [IO.File]::WriteAllText((Join-Path $chrome 'VERSION'), "$version`n")
        [IO.File]::WriteAllText((Join-Path $chrome 'flarefox-install-token'), "$version|$stamp|$([guid]::NewGuid().ToString('N'))`n")

        Update-UserJs $profilePath 'Install'
        Update-PrefsJs $profilePath 'Install'
        Invoke-ProgramFiles 'Install' $payload $firefox.Root
        Clear-StartupCache $profilePath

        Write-Log (M "Flarefox v$version installed. Backup: $backup" "Flarefox v$version 安装完成。备份：$backup")
        Start-Process $firefox.Exe
    }
} catch {
    Write-Host "[flarefox] $($_.Exception.Message)" -ForegroundColor Red
    $exitCode = 1
} finally {
    if ($script:TempRoot -and (Test-Path $script:TempRoot)) { Remove-Item $script:TempRoot -Recurse -Force -ErrorAction SilentlyContinue }
}
exit $exitCode
