/* Flarefox: pure logic for update checking, version comparison, and cross-platform launcher scripts.
 * Zero Firefox/DOM dependencies so it can be unit-tested directly under Node.js.
 */

export const UPDATE_REPO = "sanhua1/flarefox";
export const UPDATE_BRANCH = "main";

export const UPDATE_DEFAULTS = Object.freeze({
  enabled: true,
  interval: 1,
  intervalUnit: "day", // "hr" | "day"
});

const MIN_INTERVAL_HOURS = 1;
const MAX_INTERVAL_HOURS = 365 * 24;

/** Normalize user update preferences. */
export function normalizeUpdateSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const enabled = typeof src.enabled === "boolean" ? src.enabled : UPDATE_DEFAULTS.enabled;
  const intervalUnit = src.intervalUnit === "hr" || src.intervalUnit === "day" ? src.intervalUnit : UPDATE_DEFAULTS.intervalUnit;
  const maxVal = intervalUnit === "day" ? 365 : MAX_INTERVAL_HOURS;
  let interval = Number(src.interval);
  if (!Number.isFinite(interval) || interval < 1) {
    interval = intervalUnit === "day" ? UPDATE_DEFAULTS.interval : MIN_INTERVAL_HOURS;
  }
  interval = Math.min(maxVal, Math.max(1, Math.round(interval)));
  return { enabled, interval, intervalUnit };
}

/** Convert normalized update interval settings to milliseconds. */
export function intervalToMs(cfg) {
  const n = normalizeUpdateSettings(cfg);
  const hours = n.intervalUnit === "day" ? n.interval * 24 : n.interval;
  const clamped = Math.min(MAX_INTERVAL_HOURS, Math.max(MIN_INTERVAL_HOURS, hours));
  return clamped * 60 * 60 * 1000;
}

/**
 * Parse a semantic-like version string (e.g. "0.7.34", "v0.7.35", "0.7.35-beta.1").
 * Returns { raw, core: number[], pre: string[] } or null if invalid.
 */
export function parseVersion(input) {
  if (typeof input !== "string") return null;
  const cleaned = input.trim().replace(/^v/i, "");
  if (!cleaned) return null;
  const m = /^(\d+(?:\.\d+){1,3})(?:-([0-9A-Za-z.-]+))?$/.exec(cleaned);
  if (!m) return null;
  const core = m[1].split(".").map((n) => Number(n));
  if (core.some((n) => !Number.isSafeInteger(n) || n < 0)) return null;
  const pre = m[2] ? m[2].split(".") : [];
  return { raw: m[1] + (m[2] ? `-${m[2]}` : ""), core, pre };
}

/** Extract version from chrome/VERSION or chrome/flarefox-install-token content. */
export function parseInstalledVersion(versionText, tokenText, fallback = "") {
  const fromFile = parseVersion(typeof versionText === "string" ? versionText.split(/\r?\n/)[0] : "");
  if (fromFile) return fromFile.raw;
  if (typeof tokenText === "string" && tokenText.trim()) {
    const first = tokenText.trim().split("|")[0];
    const fromToken = parseVersion(first);
    if (fromToken) return fromToken.raw;
  }
  const fb = parseVersion(fallback);
  return fb ? fb.raw : "";
}

/**
 * Compare two versions.
 * Returns 1 if a > b, -1 if a < b, 0 if equal, or null if either is invalid.
 */
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  const len = Math.max(pa.core.length, pb.core.length);
  for (let i = 0; i < len; i++) {
    const na = pa.core[i] || 0;
    const nb = pb.core[i] || 0;
    if (na !== nb) return na > nb ? 1 : -1;
  }
  // Stable release > prerelease of same core version
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  const plen = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < plen; i++) {
    const sa = pa.pre[i];
    const sb = pb.pre[i];
    if (sa === undefined) return -1;
    if (sb === undefined) return 1;
    const aNum = /^\d+$/.test(sa);
    const bNum = /^\d+$/.test(sb);
    if (aNum && bNum) {
      const diff = Number(sa) - Number(sb);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (aNum !== bNum) {
      return aNum ? -1 : 1;
    } else if (sa !== sb) {
      return sa > sb ? 1 : -1;
    }
  }
  return 0;
}

/** True iff both versions are valid and remote is strictly newer than local. */
export function isNewerVersion(remote, local) {
  return compareVersions(remote, local) === 1;
}

/** Whether an automatic update check should run now. */
export function isCheckDue({ enabled, lastCheckAt, intervalMs, now }) {
  if (!enabled) return false;
  const ts = Number(lastCheckAt) || 0;
  const cur = Number(now) || 0;
  if (ts <= 0 || cur < ts) return true;
  return cur - ts >= Math.max(60 * 1000, Number(intervalMs) || 0);
}

/** Whether an update prompt/badge should be shown for the detected remote version. */
export function hasAvailableUpdate({ currentVersion, latestVersion, dismissedVersion = "" }) {
  if (!isNewerVersion(latestVersion, currentVersion)) return false;
  if (dismissedVersion && compareVersions(latestVersion, dismissedVersion) === 0) return false;
  return true;
}

export function buildRemoteVersionUrl(repo = UPDATE_REPO, branch = UPDATE_BRANCH) {
  return `https://raw.githubusercontent.com/${repo}/${branch}/VERSION`;
}

export function buildRepoUrl(repo = UPDATE_REPO) {
  return `https://github.com/${repo}`;
}

export function buildReleaseUrl(repo = UPDATE_REPO, version = "") {
  const parsed = parseVersion(version);
  if (!parsed) return buildRepoUrl(repo);
  return `https://github.com/${repo}/releases/tag/v${parsed.raw}`;
}

/** Quote a string safely for POSIX sh single-quoted literals. */
export function quotePosix(value) {
  return `'${String(value ?? "").replace(/'/g, "'\\''")}'`;
}

/** Quote a string safely for PowerShell single-quoted literals. */
export function quotePowerShell(value) {
  return `'${String(value ?? "").replace(/'/g, "''")}'`;
}

/** Map Services.appinfo.OS to normalized platform id. */
export function normalizePlatform(osName) {
  const s = String(osName || "").toLowerCase();
  if (s === "darwin" || s === "mac" || s === "macos") return "mac";
  if (s === "winnt" || s === "win" || s === "windows" || s === "win32") return "win";
  return "linux";
}

/** Derive macOS .app bundle path from Firefox GreD path (e.g. /Applications/Firefox.app/Contents/Resources). */
export function deriveMacFirefoxApp(greDir) {
  if (typeof greDir !== "string" || !greDir) return "";
  const m = /^(.+?\.app)(?:\/|$)/i.exec(greDir.replace(/\\/g, "/"));
  return m ? m[1] : "";
}

/** One-line copyable manual update command per platform. */
export function getManualUpdateCommand(platform, { repo = UPDATE_REPO, branch = UPDATE_BRANCH } = {}) {
  const p = normalizePlatform(platform);
  if (p === "win") {
    const url = `https://raw.githubusercontent.com/${repo}/${branch}/install.ps1`;
    return `irm ${url} -OutFile $env:TEMP\\flarefox-install.ps1; powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\\flarefox-install.ps1`;
  }
  const url = `https://raw.githubusercontent.com/${repo}/${branch}/install.sh`;
  return `curl -fsSL ${url} | bash`;
}

/**
 * Generate a temporary POSIX shell wrapper (.command on macOS, .sh on Linux)
 * that pins FLAREFOX_PROFILE and Firefox path, runs the official install.sh,
 * keeps the terminal open on failure, and removes itself afterward.
 */
export function buildPosixUpdateScript({
  repo = UPDATE_REPO,
  branch = UPDATE_BRANCH,
  profileDir = "",
  firefoxApp = "",
  firefoxRoot = "",
  isZh = false,
  platform = "mac",
} = {}) {
  const url = `https://raw.githubusercontent.com/${repo}/${branch}/install.sh`;
  const title = isZh ? "Flarefox 自动更新" : "Flarefox Updater";
  const runningMsg = isZh
    ? "正在下载并运行官方安装脚本（Firefox 会自动保存会话并短暂重启）..."
    : "Downloading and running the official installer (Firefox will save your session and restart briefly)...";
  const okMsg = isZh ? "更新完成！此窗口将在几秒后关闭。" : "Update complete! This window will close shortly.";
  const failMsg = isZh
    ? "更新未完成，请查看上方错误信息。按回车键关闭此窗口..."
    : "Update did not finish. Check the error above, then press Enter to close...";

  const lines = [
    "#!/usr/bin/env bash",
    "set -u",
    'SELF="$0"',
    'cleanup() { rm -f -- "$SELF" 2>/dev/null || true; }',
    "trap cleanup EXIT",
    `export FLAREFOX_REPO=${quotePosix(repo)}`,
    `export FLAREFOX_REF=${quotePosix(branch)}`,
  ];
  if (profileDir) lines.push(`export FLAREFOX_PROFILE=${quotePosix(profileDir)}`);
  if (platform === "mac" && firefoxApp) lines.push(`export FLAREFOX_FIREFOX_APP=${quotePosix(firefoxApp)}`);
  if (platform === "linux" && firefoxRoot) lines.push(`export FLAREFOX_FIREFOX_ROOT=${quotePosix(firefoxRoot)}`);

  lines.push(
    `printf '\\n=== %s ===\\n%s\\n\\n' ${quotePosix(title)} ${quotePosix(runningMsg)}`,
    `if curl -fsSL -H ${quotePosix("Cache-Control: no-cache")} ${quotePosix(url)} | bash; then`,
    `  printf '\\n[flarefox] %s\\n' ${quotePosix(okMsg)}`,
    "  sleep 2"
  );
  if (platform === "mac") {
    lines.push(
      '  TTY_DEV="$(tty 2>/dev/null || true)"',
      '  if [[ -n "$TTY_DEV" && "$TTY_DEV" != "not a tty" ]]; then',
      "    nohup bash -c 'sleep 0.6; osascript - \"$1\" <<'\\''APPLESCRIPT'\\'' >/dev/null 2>&1 || true",
      "on run argv",
      "  set targetTty to item 1 of argv",
      '  tell application "Terminal"',
      "    repeat with w in windows",
      "      try",
      "        if (count of tabs of w) is 1 and (tty of tab 1 of w) is targetTty then",
      "          close w saving no",
      "          exit repeat",
      "        end if",
      "      end try",
      "    end repeat",
      "  end tell",
      "end run",
      "APPLESCRIPT' _ \"$TTY_DEV\" >/dev/null 2>&1 </dev/null &",
      "  fi"
    );
  }
  lines.push(
    "  exit 0",
    "else",
    "  rc=$?",
    `  printf '\\n[flarefox] %s (exit %d)\\n' ${quotePosix(failMsg)} "$rc"`,
    '  read -r _ </dev/tty 2>/dev/null || read -r _ || true',
    "  exit $rc",
    "fi",
    ""
  );
  return lines.join("\n");
}

/**
 * Generate a temporary PowerShell wrapper (.ps1, UTF-8 with BOM for PS 5.1)
 * that pins FLAREFOX_PROFILE / FLAREFOX_FIREFOX_ROOT, downloads and runs install.ps1,
 * pauses on failure so the user can inspect errors, and cleans up after itself.
 */
export function buildWindowsUpdateScript({
  repo = UPDATE_REPO,
  branch = UPDATE_BRANCH,
  profileDir = "",
  firefoxRoot = "",
  isZh = false,
} = {}) {
  const url = `https://raw.githubusercontent.com/${repo}/${branch}/install.ps1`;
  const title = isZh ? "Flarefox 自动更新" : "Flarefox Updater";
  const runningMsg = isZh
    ? "正在下载并运行官方安装脚本（Firefox 会自动保存会话并短暂重启）..."
    : "Downloading and running the official installer (Firefox will save your session and restart briefly)...";
  const okMsg = isZh ? "更新完成！此窗口将在几秒后关闭。" : "Update complete! This window will close shortly.";
  const failMsg = isZh
    ? "更新未完成，请查看上方错误信息。按回车键关闭此窗口..."
    : "Update did not finish. Check the error above, then press Enter to close...";

  const lines = [
    "$ErrorActionPreference = 'Stop'",
    "[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12",
    `$env:FLAREFOX_REPO = ${quotePowerShell(repo)}`,
    `$env:FLAREFOX_REF = ${quotePowerShell(branch)}`,
  ];
  if (profileDir) lines.push(`$env:FLAREFOX_PROFILE = ${quotePowerShell(profileDir)}`);
  if (firefoxRoot) lines.push(`$env:FLAREFOX_FIREFOX_ROOT = ${quotePowerShell(firefoxRoot)}`);

  lines.push(
    `Write-Host ""`,
    `Write-Host ${quotePowerShell(`=== ${title} ===`)} -ForegroundColor Cyan`,
    `Write-Host ${quotePowerShell(runningMsg)}`,
    `Write-Host ""`,
    `$installer = Join-Path $env:TEMP ("flarefox-install-" + [guid]::NewGuid().ToString("N") + ".ps1")`,
    "$exitCode = 0",
    "try {",
    `  Invoke-RestMethod -Uri ${quotePowerShell(url)} -Headers @{ 'Cache-Control' = 'no-cache' } -OutFile $installer`,
    "  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer",
    "  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw \"Installer exited with code $LASTEXITCODE\" }",
    `  Write-Host ""`,
    `  Write-Host ${quotePowerShell(`[flarefox] ${okMsg}`)} -ForegroundColor Green`,
    "  Start-Sleep -Seconds 2",
    "} catch {",
    "  $exitCode = 1",
    '  Write-Host ""',
    '  Write-Host "[flarefox] $_" -ForegroundColor Red',
    `  Read-Host ${quotePowerShell(failMsg)} | Out-Null`,
    "} finally {",
    "  Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue",
    "  if ($PSCommandPath) { Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue }",
    "}",
    "exit $exitCode",
    ""
  );
  // Prepend UTF-8 BOM so Windows PowerShell 5.1 decodes Chinese text properly.
  return "\uFEFF" + lines.join("\r\n");
}
