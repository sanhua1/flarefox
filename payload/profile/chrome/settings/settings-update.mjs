/* Flarefox Settings: Update panel & header version indicator.
 * Loaded as an ES module from settings.html; exposes window.flarefoxRenderUpdatePanel.
 */

let confirmingRun = false;
let lastStatus = null;
let lastResult = null;
let lastOpts = { isZh: true, onSelectUpdateTab: null };

function strings(isZh) {
  return isZh
    ? {
        availablePill: (v) => `新版本 v${v}`,
        checking: "正在检查更新…",
        upToDate: (cur) => `当前已是最新版本（v${cur}）`,
        hasNewer: (cur, next) => `发现新版本：v${cur} → v${next}`,
        skippedTag: (v) => `（已跳过 v${v}）`,
        neverChecked: "尚未检查过更新",
        lastCheck: "上次检查：",
        checkFailed: (err) => `上次检查失败：${err}`,
        viewGithub: "查看 GitHub 仓库 ↗",
        viewRelease: (v) => `在 GitHub 查看 v${v} ↗`,
        checkNow: "立即检查更新",
        updateNow: "立即更新",
        skipVersion: "跳过此版本",
        unskipVersion: "取消跳过",
        confirmMsg: (v) =>
          `准备更新到 v${v}：将打开系统终端运行官方更新脚本，并短暂重启 Firefox（你的标签页与会话会自动保存）。`,
        confirmRun: "确认并打开终端更新",
        cancel: "取消",
        manualSummary: "手动更新命令",
        copyCmd: "复制命令",
        launchedMsg: "已打开系统终端开始更新，请在终端窗口中查看进度。",
        launchFailedMsg: (err) => `无法自动打开终端（${err || "未知错误"}），请复制下方命令手动运行。`,
        copiedMsg: "已复制更新命令到剪贴板。",
        unavailable: "无法读取更新模块状态，请重启 Firefox 后重试。",
      }
    : {
        availablePill: (v) => `v${v} available`,
        checking: "Checking for updates…",
        upToDate: (cur) => `You are up to date (v${cur})`,
        hasNewer: (cur, next) => `Update available: v${cur} → v${next}`,
        skippedTag: (v) => ` (v${v} skipped)`,
        neverChecked: "Never checked yet",
        lastCheck: "Last checked: ",
        checkFailed: (err) => `Last check failed: ${err}`,
        viewGithub: "View on GitHub ↗",
        viewRelease: (v) => `View v${v} on GitHub ↗`,
        checkNow: "Check for updates",
        updateNow: "Update now",
        skipVersion: "Skip this version",
        unskipVersion: "Unskip version",
        confirmMsg: (v) =>
          `Ready to update to v${v}: this opens your terminal to run the official installer and briefly restarts Firefox (your tabs and session are saved).`,
        confirmRun: "Open terminal and update",
        cancel: "Cancel",
        manualSummary: "Manual update command",
        copyCmd: "Copy command",
        launchedMsg: "Terminal opened to run the updater. Follow progress in the terminal window.",
        launchFailedMsg: (err) => `Could not launch terminal (${err || "unknown error"}). Copy and run the command below manually.`,
        copiedMsg: "Update command copied to clipboard.",
        unavailable: "Update module is unavailable. Restart Firefox and try again.",
      };
}

function triggerHashAction(action) {
  window.location.hash = `${action}-${Date.now()}`;
}

function render() {
  const st = lastStatus;
  const result = lastResult;
  const S = strings(!!lastOpts.isZh);

  const verEl = document.querySelector("#page-version");
  const pillEl = document.querySelector("#header-update-pill");
  const tabBtn = document.querySelector('[data-settings-tab="update"]');
  const card = document.querySelector("#update-status-card");

  if (!st) {
    if (verEl) verEl.textContent = "";
    if (pillEl) pillEl.hidden = true;
    if (tabBtn) delete tabBtn.dataset.hasUpdate;
    if (card) {
      card.replaceChildren();
      const p = document.createElement("p");
      p.className = "update-feedback error";
      p.textContent = S.unavailable;
      card.append(p);
    }
    return;
  }

  if (verEl) verEl.textContent = st.currentVersion ? `v${st.currentVersion}` : "";
  if (pillEl) {
    if (st.updateAvailable && st.latestVersion) {
      pillEl.textContent = S.availablePill(st.latestVersion);
      pillEl.hidden = false;
      pillEl.onclick = () => lastOpts.onSelectUpdateTab?.();
    } else {
      pillEl.hidden = true;
    }
  }
  if (tabBtn) {
    if (st.updateAvailable) tabBtn.dataset.hasUpdate = "true";
    else delete tabBtn.dataset.hasUpdate;
  }

  if (!card) return;
  card.replaceChildren();
  card.dataset.state = st.hasNewer ? "available" : "current";

  const head = document.createElement("div");
  head.className = "update-card-head";

  const main = document.createElement("div");
  main.className = "update-card-main";

  const title = document.createElement("div");
  title.className = "update-card-title";
  if (st.checking) {
    title.textContent = S.checking;
  } else if (st.hasNewer) {
    const skipped = st.dismissedVersion === st.latestVersion ? S.skippedTag(st.latestVersion) : "";
    title.textContent = S.hasNewer(st.currentVersion, st.latestVersion) + skipped;
  } else {
    title.textContent = S.upToDate(st.currentVersion);
  }

  const meta = document.createElement("div");
  meta.className = "update-card-meta";

  const timeSpan = document.createElement("span");
  timeSpan.textContent = st.lastCheckAt
    ? `${S.lastCheck}${new Date(st.lastCheckAt).toLocaleString()}`
    : S.neverChecked;
  meta.append(timeSpan);

  const linkBtn = document.createElement("button");
  linkBtn.type = "button";
  linkBtn.className = "update-link-btn";
  linkBtn.textContent = st.hasNewer ? S.viewRelease(st.latestVersion) : S.viewGithub;
  linkBtn.title = st.releaseUrl || st.repoUrl;
  linkBtn.addEventListener("click", () => triggerHashAction("update-open-url"));
  meta.append(linkBtn);

  main.append(title, meta);

  const actions = document.createElement("div");
  actions.className = "update-actions";

  if (st.hasNewer) {
    const updBtn = document.createElement("button");
    updBtn.type = "button";
    updBtn.className = "primary";
    updBtn.textContent = S.updateNow;
    updBtn.disabled = !!st.checking;
    updBtn.addEventListener("click", () => {
      confirmingRun = !confirmingRun;
      render();
    });
    actions.append(updBtn);

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    const isSkipped = st.dismissedVersion === st.latestVersion;
    skipBtn.textContent = isSkipped ? S.unskipVersion : S.skipVersion;
    skipBtn.addEventListener("click", () => {
      confirmingRun = false;
      triggerHashAction(isSkipped ? "update-undismiss" : "update-dismiss");
    });
    actions.append(skipBtn);
  }

  const checkBtn = document.createElement("button");
  checkBtn.type = "button";
  checkBtn.textContent = S.checkNow;
  checkBtn.disabled = !!st.checking;
  checkBtn.addEventListener("click", () => {
    confirmingRun = false;
    checkBtn.disabled = true;
    triggerHashAction("update-check");
  });
  actions.append(checkBtn);

  head.append(main, actions);
  card.append(head);

  if (confirmingRun && st.hasNewer) {
    const box = document.createElement("div");
    box.className = "update-confirm";
    const p = document.createElement("p");
    p.textContent = S.confirmMsg(st.latestVersion);
    const row = document.createElement("div");
    row.className = "update-actions";

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "primary";
    goBtn.textContent = S.confirmRun;
    goBtn.addEventListener("click", () => {
      confirmingRun = false;
      goBtn.disabled = true;
      triggerHashAction("update-run");
    });

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = S.cancel;
    cancelBtn.addEventListener("click", () => {
      confirmingRun = false;
      render();
    });

    row.append(goBtn, cancelBtn);
    box.append(p, row);
    card.append(box);
  }

  if (result?.updateAction === "launched") {
    const fb = document.createElement("p");
    fb.className = "update-feedback";
    fb.textContent = S.launchedMsg;
    card.append(fb);
  } else if (result?.updateAction === "launch-failed") {
    const fb = document.createElement("p");
    fb.className = "update-feedback error";
    fb.textContent = S.launchFailedMsg(result.updateError);
    card.append(fb);
  } else if (result?.updateAction === "copied") {
    const fb = document.createElement("p");
    fb.className = "update-feedback";
    fb.textContent = S.copiedMsg;
    card.append(fb);
  } else if (st.lastError) {
    const fb = document.createElement("p");
    fb.className = "update-feedback error";
    fb.textContent = S.checkFailed(st.lastError);
    card.append(fb);
  }

  if (st.manualCommand) {
    const details = document.createElement("details");
    details.className = "update-manual";
    if (result?.updateAction === "launch-failed") details.open = true;
    const summary = document.createElement("summary");
    summary.textContent = S.manualSummary;
    const row = document.createElement("div");
    row.className = "update-cmd-row";
    const code = document.createElement("code");
    code.className = "update-cmd-code";
    code.textContent = st.manualCommand;
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.textContent = S.copyCmd;
    copyBtn.addEventListener("click", () => triggerHashAction("update-copy"));
    row.append(code, copyBtn);
    details.append(summary, row);
    card.append(details);
  }
}

window.flarefoxRenderUpdatePanel = function (status, result, opts = {}) {
  lastStatus = status || null;
  lastResult = result || null;
  lastOpts = { ...lastOpts, ...opts };
  if (!lastStatus?.hasNewer) confirmingRun = false;
  render();
};
