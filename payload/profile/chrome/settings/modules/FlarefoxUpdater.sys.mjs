/* Flarefox: update checker & terminal-based updater (process singleton).
 *
 * - Reads local installed version from profile/chrome/VERSION (fallback: flarefox-install-token).
 * - Periodically fetches https://raw.githubusercontent.com/sanhua1/flarefox/main/VERSION
 *   (configurable interval, default 1 day; also supports manual check).
 * - Displays a prominent per-window top banner above #tabbrowser-tabpanels when a newer version
 *   is available, notifies the sidebar settings badge, and exposes status to the settings page.
 * - On user confirmation, generates a temporary wrapper script pinning FLAREFOX_PROFILE and
 *   Firefox path and launches the OS terminal to execute the official install.sh / install.ps1.
 */

import {
  UPDATE_REPO,
  UPDATE_BRANCH,
  UPDATE_DEFAULTS,
  normalizeUpdateSettings,
  intervalToMs,
  parseVersion,
  parseInstalledVersion,
  isNewerVersion,
  isCheckDue,
  hasAvailableUpdate,
  buildRemoteVersionUrl,
  buildRepoUrl,
  buildReleaseUrl,
  normalizePlatform,
  deriveMacFirefoxApp,
  getManualUpdateCommand,
  buildPosixUpdateScript,
  buildWindowsUpdateScript,
} from "chrome://flarefox/content/modules/update-logic.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setInterval: "resource://gre/modules/Timer.sys.mjs",
  clearInterval: "resource://gre/modules/Timer.sys.mjs",
});

export { UPDATE_DEFAULTS, UPDATE_REPO, UPDATE_BRANCH };
export const UPDATE_PREF = "flarefox.update.v1";
export const UPDATE_STATE_PREF = "flarefox.update.state.v1";

const FALLBACK_VERSION = "0.7.35";
const STARTUP_DELAY_MS = 15 * 1000;
const POLL_INTERVAL_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10 * 1000;
const BANNER_ID = "flarefox-update-banner";
const BANNER_STYLE_ID = "flarefox-update-banner-style";
const HTML_NS = "http://www.w3.org/1999/xhtml";

const LINUX_TERMINALS = [
  ["x-terminal-emulator", (p) => ["-e", p]],
  ["gnome-terminal", (p) => ["--", p]],
  ["konsole", (p) => ["-e", p]],
  ["xfce4-terminal", (p) => ["-e", p]],
  ["mate-terminal", (p) => ["-e", p]],
  ["kitty", (p) => [p]],
  ["alacritty", (p) => ["-e", p]],
  ["wezterm", (p) => ["start", "--", p]],
  ["lxterminal", (p) => ["-e", p]],
  ["xterm", (p) => ["-e", p]],
];

let initialized = false;
let startupTimer = null;
let pollTimer = null;
let prefObserver = null;
let quitObserver = null;
let cachedCurrentVersion = "";
let versionLoadPromise = null;
let checkingPromise = null;
let isChecking = false;

/** Versions hidden via the banner's "Later / ×" button for this Firefox session. */
const sessionHiddenVersions = new Set();
const listeners = new Set();

function isZhLocale() {
  try {
    return /^zh/i.test(Services.locale?.appLocaleAsBCP47 || "");
  } catch (_) {
    return false;
  }
}

function readJsonPref(name) {
  try {
    const raw = Services.prefs.getStringPref(name, "");
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function writeJsonPref(name, obj) {
  try {
    Services.prefs.setStringPref(name, JSON.stringify(obj));
  } catch (e) {
    console.error("[FlarefoxUpdater] write pref failed", name, e);
  }
}

export function readUpdateSettings() {
  return normalizeUpdateSettings(readJsonPref(UPDATE_PREF));
}

export function saveUpdateSettings(raw) {
  const normalized = normalizeUpdateSettings(raw);
  writeJsonPref(UPDATE_PREF, normalized);
  notifyListeners();
  return normalized;
}

function readState() {
  const raw = readJsonPref(UPDATE_STATE_PREF);
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    lastCheckAt: Number(src.lastCheckAt) || 0,
    latestVersion: typeof src.latestVersion === "string" ? src.latestVersion : "",
    lastError: typeof src.lastError === "string" ? src.lastError : "",
    dismissedVersion: typeof src.dismissedVersion === "string" ? src.dismissedVersion : "",
  };
}

function writeState(patch) {
  const next = { ...readState(), ...patch };
  writeJsonPref(UPDATE_STATE_PREF, next);
  return next;
}

async function readTextIfExists(path) {
  try {
    if (await IOUtils.exists(path)) {
      return await IOUtils.readUTF8(path);
    }
  } catch (_) {}
  return "";
}

/** Read the installed Flarefox version from profile/chrome/VERSION or flarefox-install-token. */
export async function readCurrentVersion(force = false) {
  if (cachedCurrentVersion && !force) return cachedCurrentVersion;
  if (versionLoadPromise && !force) return versionLoadPromise;
  versionLoadPromise = (async () => {
    try {
      const chromeDir = PathUtils.join(PathUtils.profileDir, "chrome");
      const [verText, tokenText] = await Promise.all([
        readTextIfExists(PathUtils.join(chromeDir, "VERSION")),
        readTextIfExists(PathUtils.join(chromeDir, "flarefox-install-token")),
      ]);
      const parsed = parseInstalledVersion(verText, tokenText, FALLBACK_VERSION);
      const changed = parsed && parsed !== cachedCurrentVersion;
      cachedCurrentVersion = parsed || FALLBACK_VERSION;
      if (changed) notifyListeners();
      return cachedCurrentVersion;
    } catch (_) {
      cachedCurrentVersion = cachedCurrentVersion || FALLBACK_VERSION;
      return cachedCurrentVersion;
    } finally {
      versionLoadPromise = null;
    }
  })();
  return versionLoadPromise;
}

export function getPlatform() {
  try {
    return normalizePlatform(Services.appinfo.OS);
  } catch (_) {
    return "linux";
  }
}

/** Return the full snapshot used by the banner, sidebar badge, and settings page. */
export function getStatus() {
  const settings = readUpdateSettings();
  const state = readState();
  const currentVersion = cachedCurrentVersion || FALLBACK_VERSION;
  const latestVersion = state.latestVersion || "";
  const hasNewer = isNewerVersion(latestVersion, currentVersion);
  const updateAvailable = hasAvailableUpdate({
    currentVersion,
    latestVersion,
    dismissedVersion: state.dismissedVersion,
  });
  const platform = getPlatform();
  return {
    settings,
    currentVersion,
    latestVersion,
    hasNewer,
    updateAvailable,
    dismissedVersion: state.dismissedVersion,
    bannerHidden: !updateAvailable || sessionHiddenVersions.has(latestVersion),
    lastCheckAt: state.lastCheckAt,
    lastError: state.lastError,
    checking: isChecking,
    platform,
    repoUrl: buildRepoUrl(UPDATE_REPO),
    releaseUrl: hasNewer ? buildReleaseUrl(UPDATE_REPO, latestVersion) : buildRepoUrl(UPDATE_REPO),
    manualCommand: getManualUpdateCommand(platform, { repo: UPDATE_REPO, branch: UPDATE_BRANCH }),
  };
}

export function subscribe(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notifyListeners() {
  const snapshot = getStatus();
  for (const fn of Array.from(listeners)) {
    try {
      fn(snapshot);
    } catch (e) {
      console.error("[FlarefoxUpdater] listener error", e);
    }
  }
}

export function dismissVersion(version) {
  const v = typeof version === "string" && version ? version : readState().latestVersion;
  if (!v) return getStatus();
  writeState({ dismissedVersion: v });
  sessionHiddenVersions.add(v);
  notifyListeners();
  return getStatus();
}

export function clearDismissed() {
  writeState({ dismissedVersion: "" });
  sessionHiddenVersions.clear();
  notifyListeners();
  return getStatus();
}

export function hideBannerForSession(version) {
  const v = typeof version === "string" && version ? version : readState().latestVersion;
  if (v) sessionHiddenVersions.add(v);
  notifyListeners();
}

/** Fetch remote VERSION file from GitHub and update local state. */
export async function checkNow({ manual = false, versionUrl = "" } = {}) {
  if (checkingPromise) return checkingPromise;
  checkingPromise = (async () => {
    isChecking = true;
    notifyListeners();
    try {
      const currentVersion = await readCurrentVersion();
      const url = versionUrl || buildRemoteVersionUrl(UPDATE_REPO, UPDATE_BRANCH);
      const controller = new AbortController();
      const timer = lazy.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      let text = "";
      try {
        const resp = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        text = await resp.text();
      } finally {
        lazy.clearTimeout(timer);
      }

      const firstLine = String(text || "").split(/\r?\n/)[0];
      const parsed = parseVersion(firstLine);
      if (!parsed) {
        throw new Error("Invalid remote version format");
      }

      const prev = readState();
      const patch = {
        lastCheckAt: Date.now(),
        latestVersion: parsed.raw,
        lastError: "",
      };
      // If a brand-new version is found, clear session hide (and clear old dismiss if manual).
      if (parsed.raw !== prev.latestVersion) {
        sessionHiddenVersions.delete(parsed.raw);
      }
      if (manual && isNewerVersion(parsed.raw, currentVersion)) {
        sessionHiddenVersions.delete(parsed.raw);
        if (prev.dismissedVersion === parsed.raw) {
          patch.dismissedVersion = "";
        }
      }
      writeState(patch);
    } catch (e) {
      const msg = e?.name === "AbortError" ? "Timeout" : String(e?.message || e);
      writeState({ lastError: msg });
      if (manual) {
        console.warn("[FlarefoxUpdater] manual check failed:", msg);
      }
    } finally {
      isChecking = false;
      checkingPromise = null;
      notifyListeners();
    }
    return getStatus();
  })();
  return checkingPromise;
}

export async function checkIfDue() {
  const settings = readUpdateSettings();
  const state = readState();
  const due = isCheckDue({
    enabled: settings.enabled,
    lastCheckAt: state.lastCheckAt,
    intervalMs: intervalToMs(settings),
    now: Date.now(),
  });
  if (!due) return getStatus();
  return checkNow({ manual: false });
}

/** Initialize the process-level update checker once. */
export function init() {
  if (initialized) return;
  initialized = true;
  readCurrentVersion().catch(() => {});

  prefObserver = {
    observe(_subject, _topic, data) {
      if (data === UPDATE_PREF || data === UPDATE_STATE_PREF) {
        notifyListeners();
      }
    },
  };
  try {
    Services.prefs.addObserver(UPDATE_PREF, prefObserver);
    Services.prefs.addObserver(UPDATE_STATE_PREF, prefObserver);
  } catch (e) {
    console.error("[FlarefoxUpdater] addObserver failed", e);
  }

  startupTimer = lazy.setTimeout(() => {
    startupTimer = null;
    checkIfDue().catch(() => {});
  }, STARTUP_DELAY_MS);

  pollTimer = lazy.setInterval(() => {
    checkIfDue().catch(() => {});
  }, POLL_INTERVAL_MS);

  quitObserver = {
    observe() {
      if (startupTimer) lazy.clearTimeout(startupTimer);
      if (pollTimer) lazy.clearInterval(pollTimer);
      startupTimer = null;
      pollTimer = null;
      try {
        Services.prefs.removeObserver(UPDATE_PREF, prefObserver);
        Services.prefs.removeObserver(UPDATE_STATE_PREF, prefObserver);
        Services.obs.removeObserver(quitObserver, "quit-application");
      } catch (_) {}
    },
  };
  try {
    Services.obs.addObserver(quitObserver, "quit-application");
  } catch (_) {}
}

// ---------------------------------------------------------------------------
// Cross-platform terminal updater (Route A)
// ---------------------------------------------------------------------------

function makeNsIFile(path) {
  const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  f.initWithPath(path);
  return f;
}

function findExecutableInPath(name) {
  const envPath = Services.env?.get("PATH") || "";
  const dirs = envPath.split(":").filter(Boolean);
  for (const fallbackDir of ["/usr/bin", "/usr/local/bin", "/bin"]) {
    if (!dirs.includes(fallbackDir)) dirs.push(fallbackDir);
  }
  for (const dir of dirs) {
    try {
      const f = makeNsIFile(PathUtils.join(dir, name));
      if (f.exists() && f.isExecutable()) return f;
    } catch (_) {}
  }
  return null;
}

function spawnDetached(execFile, args) {
  const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
  proc.init(execFile);
  proc.run(false, args, args.length);
}

/**
 * Generate a temporary OS wrapper script and launch the system terminal to run
 * the official Flarefox install script.
 * Pass `{ dryRun: true }` in tests to create & validate the script without spawning a terminal.
 */
export async function runUpdate({ dryRun = false } = {}) {
  const platform = getPlatform();
  const isZh = isZhLocale();
  const profileDir = PathUtils.profileDir;
  let greDir = "";
  try {
    greDir = Services.dirsvc.get("GreD", Ci.nsIFile).path;
  } catch (_) {}

  const manualCommand = getManualUpdateCommand(platform, { repo: UPDATE_REPO, branch: UPDATE_BRANCH });
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    if (platform === "mac") {
      const scriptPath = PathUtils.join(PathUtils.tempDir, `flarefox-update-${stamp}.command`);
      const content = buildPosixUpdateScript({
        repo: UPDATE_REPO,
        branch: UPDATE_BRANCH,
        profileDir,
        firefoxApp: deriveMacFirefoxApp(greDir),
        isZh,
        platform: "mac",
      });
      await IOUtils.writeUTF8(scriptPath, content);
      await IOUtils.setPermissions(scriptPath, 0o700);
      if (dryRun) return { ok: true, dryRun: true, platform, scriptPath, command: manualCommand };

      const openFile = makeNsIFile("/usr/bin/open");
      if (!openFile.exists()) throw new Error("/usr/bin/open not found");
      try {
        spawnDetached(openFile, ["-a", "Terminal", scriptPath]);
      } catch (_) {
        spawnDetached(openFile, [scriptPath]);
      }
      return { ok: true, platform, scriptPath, command: manualCommand };
    }

    if (platform === "win") {
      const scriptPath = PathUtils.join(PathUtils.tempDir, `flarefox-update-${stamp}.ps1`);
      const content = buildWindowsUpdateScript({
        repo: UPDATE_REPO,
        branch: UPDATE_BRANCH,
        profileDir,
        firefoxRoot: greDir,
        isZh,
      });
      await IOUtils.writeUTF8(scriptPath, content);
      if (dryRun) return { ok: true, dryRun: true, platform, scriptPath, command: manualCommand };

      const comspec = Services.env?.get("COMSPEC") || "C:\\Windows\\System32\\cmd.exe";
      const cmdFile = makeNsIFile(comspec);
      if (!cmdFile.exists()) throw new Error("cmd.exe not found");
      const psArgs = [
        "/c",
        "start",
        "Flarefox Update",
        "powershell.exe",
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        scriptPath,
      ];
      spawnDetached(cmdFile, psArgs);
      return { ok: true, platform, scriptPath, command: manualCommand };
    }

    // Linux
    const scriptPath = PathUtils.join(PathUtils.tempDir, `flarefox-update-${stamp}.sh`);
    const content = buildPosixUpdateScript({
      repo: UPDATE_REPO,
      branch: UPDATE_BRANCH,
      profileDir,
      firefoxRoot: greDir,
      isZh,
      platform: "linux",
    });
    await IOUtils.writeUTF8(scriptPath, content);
    await IOUtils.setPermissions(scriptPath, 0o700);
    if (dryRun) return { ok: true, dryRun: true, platform, scriptPath, command: manualCommand };

    for (const [bin, mkArgs] of LINUX_TERMINALS) {
      const execFile = findExecutableInPath(bin);
      if (!execFile) continue;
      spawnDetached(execFile, mkArgs(scriptPath));
      return { ok: true, platform, terminal: bin, scriptPath, command: manualCommand };
    }
    try {
      await IOUtils.remove(scriptPath, { ignoreAbsent: true });
    } catch (_) {}
    return {
      ok: false,
      platform,
      error: isZh ? "未找到可用的终端程序，请手动复制以下命令运行。" : "No terminal emulator found. Copy and run the command manually.",
      command: manualCommand,
    };
  } catch (e) {
    console.error("[FlarefoxUpdater] runUpdate failed", e);
    return {
      ok: false,
      platform,
      error: String(e?.message || e),
      command: manualCommand,
    };
  }
}

export function copyManualCommand() {
  const cmd = getManualUpdateCommand(getPlatform(), { repo: UPDATE_REPO, branch: UPDATE_BRANCH });
  try {
    const helper = Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper);
    helper.copyString(cmd);
    return { ok: true, command: cmd };
  } catch (e) {
    return { ok: false, error: String(e?.message || e), command: cmd };
  }
}

// ---------------------------------------------------------------------------
// Per-window prominent update banner
// ---------------------------------------------------------------------------

function bannerStrings(isZh) {
  return isZh
    ? {
        found: (cur, next) => `Flarefox 发现新版本：v${cur} → v${next}`,
        viewGithub: "查看 GitHub ↗",
        updateNow: "立即更新",
        skipVersion: "跳过此版本",
        laterTip: "稍后提醒",
        confirmMsg: (next) =>
          `准备更新到 v${next}：将打开系统终端运行官方更新脚本，并短暂重启 Firefox（标签页与会话会自动保存）。`,
        confirmRun: "确认更新",
        copyCmd: "复制命令",
        copied: "已复制命令",
        cancel: "取消",
        launched: "已打开系统终端开始更新，请在终端窗口中查看进度…",
        launchFailed: (err) => `无法自动打开终端（${err}），请复制更新命令手动运行：`,
      }
    : {
        found: (cur, next) => `Flarefox update available: v${cur} → v${next}`,
        viewGithub: "View on GitHub ↗",
        updateNow: "Update now",
        skipVersion: "Skip this version",
        laterTip: "Remind me later",
        confirmMsg: (next) =>
          `Ready to update to v${next}: this opens your terminal to run the official installer and briefly restarts Firefox (your session is saved).`,
        confirmRun: "Start update",
        copyCmd: "Copy command",
        copied: "Command copied",
        cancel: "Cancel",
        launched: "Terminal opened to run the updater. Check the terminal window for progress…",
        launchFailed: (err) => `Could not launch terminal (${err}). Copy and run the update command manually:`,
      };
}

function ensureBannerStyle(doc) {
  if (doc.getElementById(BANNER_STYLE_ID)) return;
  const style = doc.createElementNS(HTML_NS, "style");
  style.id = BANNER_STYLE_ID;
  style.textContent = `
    #${BANNER_ID} {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 14px;
      min-height: 40px;
      box-sizing: border-box;
      background: color-mix(in srgb, var(--flarefox-accent, #0a84ff) 16%, var(--ff-sidebar-bg, #1c1b22));
      color: var(--ff-tab-fg, #fbfbfe);
      border-bottom: 1px solid color-mix(in srgb, var(--flarefox-accent, #0a84ff) 42%, transparent);
      font-size: 13px;
      line-height: 1.4;
      z-index: 20;
      flex: 0 0 auto;
    }
    #${BANNER_ID}[hidden] {
      display: none !important;
    }
    #${BANNER_ID} .ffx-upd-icon {
      width: 18px;
      height: 18px;
      flex: 0 0 auto;
    }
    #${BANNER_ID} .ffx-upd-text {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      flex: 1 1 auto;
      min-width: 0;
    }
    #${BANNER_ID} .ffx-upd-title {
      font-weight: 600;
    }
    #${BANNER_ID} .ffx-upd-link {
      color: var(--flarefox-accent, #4aa3ff);
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
      background: none;
      border: 0;
      padding: 0;
      font: inherit;
    }
    #${BANNER_ID} .ffx-upd-link:hover {
      opacity: 0.85;
    }
    #${BANNER_ID} .ffx-upd-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex: 0 0 auto;
    }
    #${BANNER_ID} .ffx-upd-btn {
      appearance: none;
      border: 1px solid color-mix(in srgb, var(--ff-tab-fg, #fff) 22%, transparent);
      background: color-mix(in srgb, var(--ff-tab-fg, #fff) 8%, transparent);
      color: inherit;
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      line-height: 1.3;
    }
    #${BANNER_ID} .ffx-upd-btn:hover {
      background: var(--flarefox-hover, color-mix(in srgb, var(--ff-tab-fg, #fff) 16%, transparent));
    }
    #${BANNER_ID} .ffx-upd-btn.primary {
      background: var(--flarefox-accent, #0a84ff);
      border-color: transparent;
      color: var(--flarefox-accent-text, #ffffff);
      font-weight: 600;
    }
    #${BANNER_ID} .ffx-upd-btn.primary:hover {
      filter: brightness(1.08);
    }
    #${BANNER_ID} .ffx-upd-close {
      appearance: none;
      border: 0;
      background: transparent;
      color: inherit;
      opacity: 0.72;
      font-size: 16px;
      line-height: 1;
      padding: 2px 6px;
      border-radius: 5px;
      cursor: pointer;
    }
    #${BANNER_ID} .ffx-upd-close:hover {
      opacity: 1;
      background: color-mix(in srgb, var(--ff-tab-fg, #fff) 12%, transparent);
    }
    #${BANNER_ID} .ffx-upd-cmd {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      padding: 2px 6px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--ff-tab-fg, #fff) 10%, transparent);
      max-width: 420px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      user-select: all;
    }
  `;
  (doc.head || doc.documentElement).appendChild(style);
}

/** Attach the update banner to a browser window. */
export function attachWindow(win) {
  if (!win || win.__flarefoxUpdaterAttached) return;
  win.__flarefoxUpdaterAttached = true;

  const doc = win.document;
  const isZh = isZhLocale();
  const S = bannerStrings(isZh);
  let mode = "notice"; // "notice" | "confirm" | "launched" | "error"
  let errorDetail = "";
  let copiedHint = false;

  function ensureBannerEl() {
    let el = doc.getElementById(BANNER_ID);
    if (el) return el;
    const host = doc.getElementById("tabbrowser-tabbox");
    if (!host) return null;
    ensureBannerStyle(doc);
    el = doc.createElementNS(HTML_NS, "div");
    el.id = BANNER_ID;
    el.setAttribute("role", "status");
    el.hidden = true;
    host.prepend(el);
    return el;
  }

  function openLink(url) {
    try {
      if (typeof win.openTrustedLinkIn === "function") {
        win.openTrustedLinkIn(url, "tab");
        return;
      }
      if (win.gBrowser?.addTrustedTab) {
        win.gBrowser.selectedTab = win.gBrowser.addTrustedTab(url);
      }
    } catch (e) {
      console.error("[FlarefoxUpdater] openLink failed", e);
    }
  }

  function render(status = getStatus()) {
    const el = ensureBannerEl();
    if (!el) return;
    if (status.bannerHidden && mode !== "launched" && mode !== "error") {
      el.hidden = true;
      mode = "notice";
      return;
    }
    el.hidden = false;
    el.replaceChildren();

    const icon = doc.createElementNS(HTML_NS, "img");
    icon.className = "ffx-upd-icon";
    icon.src = "chrome://flarefox/content/icons/flarefox.svg";
    icon.alt = "";

    const textWrap = doc.createElementNS(HTML_NS, "div");
    textWrap.className = "ffx-upd-text";

    const actions = doc.createElementNS(HTML_NS, "div");
    actions.className = "ffx-upd-actions";

    const addBtn = (label, onClick, cls = "") => {
      const b = doc.createElementNS(HTML_NS, "button");
      b.type = "button";
      b.className = cls ? `ffx-upd-btn ${cls}` : "ffx-upd-btn";
      b.textContent = label;
      b.addEventListener("click", onClick);
      actions.appendChild(b);
      return b;
    };

    if (mode === "confirm") {
      const msg = doc.createElementNS(HTML_NS, "span");
      msg.className = "ffx-upd-title";
      msg.textContent = S.confirmMsg(status.latestVersion);
      textWrap.appendChild(msg);

      addBtn(
        S.confirmRun,
        async () => {
          const res = await runUpdate();
          if (res.ok) {
            mode = "launched";
            errorDetail = "";
          } else {
            mode = "error";
            errorDetail = res.error || "Unknown error";
          }
          render();
        },
        "primary"
      );
      addBtn(copiedHint ? S.copied : S.copyCmd, () => {
        copyManualCommand();
        copiedHint = true;
        render();
        win.setTimeout(() => {
          copiedHint = false;
          render();
        }, 2500);
      });
      addBtn(S.cancel, () => {
        mode = "notice";
        render();
      });
    } else if (mode === "launched") {
      const msg = doc.createElementNS(HTML_NS, "span");
      msg.className = "ffx-upd-title";
      msg.textContent = S.launched;
      textWrap.appendChild(msg);
    } else if (mode === "error") {
      const msg = doc.createElementNS(HTML_NS, "span");
      msg.className = "ffx-upd-title";
      msg.textContent = S.launchFailed(errorDetail);
      const code = doc.createElementNS(HTML_NS, "code");
      code.className = "ffx-upd-cmd";
      code.textContent = status.manualCommand;
      textWrap.append(msg, code);

      addBtn(
        copiedHint ? S.copied : S.copyCmd,
        () => {
          copyManualCommand();
          copiedHint = true;
          render();
          win.setTimeout(() => {
            copiedHint = false;
            render();
          }, 2500);
        },
        "primary"
      );
      addBtn(S.cancel, () => {
        mode = "notice";
        render();
      });
    } else {
      const title = doc.createElementNS(HTML_NS, "span");
      title.className = "ffx-upd-title";
      title.textContent = S.found(status.currentVersion, status.latestVersion);

      const link = doc.createElementNS(HTML_NS, "button");
      link.type = "button";
      link.className = "ffx-upd-link";
      link.textContent = S.viewGithub;
      link.title = status.releaseUrl;
      link.addEventListener("click", () => openLink(status.releaseUrl));

      textWrap.append(title, link);

      addBtn(
        S.updateNow,
        () => {
          mode = "confirm";
          render();
        },
        "primary"
      );
      addBtn(S.skipVersion, () => {
        mode = "notice";
        dismissVersion(status.latestVersion);
      });
    }

    const closeBtn = doc.createElementNS(HTML_NS, "button");
    closeBtn.type = "button";
    closeBtn.className = "ffx-upd-close";
    closeBtn.textContent = "×";
    closeBtn.title = S.laterTip;
    closeBtn.setAttribute("aria-label", S.laterTip);
    closeBtn.addEventListener("click", () => {
      mode = "notice";
      hideBannerForSession(status.latestVersion);
    });

    el.append(icon, textWrap, actions, closeBtn);
  }

  const unsub = subscribe((st) => {
    try {
      render(st);
    } catch (_) {}
  });
  render();

  win.addEventListener(
    "unload",
    () => {
      unsub();
      try {
        doc.getElementById(BANNER_ID)?.remove();
      } catch (_) {}
    },
    { once: true }
  );
}
