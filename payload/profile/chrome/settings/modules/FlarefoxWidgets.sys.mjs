/**
 * FlarefoxWidgets — Flarefox 自己提供的工具栏按钮（进程级，只注册一次）。
 *
 * Flarefox 隐藏了菜单栏、原生侧栏头部和新建标签按钮，这几个按钮把对应入口补回来，
 * 用户可以在设置页「外观 → 按钮布局」里把它们拖进任意按钮行：
 *   - flarefox-sidebars-button   其他侧栏（同步的标签页、AI 聊天、密码、扩展侧栏…）
 *   - flarefox-menubar-button    经典菜单栏（文件 / 编辑 / 查看 / 历史 / 书签 / 工具 / 帮助）
 *   - flarefox-container-button  新建容器标签页
 *
 * 按钮本身是 CustomizableUI API 控件；点击后调用所在窗口的 `window.FlarefoxActions[action](node)`
 * （由 LeftChrome.uc.js 在每个窗口里提供），模块里不保留任何窗口引用。
 * 图标在 userChrome.css 里按 ID 设置（设置页的图标探测也靠它）。
 */

export const WIDGETS = [
  {
    id: "flarefox-sidebars-button",
    action: "sidebars",
    label: { zh: "其他侧栏", en: "Other Sidebars" },
    tooltip: { zh: "打开其他侧栏：同步的标签页、AI 聊天、密码、扩展侧栏…", en: "Open another sidebar: synced tabs, AI chatbot, passwords, extension sidebars…" },
  },
  {
    id: "flarefox-menubar-button",
    action: "menubar",
    label: { zh: "菜单栏", en: "Menu Bar" },
    tooltip: { zh: "显示经典菜单栏（文件、编辑、查看、历史、书签、工具、帮助）", en: "Show the classic menu bar (File, Edit, View, History, Bookmarks, Tools, Help)" },
  },
  {
    id: "flarefox-container-button",
    action: "containers",
    label: { zh: "新建容器标签页", en: "New Container Tab" },
    tooltip: { zh: "在指定容器中打开新标签页", en: "Open a new tab in a container" },
  },
];

export const WIDGET_IDS = WIDGETS.map((w) => w.id);

/**
 * 注册全部 Flarefox 按钮；已注册的跳过（每个窗口都会调用）。
 * CUI 由窗口传入（window.CustomizableUI），避免依赖随版本变化的模块路径。
 */
export function ensureWidgets(CUI, isZh) {
  if (!CUI) return;
  for (const def of WIDGETS) {
    try {
      if (CUI.getWidget(def.id)?.provider === CUI.PROVIDER_API) continue;
      const action = def.action;
      CUI.createWidget({
        id: def.id,
        type: "button",
        removable: true,
        label: isZh ? def.label.zh : def.label.en,
        tooltiptext: isZh ? def.tooltip.zh : def.tooltip.en,
        onCommand(event) {
          const node = event.target;
          const win = node?.ownerDocument?.defaultView;
          try {
            win?.FlarefoxActions?.[action]?.(node, event);
          } catch (error) {
            console.error("Flarefox widget", action, error);
          }
        },
      });
    } catch (error) {
      console.error("Flarefox createWidget", def.id, error);
    }
  }
}
