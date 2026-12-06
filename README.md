<p align="center">
  <strong><a href="https://sanhua1.github.io/flarefox/">Flarefox website and interactive demo</a></strong>
</p>

<p align="center">
  <img src="payload/profile/chrome/settings/icons/flarefox.svg" width="128" height="128" alt="Flarefox logo" />
</p>

<h1 align="center">Flarefox</h1>

<p align="center">
  Firefox, rebuilt around one compact corner and a native tree-tabs sidebar.<br />
  No new browser, no extension — one command to install.
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
</p>

---

<p align="center">
  <img src="docs/images/screenshot.png" alt="Flarefox: browser controls in the upper-left corner, the native tree-tabs sidebar and the Flarefox settings page" />
  <br />
  <sub>Browser controls in the upper-left corner, the native tree-tabs sidebar below them, and the Flarefox settings page.</sub>
</p>

## What it does

Flarefox is neither a new browser nor an extension. It runs in Firefox's privileged UI layer through
[fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig) and reshapes Firefox's own interface:

- **Upper-left layout** — back / forward / reload, the URL bar, downloads and extension buttons live in one
  compact upper-left block. No full-width toolbar across the top; the screen belongs to the page.
  Clicking the narrow URL bar shows the whole address wrapped over several lines, with its query parameters
  listed one per line — tracking parameters (utm_*, fbclid …) are marked and can be removed before copying.
- **Native tree-tabs sidebar** — built-in tree tabs (nesting, collapsing, dragging whole subtrees, pinned tabs,
  search, recently closed, closing a tab together with all its child tabs) working directly on Firefox's own tab
  data: no extension sandbox, no startup flicker, and the tree survives restarts.
- **Bookmarks panel in the sidebar** — switch between tabs and bookmarks from the sidebar top bar (or Ctrl+B).
  It uses Firefox's own bookmarks with the native context menu, editing and drag-and-drop; tabs can be dragged
  straight into bookmarks.
- **Automatic tab discarding** — unloads background tabs by time or by list to save memory; tabs that play audio,
  hold form input or are pinned are protected. The tab context menu adds "Discard now / Don't auto-discard /
  Never discard this site".
- **Full-page history** `about:flarefox-history` — day / month views, calendar, per-site filter, search and bulk
  delete. It can optionally take over Ctrl+H, Ctrl+Shift+H and the toolbar history button.
- **New tab page** `about:flarefox-newtab` (optional; offered in Firefox Settings by default, you decide whether to use it) — a big clock with the date, a search box
  (Tab switches between the engines you choose), grouped shortcut icons stored as ordinary bookmarks (so they sync
  with Firefox Sync) and a wallpaper (Bing image of the day or a web image — pick a picture and it is uploaded to a public image host for you) with blur and dim.
  It never replaces anything by itself: pick "Flarefox new tab page" in Firefox Settings → Home for new windows
  and/or new tabs (turn the option off in Flarefox settings → New tab if you don't want it offered).
- **Mouse gestures** — hold the right button and draw: left / right = back / forward, up / down = previous /
  next tab in sidebar order, a counter-clockwise circle reloads, a cross closes the tab, left-then-up / left-then-down
  scrolls to the top / bottom. Shapes are matched by similarity, so diagonals and curves work and a rough drawing is
  enough. Works on every page, including the new tab page and Firefox's own `about:` pages (where extensions cannot
  run). Gestures are edited in settings by drawing them; 22 commands. Behaviour inspired by Gesturefy (no code shared).
- **Settings page** — one Appearance page for the button layout, colors (follow your Firefox theme by default)
  and pixel-level sidebar layout, next to a live, resizable replica of the real upper-left chrome and sidebar;
  plus discarding, history, new tab, gestures, sync and update options.
- **Settings sync** — when signed in to a Firefox Account, Flarefox settings travel with Firefox Sync and are
  merged per setting by modification time across your computers.
- **Pinned tabs sync** — pin a site on one computer and it shows up pinned on the others (unloaded until you click it),
  in the same order; unpin it and it is unpinned everywhere (the tab stays open). Through the same Firefox Sync, roughly
  every 10 minutes or when you choose "Sync Now".
- **Automatic update checks & one-click updater** — checks the GitHub `VERSION` file on a configurable schedule
  (once a day by default; adjustable or disabled under Settings → Updates). When a new version is out, a top banner
  and sidebar badge alert you; confirming "Update now" opens your system terminal to run the official installer.

The UI follows Firefox's language: Chinese in a Chinese Firefox, English otherwise.

## Before installing

1. Install [Firefox](https://www.mozilla.org/firefox/) (release channel). It does not need to have been started;
   the installer creates a profile if there is none.
2. **If Sidebery is installed, remove it first** (Firefox menu → Add-ons and themes → Sidebery → Remove).
   Flarefox ships its own tree-tabs sidebar and the two would fight over the sidebar, so the installer stops
   when it finds Sidebery.
3. If you use a mouse-gesture extension (e.g. Gesturefy), disable it — both would react to the same drag.
4. Firefox is closed automatically during installation and reopened afterwards. It is a normal quit, so your
   session is saved; if Firefox is not set to "Open previous windows and tabs", use
   History → Restore Previous Session after it reopens.

## One-line install

### Windows 10 / 11

Open **PowerShell** (no administrator needed) and run:

```powershell
irm https://raw.githubusercontent.com/sanhua1/flarefox/main/install.ps1 -OutFile $env:TEMP\flarefox-install.ps1; powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\flarefox-install.ps1
```

When Firefox lives in `C:\Program Files`, Windows shows one UAC prompt (to write two bootstrap files).

### macOS

Open Terminal and run:

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash
```

If macOS blocks changes to Firefox.app, allow Terminal under System Settings → Privacy & Security →
App Management and run the command again.

### Linux

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash
```

Mozilla's tarball and native distribution packages are supported (writing to the program directory asks for
your `sudo` password). **Snap and Flatpak Firefox are not supported** — their program directory is read-only
inside the sandbox.

## What the installer does

Fully unattended, it asks no questions:

1. Finds Firefox and the profile you are using (if Firefox was never started, it starts it once in the
   background to create one).
2. Checks for conflicting extensions:
   - **Sidebery** installed → opens the add-ons page and **stops**. Remove it and run again.
   - Other extensions that may overlap → **warning only**, installation continues:
     - tab discarders / suspenders (e.g. Auto Tab Discard): duplicate Flarefox's auto-discard, keep one;
     - other tab sidebars (e.g. Tree Style Tab): duplicate the Flarefox tree-tabs sidebar;
     - history extensions: may also take over Ctrl+H.
3. Quits Firefox gracefully (never force-kills it).
4. Backs up everything it replaces to `<profile>/flarefox-backups/<timestamp>/`.
5. Installs the files, writes a marked block into `user.js` (re-runs replace only that block; your own prefs
   are kept) and clears the startup cache.
6. Starts Firefox again.

Check only, change nothing:

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash -s -- --check
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\flarefox-install.ps1 -CheckOnly
```

## Using it

- **Settings**: right-click the upper-left area → "Flarefox Settings", or the gear at the bottom of the sidebar.
- **History**: Ctrl+H (the takeover can be turned off in settings), or the clock button in the sidebar.
- **Recently closed tabs**: the trash button at the bottom of the sidebar.
- **New tab page**: choose it in Firefox Settings → Home (offered by default; Flarefox settings → New tab turns the option on / off). Its look is set
  with the gear in the page's corner; right-click a shortcut to edit it.
- **Mouse gestures**: hold the right button in a page and draw, release to run. Shift + right click always gives the
  normal context menu. Flarefox settings → Gestures lists them; click one to redraw it or pick another command.
- **Turn Flarefox off for a while**: the master switch at the top right of the settings page (see below).

## Updating and repair

Flarefox checks for new versions on a schedule (daily by default). When an update is available, click **Update now**
in the top banner or under Flarefox Settings → Updates to open your terminal and run the official installer, or simply
run the same install command manually — every run re-detects, makes a fresh backup and installs the latest version.

Major Firefox updates occasionally overwrite the two bootstrap files in the program directory, which makes
Flarefox disappear — running the install command again repairs it.

## On, off and uninstall

Once installed, Flarefox has three states:

| State | How | Effect |
|---|---|---|
| **On** | default | everything works |
| **Off** | master switch at the top right of Flarefox Settings → "Restart now and turn off" or "Turn off at next start" | Firefox looks and works as stock: the upper-left layout, tree-tabs sidebar, auto-discard and history takeover all stop, and Firefox's sidebar prefs go back to their defaults. Your Flarefox settings and files stay |
| **Uninstalled** | run the uninstall command (below) | all Flarefox files and settings are removed; Firefox is as it was before |

To turn it back on: right-click an empty toolbar area → **Turn Flarefox on (restarts Firefox)**. Running the
install command again also turns it on.

### Uninstall

macOS / Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash -s -- --uninstall
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/sanhua1/flarefox/main/install.ps1 -OutFile $env:TEMP\flarefox-install.ps1; powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\flarefox-install.ps1 -Uninstall
```

The uninstaller is unattended too: quits Firefox gracefully → backs up → removes the two bootstrap files from
the program directory (only fx-autoconfig's), Flarefox's files in the profile (`userChrome.css` only when it is
Flarefox's), the Flarefox block in `user.js` and the prefs Flarefox wrote to `prefs.js` → starts Firefox again.
Your own `userContent.css`, other scripts and prefs are left alone.

- To keep your Flarefox settings for a later reinstall, add `--keep-settings` (macOS / Linux) or `-KeepSettings` (Windows).
- The backup folder `<profile>/flarefox-backups/` is kept; delete it yourself once you no longer need it
  (`about:profiles` shows where your profile is).
- The tab tree is stored in Firefox's session data; after uninstalling it is simply unused.

## Installed files

```text
Firefox program directory
├── config.js                        fx-autoconfig bootstrap
└── defaults/pref/config-prefs.js

Firefox profile
├── user.js                          Flarefox block (enables userChrome and scripts)
├── prefs.js                         Flarefox settings, plus the sidebar prefs it needs while on
└── chrome/
    ├── userChrome.css
    ├── platform-windows-linux.css   window buttons on Windows / Linux
    ├── JS/LeftChrome.uc.js          main UI script
    ├── settings/                    settings page, tree-tabs sidebar, discard, history, sync modules
    └── utils/                       fx-autoconfig runtime
```

## Advanced options (environment variables)

| Variable | Purpose |
|---|---|
| `FLAREFOX_PROFILE` | Profile folder to install into (default: the running profile, else Firefox's default profile) |
| `FLAREFOX_REF` | Branch or tag to install, e.g. `v0.7.4` (default `main`) |
| `FLAREFOX_REPO` | Install from another repository (default `sanhua1/flarefox`) |
| `FLAREFOX_FIREFOX_APP` | macOS: path to Firefox.app |
| `FLAREFOX_FIREFOX_ROOT` | Windows / Linux: Firefox program directory |

Example: `curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | FLAREFOX_REF=v0.7.4 bash`

## Compatibility

| System | Status |
|---|---|
| Windows 11 + Firefox 160 | daily use |
| macOS + Firefox 156 | daily use |
| Linux | installer implemented, UI not fully tested yet — feedback welcome |

Flarefox uses Firefox internals; a major Firefox update may need a follow-up fix.

## Security

fx-autoconfig runs scripts with the browser's own privileges, so install only from a source you trust. You can
read [`install.sh`](install.sh) / [`install.ps1`](install.ps1) and the code in `payload/` first. The Windows
`-ExecutionPolicy Bypass` flag applies to that single PowerShell process only and does not change your system
policy. When automatic update checks are enabled, Flarefox only fetches the `VERSION` file from this GitHub repository on
your chosen interval (can be turned off under Settings → Updates; settings sync uses Firefox's own Sync service).
It collects and uploads no personal data.

## License

Flarefox is licensed under the [Apache License 2.0](LICENSE). The bundled fx-autoconfig runtime is MPL 2.0;
see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Flarefox is an independent personal project, not affiliated with Mozilla, Zen Browser or Sidebery.
"Firefox" is a trademark of the Mozilla Foundation.
