#!/usr/bin/env bash
# Flarefox installer for macOS and Linux.
#
#   curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash
#
# Fully unattended: detects Firefox and its profile (creating one if Firefox was
# never started), refuses to install while Sidebery is installed, warns about
# other extensions that overlap with Flarefox, closes Firefox gracefully, backs up
# everything it replaces, installs, and starts Firefox again.
#
# Options:  --check            only detect and report, change nothing
#           --uninstall        remove Flarefox completely, Firefox back to stock
#                              (curl ... | bash -s -- --uninstall)
#           --keep-settings    with --uninstall: keep flarefox.* settings for a reinstall
# Env:      FLAREFOX_PROFILE, FLAREFOX_REPO, FLAREFOX_REF,
#           FLAREFOX_FIREFOX_APP (macOS), FLAREFOX_FIREFOX_ROOT (Linux)
set -euo pipefail

FLAREFOX_REPO="${FLAREFOX_REPO:-sanhua1/flarefox}"
FLAREFOX_REF="${FLAREFOX_REF:-main}"
SIDEBERY_ID="{3c078156-979c-498b-8990-85f7987dd929}"
CHECK_ONLY=0
UNINSTALL=0
KEEP_SETTINGS=0
TMP_ROOT=""

for arg in "$@"; do
  case "$arg" in
    --check) CHECK_ONLY=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --keep-settings) KEEP_SETTINGS=1 ;;
    -y|--yes) ;; # kept for compatibility; the installer never asks questions
    -h|--help) printf 'Usage: %s [--check | --uninstall [--keep-settings]]\n' "$0"; exit 0 ;;
    *) printf 'Unknown option: %s\n' "$arg" >&2; exit 2 ;;
  esac
done

OS="$(uname -s)"
case "$OS" in
  Darwin|Linux) ;;
  *) printf '[flarefox] Unsupported system: %s (use install.ps1 on Windows)\n' "$OS" >&2; exit 1 ;;
esac

# ---------------------------------------------------------------- messages
ZH=0
if [[ "$OS" = Darwin ]]; then
  defaults read -g AppleLanguages 2>/dev/null | grep -q '"zh' && ZH=1
fi
case "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}" in zh*) ZH=1 ;; esac

# m "english" "中文"
m() { if [[ "$ZH" -eq 1 ]]; then printf '%s' "$2"; else printf '%s' "$1"; fi; }
log() { printf '[flarefox] %s\n' "$*"; }
if [[ -t 2 ]]; then C_Y=$'\033[33m' C_R=$'\033[31m' C_0=$'\033[0m'; else C_Y="" C_R="" C_0=""; fi
warn() { printf '[flarefox] %s%s%s\n' "$C_Y" "$*" "$C_0" >&2; }
die() { printf '[flarefox] %s%s%s\n' "$C_R" "$*" "$C_0" >&2; exit 1; }

cleanup() { [[ -n "$TMP_ROOT" && -d "$TMP_ROOT" ]] && rm -rf -- "$TMP_ROOT"; return 0; }
trap cleanup EXIT

command -v curl >/dev/null 2>&1 || die "$(m 'curl is required.' '需要 curl。')"
command -v tar >/dev/null 2>&1 || die "$(m 'tar is required.' '需要 tar。')"

# ---------------------------------------------------------------- Firefox
if [[ "$OS" = Darwin ]]; then
  PROFILES_BASE="$HOME/Library/Application Support/Firefox"
  PROFILE_GLOB_DIR="$PROFILES_BASE/Profiles"
else
  PROFILES_BASE="$HOME/.mozilla/firefox"
  PROFILE_GLOB_DIR="$PROFILES_BASE"
fi

find_firefox() { # sets FIREFOX_APP (macOS), FIREFOX_ROOT, FIREFOX_BIN
  local app root cmd resolved
  if [[ "$OS" = Darwin ]]; then
    for app in "${FLAREFOX_FIREFOX_APP:-}" "/Applications/Firefox.app" "$HOME/Applications/Firefox.app"; do
      [[ -n "$app" && -x "$app/Contents/MacOS/firefox" ]] || continue
      FIREFOX_APP="$app"
      FIREFOX_ROOT="$app/Contents/Resources"
      FIREFOX_BIN="$app/Contents/MacOS/firefox"
      return 0
    done
    return 1
  fi
  if [[ -n "${FLAREFOX_FIREFOX_ROOT:-}" ]]; then
    [[ -x "$FLAREFOX_FIREFOX_ROOT/firefox" ]] || die "FLAREFOX_FIREFOX_ROOT: no firefox binary in $FLAREFOX_FIREFOX_ROOT"
    FIREFOX_ROOT="$FLAREFOX_FIREFOX_ROOT"; FIREFOX_BIN="$FIREFOX_ROOT/firefox"; return 0
  fi
  cmd=$(command -v firefox 2>/dev/null || command -v firefox-esr 2>/dev/null || true)
  [[ -n "$cmd" ]] || return 1
  resolved=$(readlink -f "$cmd" 2>/dev/null || printf '%s' "$cmd")
  case "$resolved" in
    /snap/*|*/flatpak/*)
      die "$(m 'Snap/Flatpak Firefox is sandboxed and cannot load Flarefox. Install Firefox from mozilla.org (tarball) or a native package.' \
               'Snap / Flatpak 版 Firefox 是沙盒，无法加载 Flarefox。请改装 mozilla.org 官方压缩包或发行版原生包。')" ;;
  esac
  for root in "$(dirname "$resolved")" /usr/lib/firefox /usr/lib/firefox-esr /usr/lib64/firefox /opt/firefox; do
    for bin in "$root/firefox" "$root/firefox-esr"; do
      if [[ -x "$bin" && -d "$root/defaults/pref" ]]; then
        FIREFOX_ROOT="$root"; FIREFOX_BIN="$bin"; return 0
      fi
    done
  done
  return 1
}

firefox_running() {
  if [[ "$OS" = Darwin ]]; then
    pgrep -f "$FIREFOX_BIN" >/dev/null 2>&1
  else
    pgrep -u "$(id -u)" -x 'firefox|firefox-bin|firefox-esr' >/dev/null 2>&1
  fi
}

start_firefox() {
  if [[ "$OS" = Darwin ]]; then
    open "$FIREFOX_APP" "$@"
  else
    nohup "$FIREFOX_BIN" "$@" >/dev/null 2>&1 &
  fi
}

# Graceful quit only (session is saved); never force-kill a user's browser.
quit_firefox() {
  firefox_running || return 0
  log "$(m 'Closing Firefox (normal quit, your session is saved)...' '正在关闭 Firefox（正常退出，会话会被保存）...')"
  if [[ "$OS" = Darwin ]]; then
    osascript -e "tell application \"$FIREFOX_APP\" to quit" >/dev/null 2>&1 || true
  else
    pkill -TERM -u "$(id -u)" -x 'firefox|firefox-bin|firefox-esr' 2>/dev/null || true
  fi
  for _ in $(seq 1 120); do
    firefox_running || { sleep 1; return 0; }
    sleep 0.25
  done
  die "$(m 'Firefox did not close (maybe a "close tabs?" dialog is open). Close it yourself and run the installer again.' \
           'Firefox 没有退出（可能弹出了“确定关闭标签页？”之类的对话框）。请手动关闭 Firefox 后重新运行安装。')"
}

# ---------------------------------------------------------------- profile
ini_default_profile() {
  local rel=""
  if [[ -f "$PROFILES_BASE/installs.ini" ]]; then
    rel=$(awk -F= '$1 == "Default" { print substr($0, index($0, "=") + 1); exit }' "$PROFILES_BASE/installs.ini")
  fi
  if [[ -z "$rel" && -f "$PROFILES_BASE/profiles.ini" ]]; then
    rel=$(awk -F= '
      /^\[/ { if (def == "1" && path != "") { print path; exit } path=""; def=""; next }
      $1 == "Path" { path=substr($0, index($0, "=") + 1) }
      $1 == "Default" { def=substr($0, index($0, "=") + 1) }
      END { if (def == "1" && path != "") print path }
    ' "$PROFILES_BASE/profiles.ini")
  fi
  [[ -n "$rel" ]] || return 1
  [[ "$rel" = /* ]] || rel="$PROFILES_BASE/$rel"
  [[ -d "$rel" ]] && printf '%s\n' "$rel"
}

# macOS keeps .parentlock on disk after exit; it is only "in use" while a process holds it open.
# Linux has a "lock" symlink that exists only while the profile is running.
profile_in_use() {
  if [[ "$OS" = Darwin ]]; then
    [[ -e "$1/.parentlock" ]] && lsof -t "$1/.parentlock" >/dev/null 2>&1
  else
    [[ -L "$1/lock" ]]
  fi
}

resolve_profile() {
  local p active=()
  if [[ -n "${FLAREFOX_PROFILE:-}" ]]; then
    [[ -d "$FLAREFOX_PROFILE" ]] || die "FLAREFOX_PROFILE does not exist: $FLAREFOX_PROFILE"
    printf '%s\n' "$FLAREFOX_PROFILE"; return 0
  fi
  [[ -f "$PROFILES_BASE/profiles.ini" ]] || return 1
  # Prefer the profile Firefox is using right now (it may not be the default one).
  if firefox_running; then
    for p in "$PROFILE_GLOB_DIR"/*/; do
      p="${p%/}"
      profile_in_use "$p" && active+=("$p")
    done
    if [[ ${#active[@]} -eq 1 ]]; then printf '%s\n' "${active[0]}"; return 0; fi
    if [[ ${#active[@]} -gt 1 ]]; then
      die "$(m 'Several Firefox profiles are running. Close the extra ones, or set FLAREFOX_PROFILE=/path/to/profile.' \
               '同时运行着多个 Firefox 配置文件。请关掉多余的，或设置 FLAREFOX_PROFILE=配置文件路径。')"
    fi
  fi
  ini_default_profile && return 0
  p=$(ls -td "$PROFILE_GLOB_DIR"/*/ 2>/dev/null | head -n 1 || true)
  [[ -n "$p" && -d "$p" ]] || return 1
  printf '%s\n' "${p%/}"
}

# Firefox was installed but never started: start it once in the background so
# it creates its default profile, then stop it.
create_profile() {
  log "$(m 'No Firefox profile yet; creating one (Firefox runs briefly in the background)...' \
           '还没有 Firefox 配置文件，正在后台启动一次 Firefox 来创建...')"
  "$FIREFOX_BIN" --headless --no-remote about:blank >/dev/null 2>&1 &
  local pid=$! p=""
  for _ in $(seq 1 120); do
    p=$(ini_default_profile 2>/dev/null || true)
    [[ -n "$p" && -f "$p/prefs.js" ]] && break
    sleep 0.5
  done
  sleep 2
  kill -TERM "$pid" 2>/dev/null || true
  for _ in $(seq 1 40); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
  kill -0 "$pid" 2>/dev/null && kill -KILL "$pid" 2>/dev/null || true # headless, brand-new profile only
  [[ -n "$p" ]] || die "$(m 'Could not create a Firefox profile. Start Firefox once, close it, and run the installer again.' \
                            '无法自动创建 Firefox 配置文件。请先手动打开一次 Firefox 再关闭，然后重新运行安装。')"
}

# ---------------------------------------------------------------- extensions
# Prints "id<TAB>active<TAB>type<TAB>location<TAB>name" for every add-on in extensions.json.
list_addons() {
  local manifest="$1/extensions.json"
  [[ -f "$manifest" ]] || return 0
  if [[ "$OS" = Darwin ]]; then
    osascript -l JavaScript - "$manifest" <<'JXA' 2>/dev/null
ObjC.import('Foundation');
function run(argv) {
  const s = $.NSString.stringWithContentsOfFileEncodingError(argv[0], $.NSUTF8StringEncoding, null);
  if (s.isNil()) return '';
  const clean = (v) => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ');
  return (JSON.parse(s.js).addons || []).map((a) => [a.id, a.active ? 1 : 0, a.type, a.location,
    (a.defaultLocale && a.defaultLocale.name) || ''].map(clean).join('\t')).join('\n');
}
JXA
  elif command -v python3 >/dev/null 2>&1; then
    python3 -I -c '
import json, sys
c = lambda v: " ".join(str("" if v is None else v).split())
for a in json.load(open(sys.argv[1], encoding="utf-8")).get("addons", []):
    print("\t".join(map(c, [a.get("id"), 1 if a.get("active") else 0, a.get("type"),
                              a.get("location"), (a.get("defaultLocale") or {}).get("name")])))
' "$manifest" 2>/dev/null
  else
    return 3
  fi
}

sidebery_present() {
  [[ -f "$1/extensions/$SIDEBERY_ID.xpi" || -d "$1/extensions/$SIDEBERY_ID" ]] && return 0
  [[ -f "$1/extensions.json" ]] && grep -Fq "\"id\":\"$SIDEBERY_ID\"" "$1/extensions.json"
}

check_extensions() {
  local profile="$1" addons rc=0 id active type location name lname cat count=0
  if sidebery_present "$profile"; then
    warn "$(m 'Sidebery is installed. Flarefox has its own tree-tabs sidebar and cannot be installed alongside Sidebery.' \
              '检测到已安装 Sidebery。Flarefox 自带原生树形标签侧栏，不能与 Sidebery 同时安装。')"
    warn "$(m 'Uninstall it first: Firefox menu > Add-ons and themes (about:addons) > Sidebery > Remove. Then run the installer again.' \
              '请先手动卸载：Firefox 菜单 > 扩展和主题（about:addons）> Sidebery > 移除，然后重新运行安装。')"
    if [[ "$CHECK_ONLY" -ne 1 ]]; then start_firefox about:addons >/dev/null 2>&1 || true; fi
    die "$(m 'Installation stopped: Sidebery must be removed first.' '安装已中止：必须先卸载 Sidebery。')"
  fi

  addons=$(list_addons "$profile") || rc=$?
  if [[ "$rc" -eq 3 ]]; then
    log "$(m 'python3 not found; skipped the extension conflict scan.' '未找到 python3，跳过扩展冲突扫描。')"
    return 0
  fi
  while IFS=$'\t' read -r id active type location name; do
    [[ -n "$id" && "$active" = 1 && "$type" = extension ]] || continue
    case "$location" in app-builtin|app-system-*) continue ;; esac
    lname=$(printf '%s %s' "$name" "$id" | tr '[:upper:]' '[:lower:]')
    cat=""
    case "$id" in
      "{c2c003ee-bd69-42a2-b0e9-6f34222cb046}") cat=discard ;;              # Auto Tab Discard
      treestyletab@piro.sakura.ne.jp|tabcenter-reborn@ariasuni) cat=tabs ;; # Tree Style Tab, Tab Center Reborn
    esac
    if [[ -z "$cat" ]]; then
      if printf '%s' "$lname" | grep -Eq 'discard|suspend|hibernat|unload|tab ?sleep|sleep ?tab|snooze|休眠|冻结|挂起|释放'; then cat=discard
      elif printf '%s' "$lname" | grep -Eq 'tree ?style|tree ?tabs?|vertical ?tabs?|tab ?center|side ?tabs?|sidebar ?tabs?|树状|树形|竖向标签|垂直标签'; then cat=tabs
      elif printf '%s' "$lname" | grep -Eq 'history|历史'; then cat=history
      fi
    fi
    [[ -n "$cat" ]] || continue
    count=$((count + 1))
    case "$cat" in
      discard) warn "$(m "Possible conflict: \"$name\" also unloads/suspends tabs. Flarefox has built-in auto-discard; keep only one of them (Flarefox Settings > Tab discard can turn ours off)." \
                         "可能冲突：「${name}」也会休眠 / 卸载标签页。Flarefox 自带自动休眠，建议二选一（可在 Flarefox 设置 > 标签休眠 中关闭自带功能）。")" ;;
      tabs)    warn "$(m "Possible conflict: \"$name\" is another tab sidebar. It duplicates the Flarefox tree-tabs sidebar and may fight over the sidebar." \
                         "可能冲突：「${name}」是另一个标签侧栏，与 Flarefox 原生树形侧栏功能重复，可能抢占侧栏。")" ;;
      history) warn "$(m "Possible conflict: \"$name\" may also take over history (Ctrl+H). Flarefox Settings > History lets you turn our takeover off." \
                         "可能冲突：「${name}」可能也会接管历史记录（Ctrl+H）。可在 Flarefox 设置 > 历史记录 中关闭 Flarefox 的接管。")" ;;
    esac
  done <<< "$addons"
  if [[ "$count" -gt 0 ]]; then
    warn "$(m 'These are warnings only; installation continues.' '以上仅为提示，安装会继续。')"
  else
    log "$(m 'Extensions: no conflicts found.' '扩展检查：未发现冲突。')"
  fi
}

# ---------------------------------------------------------------- source
prepare_source() {
  local script_dir="" payload_dir=""
  if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
    script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
  fi
  if [[ -n "$script_dir" && -f "$script_dir/payload/profile/chrome/userChrome.css" ]]; then
    SOURCE_ROOT="$script_dir"; return 0
  fi
  TMP_ROOT=$(mktemp -d "${TMPDIR:-/tmp}/flarefox.XXXXXX")
  log "$(m "Downloading Flarefox ($FLAREFOX_REPO@$FLAREFOX_REF)..." "正在下载 Flarefox（$FLAREFOX_REPO@${FLAREFOX_REF}）...")"
  curl -fsSL -H 'Cache-Control: no-cache' "https://github.com/$FLAREFOX_REPO/archive/$FLAREFOX_REF.tar.gz" -o "$TMP_ROOT/flarefox.tar.gz" \
    || die "$(m 'Download failed.' '下载失败。')"
  tar -xzf "$TMP_ROOT/flarefox.tar.gz" -C "$TMP_ROOT"
  payload_dir=$(find "$TMP_ROOT" -mindepth 2 -maxdepth 3 -type d -name payload -print -quit)
  [[ -n "$payload_dir" ]] || die "Downloaded archive does not contain payload/."
  SOURCE_ROOT=$(dirname "$payload_dir")
}

install_program_file() { # src dst — Firefox program directory (may need admin rights)
  local src="$1" dst="$2" parent
  parent=$(dirname "$dst")
  if mkdir -p "$parent" 2>/dev/null && cp "$src" "$dst" 2>/dev/null; then
    chmod 0644 "$dst" 2>/dev/null || true
    return 0
  fi
  if [[ "$OS" = Darwin && -w "$parent" ]]; then
    die "$(m 'macOS blocked writing into Firefox.app. Allow your terminal app in System Settings > Privacy & Security > App Management, then run the installer again.' \
             'macOS 阻止了写入 Firefox.app。请在“系统设置 > 隐私与安全性 > App 管理”中允许你的终端 App，然后重新运行安装。')"
  fi
  log "$(m "Administrator permission is needed to write $dst" "写入 $dst 需要管理员权限")"
  sudo mkdir -p "$parent"
  sudo cp "$src" "$dst"
  sudo chmod 0644 "$dst"
}

remove_program_file() { # dst — only called for files verified to be ours
  local dst="${1:?}"
  [[ -e "$dst" ]] || return 0
  rm -f -- "$dst" 2>/dev/null && return 0
  if [[ "$OS" = Darwin && -w "$(dirname "$dst")" ]]; then
    die "$(m 'macOS blocked changing Firefox.app. Allow your terminal app in System Settings > Privacy & Security > App Management, then run again.' \
             'macOS 阻止了修改 Firefox.app。请在“系统设置 > 隐私与安全性 > App 管理”中允许你的终端 App，然后重新运行。')"
  fi
  log "$(m "Administrator permission is needed to remove $dst" "删除 ${dst} 需要管理员权限")"
  sudo rm -f -- "$dst"
}

# Prefs written into user.js. Older versions also forced the sidebar prefs there; they are
# listed in USER_JS_LEGACY so re-installs and the uninstaller remove those lines too.
USER_JS_PREFS=(
  'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);'
  'user_pref("userChromeJS.enabled", true);'
  'user_pref("svg.context-properties.content.enabled", true);'
)
USER_JS_LEGACY=(
  'user_pref("sidebar.revamp", false);'
  'user_pref("sidebar.verticalTabs", false);'
  'user_pref("sidebar.visibility", "hide-sidebar");'
)
# Firefox's own sidebar prefs Flarefox needs while it is on. They are normal user prefs in
# prefs.js (not user.js) so that turning Flarefox off can return them to Firefox defaults
# (see settings/modules/FlarefoxPower.sys.mjs).
RUNTIME_PREFS=(
  'user_pref("sidebar.revamp", false);'
  'user_pref("sidebar.verticalTabs", false);'
  'user_pref("sidebar.visibility", "hide-sidebar");'
)

# user.js: drop Flarefox's managed block (and loose lines from older versions);
# with "install", append a fresh block. The user's own prefs are kept as they are.
update_user_js() { # profile install|uninstall
  local user_js="${1:?}/user.js" tmp="${1:?}/user.js.flarefox-tmp"
  [[ -f "$user_js" || "$2" = install ]] || return 0
  touch "$user_js"
  FLAREFOX_PREFS="$(printf '%s\n' "${USER_JS_PREFS[@]}" "${USER_JS_LEGACY[@]}")" awk '
    BEGIN { n = split(ENVIRON["FLAREFOX_PREFS"], a, "\n"); for (i = 1; i <= n; i++) if (a[i] != "") own[a[i]] = 1 }
    { sub(/\r$/, "") }
    /^\/\/ >>> Flarefox/ { skip = 1; next }
    /^\/\/ <<< Flarefox/ { skip = 0; next }
    skip { next }
    $0 == "// Flarefox" || $0 == "// Zenfox" { next }
    ($0 in own) { next }
    !started && $0 == "" { next }
    { started = 1; print }
  ' "$user_js" > "$tmp" || { rm -f -- "$tmp"; die "Could not update $user_js"; }
  if [[ "$2" = install ]]; then
    {
      printf '// >>> Flarefox (managed by the installer; edits inside this block are overwritten)\n'
      printf '%s\n' "${USER_JS_PREFS[@]}"
      printf '// <<< Flarefox\n'
    } >> "$tmp"
  fi
  if [[ "$2" = uninstall ]] && ! grep -q '[^[:space:]]' "$tmp"; then
    rm -f -- "$tmp" "$user_js"
  else
    mv "$tmp" "$user_js"
  fi
}

# prefs.js (Firefox is closed at this point):
#   install    turn Flarefox on: drop flarefox.disabled, set RUNTIME_PREFS
#   uninstall  drop RUNTIME_PREFS / user.js prefs (back to Firefox defaults), the Sync
#              control prefs, a homepage pointing at about:flarefox-newtab (+ its sync flag),
#              and all flarefox.* settings unless --keep-settings
update_prefs_js() { # profile install|uninstall
  local prefs_js="${1:?}/prefs.js" tmp="${1:?}/prefs.js.flarefox-tmp"
  if [[ ! -f "$prefs_js" ]]; then
    [[ "$2" = install ]] || return 0
    touch "$prefs_js"
  fi
  FLAREFOX_MODE="$2" FLAREFOX_KEEP="$KEEP_SETTINGS" awk '
    {
      line = $0; sub(/\r$/, "", line); name = ""
      if (match(line, /^user_pref\("[^"]+"/)) name = substr(line, 12, RLENGTH - 12)
      if (name == "sidebar.revamp" || name == "sidebar.verticalTabs" || name == "sidebar.visibility" || name == "flarefox.disabled") next
      if (ENVIRON["FLAREFOX_MODE"] == "uninstall") {
        # new windows set to the Flarefox new tab page → back to Firefox Home (+ the sync flag Flarefox turned off)
        if (name == "browser.startup.homepage" && index(line, "\"about:flarefox-newtab\"") > 0) { ownHome = 1; next }
        if (name == "services.sync.prefs.sync.browser.startup.homepage" && ownHome && index(line, "false") > 0) next
        if (name == "toolkit.legacyUserProfileCustomizations.stylesheets" || name == "userChromeJS.enabled" || name == "svg.context-properties.content.enabled") next
        if (index(name, "services.sync.prefs.sync.flarefox.") == 1 || index(name, "services.sync.prefs.sync-seen.flarefox.") == 1 || index(name, "services.sync.prefs.sync-seen.services.sync.prefs.sync.flarefox.") == 1 || index(name, "zenfox.") == 1) next
        if (ENVIRON["FLAREFOX_KEEP"] != "1" && index(name, "flarefox.") == 1) next
      }
      print line
    }
  ' "$prefs_js" > "$tmp" || { rm -f -- "$tmp"; die "Could not update $prefs_js"; }
  if [[ "$2" = install ]]; then printf '%s\n' "${RUNTIME_PREFS[@]}" >> "$tmp"; fi
  mv "$tmp" "$prefs_js"
}

clear_startup_cache() { # Firefox caches chrome:// modules; drop the cache so changes are picked up
  local name cache
  name="$(basename "${PROFILE:?}")"
  [[ -n "$name" && "$name" != "/" ]] || return 0
  if [[ "$OS" = Darwin ]]; then
    cache="$HOME/Library/Caches/Firefox/Profiles/$name/startupCache"
  else
    cache="${XDG_CACHE_HOME:-$HOME/.cache}/mozilla/firefox/$name/startupCache"
  fi
  if [[ -d "$cache" ]]; then rm -rf -- "$cache"; fi
  return 0
}

backup_current() { # suffix — copies everything Flarefox may replace or remove
  BACKUP="${PROFILE:?}/flarefox-backups/$(date +%Y%m%d-%H%M%S)$1"
  mkdir -p "$BACKUP/profile" "$BACKUP/firefox/defaults/pref"
  [[ -d "$PROFILE/chrome" ]] && cp -R "$PROFILE/chrome" "$BACKUP/profile/chrome"
  [[ -f "$PROFILE/user.js" ]] && cp -p "$PROFILE/user.js" "$BACKUP/profile/user.js"
  [[ -f "$PROFILE/prefs.js" ]] && cp -p "$PROFILE/prefs.js" "$BACKUP/profile/prefs.js"
  [[ -f "$FIREFOX_ROOT/config.js" ]] && cp -p "$FIREFOX_ROOT/config.js" "$BACKUP/firefox/config.js"
  [[ -f "$FIREFOX_ROOT/defaults/pref/config-prefs.js" ]] && cp -p "$FIREFOX_ROOT/defaults/pref/config-prefs.js" "$BACKUP/firefox/defaults/pref/config-prefs.js"
  return 0
}

do_uninstall() {
  local chrome="${PROFILE:?}/chrome" css
  log "$(m 'Removing Flarefox...' '正在卸载 Flarefox...')"
  quit_firefox
  backup_current "-uninstall"

  # Firefox program directory: only the fx-autoconfig bootstrap files.
  if [[ -f "$FIREFOX_ROOT/config.js" ]] && grep -q 'userchromejs' "$FIREFOX_ROOT/config.js"; then
    remove_program_file "$FIREFOX_ROOT/config.js"
    if grep -q 'general.config.filename' "$FIREFOX_ROOT/defaults/pref/config-prefs.js" 2>/dev/null; then
      remove_program_file "$FIREFOX_ROOT/defaults/pref/config-prefs.js"
    fi
  fi

  # Profile chrome/: Flarefox files only; stylesheets only when they are Flarefox's.
  if [[ -d "$chrome" ]]; then
    rm -rf -- "${chrome:?}/utils" "${chrome:?}/settings"
    rm -f -- "${chrome:?}/JS/LeftChrome.uc.js" "${chrome:?}/VERSION" "${chrome:?}/flarefox-install-token" \
             "${chrome:?}/zenfox-install-token" "${chrome:?}/sidebery-companion.css"
    for css in userChrome.css platform-windows-linux.css; do
      if [[ -f "${chrome:?}/$css" ]] && grep -Eq 'flarefox|Flarefox|uc-left-width' "${chrome:?}/$css"; then
        rm -f -- "${chrome:?}/$css"
      fi
    done
    rmdir "${chrome:?}/JS" 2>/dev/null || true
    rmdir "${chrome:?}" 2>/dev/null || true
  fi
  rm -f -- "${PROFILE:?}/flarefox-quit.request" "${PROFILE:?}/flarefox-discard-debug.json"

  update_user_js "$PROFILE" uninstall
  update_prefs_js "$PROFILE" uninstall
  clear_startup_cache

  log "$(m "Flarefox removed; Firefox is back to stock. Backups (safe to delete): $PROFILE/flarefox-backups" \
           "Flarefox 已卸载，Firefox 已恢复原样。备份目录（可自行删除）：${PROFILE}/flarefox-backups")"
  if [[ "$KEEP_SETTINGS" -eq 1 ]]; then
    log "$(m 'Flarefox settings (flarefox.* prefs) were kept for a later reinstall.' '已保留 Flarefox 设置（flarefox.* 偏好），重新安装后会继续使用。')"
  else
    log "$(m 'Cloud-synced Flarefox settings in your Firefox Account are untouched and will be pulled back on reinstall.' 'Firefox 账号云端已同步的 Flarefox 设置不会被删除，以后重装后会自动拉回。')"
  fi
  start_firefox
}

# ================================================================= main
find_firefox || {
  [[ "$CHECK_ONLY" -eq 1 || "$UNINSTALL" -eq 1 ]] || { [[ "$OS" = Darwin ]] && open "https://www.mozilla.org/firefox/new/" 2>/dev/null; } || true
  die "$(m 'Firefox was not found. Install Firefox from https://www.mozilla.org/firefox/ and run the installer again.' \
           '没有找到 Firefox。请先从 https://www.mozilla.org/firefox/ 安装 Firefox，再重新运行安装。')"
}
log "Firefox: ${FIREFOX_APP:-$FIREFOX_BIN}"

PROFILE=$(resolve_profile || true)
if [[ -z "$PROFILE" ]]; then
  if [[ "$UNINSTALL" -eq 1 ]]; then
    log "$(m 'No Firefox profile found; nothing to remove.' '没有找到 Firefox 配置文件，无需卸载。')"
    exit 0
  fi
  [[ "$CHECK_ONLY" -eq 1 ]] && die "$(m 'No Firefox profile yet (the installer would create one).' '还没有 Firefox 配置文件（正式安装时会自动创建）。')"
  create_profile
  PROFILE=$(resolve_profile) || die "No Firefox profile found."
fi
log "Profile: $PROFILE"

if [[ "$UNINSTALL" -eq 1 ]]; then
  do_uninstall
  exit 0
fi

check_extensions "$PROFILE"

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  log "$(m 'Check complete; nothing was changed.' '检查完成，未做任何修改。')"
  exit 0
fi

SOURCE_ROOT=""
prepare_source
PAYLOAD="$SOURCE_ROOT/payload"
[[ -f "$PAYLOAD/firefox/config.js" && -f "$SOURCE_ROOT/VERSION" ]] || die "Flarefox package is incomplete."
VERSION=$(tr -d '\r\n' < "$SOURCE_ROOT/VERSION")
log "$(m "Installing Flarefox v$VERSION" "正在安装 Flarefox v$VERSION")"

quit_firefox
backup_current ""
STAMP=$(date +%Y%m%d-%H%M%S)

CHROME="${PROFILE:?}/chrome"
mkdir -p "$CHROME/JS" "$CHROME/utils" "$CHROME/settings"
cp "$PAYLOAD/profile/chrome/userChrome.css" "$CHROME/userChrome.css"
cp "$PAYLOAD/profile/chrome/platform-windows-linux.css" "$CHROME/platform-windows-linux.css"
cp "$PAYLOAD/profile/chrome/JS/LeftChrome.uc.js" "$CHROME/JS/LeftChrome.uc.js"
cp -R "$PAYLOAD/profile/chrome/utils/." "$CHROME/utils/"
cp -R "$PAYLOAD/profile/chrome/settings/." "$CHROME/settings/"
# Leftovers from older (Zenfox / Sidebery-based) versions.
rm -f "$CHROME/sidebery-companion.css" "$CHROME/zenfox-install-token" \
      "$CHROME/settings/modules/ZenfoxDiscard.sys.mjs" \
      "$CHROME/settings/modules/ZenfoxHistory.sys.mjs" \
      "$CHROME/settings/modules/ZenfoxTabs.sys.mjs"
# Tells Flarefox on next start that a (re)install happened, so it re-syncs theme colors.
printf '%s\n' "$VERSION" > "$CHROME/VERSION"
printf '%s|%s|%s\n' "$VERSION" "$STAMP" "$$-$RANDOM" > "$CHROME/flarefox-install-token"

update_user_js "$PROFILE" install
update_prefs_js "$PROFILE" install

install_program_file "$PAYLOAD/firefox/config.js" "$FIREFOX_ROOT/config.js"
install_program_file "$PAYLOAD/firefox/defaults/pref/config-prefs.js" "$FIREFOX_ROOT/defaults/pref/config-prefs.js"
clear_startup_cache

log "$(m "Flarefox v$VERSION installed. Backup: $BACKUP" "Flarefox v$VERSION 安装完成。备份：$BACKUP")"
start_firefox
