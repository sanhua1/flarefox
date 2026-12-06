"use strict";

/* Flarefox settings: schema-driven forms for "Tab unloading" and "History".
 * Loaded before settings.js; exposes buildModuleForms() and renderModuleForm(). */

function buildModuleForms(isZh) {
  const t = (zh, en) => (isZh ? zh : en);
  const RULES_HELP = t(
    "每行一条（也可用逗号分隔，# 开头为注释）：example.com = 该网站及子域名；github.com/user = 以此开头的网址；/正则/i = 正则匹配完整网址。",
    "One rule per line (commas work too, # = comment): example.com = site and subdomains; github.com/user = URLs starting with it; /regexp/i = regexp on full URL."
  );

  const discard = [
    { section: t("基本", "Basics") },
    {
      key: "enabled",
      type: "toggle",
      label: t("自动休眠闲置的标签页", "Automatically unload inactive tabs"),
      help: t(
        "休眠的标签页仍留在列表里但不占内存，点一下会重新加载。每个窗口当前显示的标签、about: 等内部页面永远不会被休眠。",
        "Unloaded tabs stay in the list without using memory; clicking reloads them. The visible tab of each window and internal pages (about:) are never unloaded."
      ),
    },
    {
      key: "mode",
      type: "select",
      label: t("休眠范围", "Which tabs"),
      options: [
        ["time", t("所有闲置的标签页", "Every inactive tab")],
        ["list", t("只休眠“只休眠这些网站”名单里的", "Only sites in the “only” list")],
      ],
      help: t("选第二项时，下面“只休眠这些网站”名单才生效。", "With the second option the “only these sites” list below is used."),
    },
    {
      key: "delay",
      type: "number",
      unitKey: "delayUnit",
      units: [
        ["sec", t("秒", "sec")],
        ["min", t("分钟", "min")],
        ["hr", t("小时", "hours")],
      ],
      label: t("闲置多久后休眠", "Unload after inactive for"),
      help: t("从最后一次离开这个标签页开始计时，到时间后约 1 秒内休眠。", "Counted from the moment you left the tab; it is unloaded about a second after the time is up."),
    },
    {
      key: "minTabs",
      type: "number",
      label: t("已加载标签不超过此数时不休眠", "Keep everything loaded up to N tabs"),
      help: t("0 = 不限制。例如设成 10：已加载的标签页只有 10 个或更少时什么都不做。", "0 = no limit. E.g. 10: nothing is unloaded while 10 or fewer tabs are loaded."),
    },
    {
      key: "maxPerRun",
      type: "number",
      label: t("每次最多休眠几个", "Unload at most N tabs per pass"),
      help: t("避免一次性卸载太多造成卡顿；剩下的会在 1 秒后继续。", "Avoids a burst of work; the rest follow a second later."),
    },
    { section: t("不休眠的情况", "Exceptions") },
    { key: "skipAudible", type: "toggle", label: t("正在播放声音的", "Tabs playing sound"), help: t("视频、音乐正在出声的标签页。", "Tabs currently playing audio.") },
    { key: "skipPinned", type: "toggle", label: t("固定的标签页", "Pinned tabs"), help: t("Firefox 原生“固定标签页”。", "Firefox pinned tabs.") },
    {
      key: "skipForm",
      type: "toggle",
      label: t("有未提交表单内容的", "Tabs with unsent form input"),
      help: t(
        "页面里填过但没提交的输入框（读取 Firefox 会话里保存的表单数据）。另外，页面注册了“离开前提示”（如编辑器有未保存内容）时 Firefox 自身就会拒绝休眠。",
        "Pages with typed but unsent input (from Firefox's session form data). Pages with a “leave page?” prompt are refused by Firefox itself."
      ),
    },
    { key: "skipNotif", type: "toggle", label: t("允许发送通知的网站", "Sites allowed to send notifications"), help: t("例如网页版聊天、邮箱：休眠后就收不到通知了。", "E.g. web chat or mail, which would stop notifying when unloaded.") },
    { key: "skipOffline", type: "toggle", label: t("断网时暂停", "Pause while offline"), help: t("没有网络时不休眠，避免之后重新加载失败。", "Avoids unloading pages that could not be reloaded offline.") },
    { key: "onlyIdle", type: "toggle", label: t("只在电脑空闲时休眠", "Only while the computer is idle"), help: t("键盘鼠标一段时间没动才开始休眠。", "Only unload after no keyboard/mouse input for a while.") },
    { key: "idleTimeout", type: "number", suffix: t("秒", "sec"), label: t("多久没操作算空闲", "Idle after"), help: t("最少 15 秒。", "At least 15 seconds."), enabledIf: (d) => d.onlyIdle },
    { section: t("网站名单", "Site lists") },
    { key: "never", type: "textarea", label: t("永不休眠这些网站", "Never unload these sites"), help: RULES_HELP },
    { key: "only", type: "textarea", label: t("只休眠这些网站", "Only unload these sites"), help: RULES_HELP, enabledIf: (d) => d.mode === "list" },
    {
      key: "immediate",
      type: "textarea",
      label: t("离开后立即休眠这些网站", "Unload these sites right after leaving them"),
      help: t("切到别的标签约 1 秒后就休眠，不等闲置时间。", "Unloaded about a second after you switch away, without waiting.") + " " + RULES_HELP,
    },
    { section: t("附加功能", "Extras") },
    { key: "hidden", type: "toggle", label: t("休眠隐藏的标签页", "Unload hidden tabs"), help: t("被隐藏的标签页（例如被其他扩展隐藏的标签）立即休眠。", "Hidden tabs (e.g. tabs hidden by other extensions) are unloaded right away.") },
    { key: "newBg", type: "toggle", label: t("后台打开的新标签页加载出标题后就休眠", "Unload new background tabs once titled"), help: t("中键/后台打开的链接，拿到标题后立即休眠，点开时再加载。", "Links opened in background are unloaded as soon as their title is known.") },
    {
      key: "showMark",
      type: "toggle",
      label: t("在休眠的标签标题前显示标记", "Show a mark before unloaded tab titles"),
      help: t("同时显示在侧栏和 Firefox 原生标签上。默认关闭。", "Shown in the sidebar and on native Firefox tabs. Off by default."),
    },
    { key: "mark", type: "text", label: t("标记文字", "Mark"), help: t("最多 8 个字符，例如 💤。", "Up to 8 characters, e.g. 💤."), enabledIf: (d) => d.showMark },
    {
      note: t(
        "标签页右键菜单（Firefox 原生）里有：立即休眠 / 不要自动休眠此标签页 / 永不休眠此网站；网页链接右键菜单里有：在新的休眠标签页中打开链接。",
        "Firefox's native tab context menu has: Unload now / Don't auto-unload this tab / Never unload this site; the link context menu has: Open link in new unloaded tab."
      ),
    },
  ];

  const history = [
    { section: t("历史记录页", "History page") },
    {
      key: "takeSidebar",
      type: "toggle",
      label: t("接管 Firefox 历史侧栏（Ctrl+H）", "Replace the history sidebar (Ctrl+H)"),
      help: t("Ctrl+H、侧栏切换菜单里的“历史”、新版侧栏的历史按钮都改为打开历史记录页（已打开则切换过去）。", "Ctrl+H, “History” in the sidebar menu and the new sidebar's history button open the history page instead."),
    },
    {
      key: "takeLibrary",
      type: "toggle",
      label: t("接管“显示所有历史”窗口（Ctrl+Shift+H）", "Replace “Show All History” (Ctrl+Shift+H)"),
      help: t("Ctrl+Shift+H、菜单栏“历史 → 显示所有历史”、汉堡菜单“管理历史”。资料库里的书签和下载不受影响。", "Ctrl+Shift+H, History → Show All History and “Manage history”. Bookmarks/downloads in the Library are unaffected."),
    },
    {
      key: "takeToolbarBtn",
      type: "toggle",
      label: t("接管工具栏的历史按钮", "Replace the toolbar history button"),
      help: t("快捷行里的时钟按钮直接打开历史记录页，不再弹出下拉面板（最近关闭的标签页/窗口在面板里）。", "The clock button opens the history page instead of its drop-down (which also lists recently closed tabs/windows)."),
    },
    { action: "open-history", label: t("打开历史记录页", "Open history page"), help: "about:flarefox-history" },
  ];

  const tabs = [
    { section: t("树形行为", "Tree behavior") },
    {
      key: "attachToOpener",
      type: "toggle",
      label: t("新打开的标签页自动作为来源标签的子标签", "Attach newly opened tabs to their opener"),
      help: t("在某网页中点击/中键打开链接时，自动挂到该标签页下面。", "Links opened from a tab become children of that tab."),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "newChildPos",
      type: "select",
      label: t("新子标签页的位置", "Position of new child tabs"),
      options: [
        ["end", t("放到父标签子树的末尾", "End of parent branch")],
        ["start", t("紧贴父标签页之后（最上方）", "Right after parent (top)")],
      ],
      help: t("决定连续打开多个子标签时的排列顺序。", "Controls ordering when opening multiple child tabs."),
      enabledIf: (d) => d.nativeSidebar && d.attachToOpener,
    },
    {
      key: "autoExpandOnNewChild",
      type: "toggle",
      label: t("向已折叠的父标签添加子标签时自动展开", "Auto-expand folded parent when adding a child"),
      enabledIf: (d) => d.nativeSidebar && d.attachToOpener,
    },
    {
      key: "closeParentMode",
      type: "select",
      label: t("关闭包含子标签的父标签页时", "When closing a parent tab"),
      options: [
        ["folded", t("折叠时连同子标签一起关，展开时只关父标签并上提子标签", "Close children only if folded; otherwise promote children")],
        ["promote", t("始终只关父标签，子标签上提一级", "Always promote children one level")],
        ["all", t("始终连同全部子标签一起关闭", "Always close entire branch")],
      ],
      help: t("作用于侧栏关闭按钮、中键关闭以及 Ctrl+W 等所有关闭方式。", "Applies to sidebar close buttons, middle-click, and Ctrl+W."),
      enabledIf: (d) => d.nativeSidebar,
    },
    { section: t("交互", "Interaction") },
    {
      note: t(
        "侧栏字号、行高、间距、缩进、图标大小与主题配色统一在「外观设置」分页精细调节（带实时预览）。",
        "Font size, row height, spacing, indent, icon size and theme colors are fine-tuned under the Appearance tab (with live preview)."
      ),
    },
    {
      key: "middleClickClose",
      type: "toggle",
      label: t("鼠标中键点击标签页关闭", "Middle-click tab to close"),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "blankDblClick",
      type: "select",
      label: t("双击侧栏空白处", "Double-click empty sidebar space"),
      options: [
        ["root", t("在末尾新建顶级标签页", "New top-level tab at the end")],
        ["child", t("新建子标签页（放在当前标签之下）", "New child tab (under the current tab)")],
        ["none", t("不做任何事", "Do nothing")],
      ],
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "hoverPreview",
      type: "toggle",
      label: t("鼠标悬停标签时显示网页预览", "Show a page preview when hovering a tab"),
      help: t(
        "在侧栏右侧弹出网页缩略图、完整标题和网址。已休眠的标签显示本次浏览中最后一次截下的预览（只保存在内存里）。",
        "Shows a thumbnail, the full title and URL next to the sidebar. Unloaded tabs show the last preview taken this session (kept in memory only)."
      ),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "hoverPreviewDelay",
      type: "number",
      label: t("预览出现前的悬停时间（毫秒）", "Hover delay before the preview (ms)"),
      help: t("100 ~ 3000。预览已经显示时，移到其他标签会立即切换。", "100 – 3000. Once a preview is open, moving to another tab switches immediately."),
      enabledIf: (d) => d.nativeSidebar && d.hoverPreview,
    },
  ];

  // 侧栏元素（外观分页，与实时预览联动）
  const look = [
    {
      key: "topPanels",
      type: "panels",
      label: t("顶栏面板按钮", "Top bar panel buttons"),
      help: t(
        "侧栏顶部那一行的面板按钮：拖动排序，拖到“可添加”或点 － 隐藏。历史、同步的标签页、AI 聊天、密码和扩展侧栏会直接在 Flarefox 侧栏里打开，顶栏一直保留；从菜单或快捷键打开已加进顶栏的侧栏时也一样。标签页始终显示。",
        "Panel buttons in the row at the top of the sidebar: drag to reorder, drag to “Available” or click − to hide. History, synced tabs, AI chatbot, passwords and extension sidebars open inside the Flarefox sidebar, so the top bar stays; opening one of them from a menu or shortcut does the same. Tabs are always shown."
      ),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "maxDepth",
      type: "number",
      label: t("最大视觉缩进层级", "Maximum visual nesting depth"),
      help: t("超过该层级的子标签保持最大缩进，避免标题被挤没。", "Deeper tabs stay at this indent so titles remain readable."),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "showTreeLines",
      type: "toggle",
      label: t("显示树形缩进引导线", "Show tree indent guide lines"),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "showCloseBtn",
      type: "select",
      label: t("关闭按钮显示方式", "Close button visibility"),
      options: [
        ["hover", t("鼠标悬停时显示", "On hover")],
        ["active", t("当前标签及悬停时显示", "Active tab & hover")],
        ["always", t("始终显示", "Always")],
      ],
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "showCloseTreeBtn",
      type: "toggle",
      label: t("显示“关闭此标签及全部子标签”按钮", "Show the “close tab and its child tabs” button"),
      help: t(
        "有子标签的标签在关闭按钮左边多一个按钮，一次关闭它和它下面的全部子标签。显示时机与关闭按钮相同。",
        "Tabs with child tabs get an extra button left of the close button that closes the tab together with all of its child tabs. Shown at the same times as the close button."
      ),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "newTabBtnPos",
      type: "select",
      label: t("新建标签页按钮位置", "New tab button position"),
      options: [
        ["inline", t("紧跟在最后一个标签页之后", "Right after the last tab")],
        ["bottom", t("固定在底部（搜索框上方）", "Pinned to the bottom (above search)")],
      ],
      help: t(
        "固定在底部时，按钮不随标签列表滚动，始终可见。",
        "When pinned to the bottom, the button stays visible and does not scroll with the tab list."
      ),
      enabledIf: (d) => d.nativeSidebar,
    },
    {
      key: "newTabBtnMode",
      type: "select",
      label: t("新建标签页按钮", "New tab button"),
      options: [
        ["child", t("新建子标签页（放在当前标签之下）", "New child tab (under the current tab)")],
        ["root", t("在末尾新建顶级标签页", "New top-level tab at the end")],
        ["both", t("两个按钮并排（各占一半宽度）", "Both buttons side by side (half width each)")],
      ],
      help: t(
        "两种按钮图标不同：↳+ 是子标签页（缩进），▏+ 是末尾的顶级标签页（不缩进）。Ctrl+T 不受影响（仍是子标签页）。",
        "The two buttons have different icons: ↳+ opens a child tab (indented), ▏+ opens a top-level tab at the end (not indented). Ctrl+T is not affected (still a child tab)."
      ),
      enabledIf: (d) => d.nativeSidebar,
    },
  ];

  const px = "px";
  const layout = [
    { section: t("文字", "Text") },
    { key: "fontSizePx", type: "range", min: 9, max: 24, suffix: px, label: t("标题字号", "Title font size") },
    {
      key: "titleWeight",
      type: "select",
      label: t("标题字重", "Title font weight"),
      options: [
        ["300", t("细", "Light")],
        ["400", t("常规", "Regular")],
        ["500", t("中等", "Medium")],
        ["600", t("粗", "Semibold")],
      ],
    },
    { key: "activeBold", type: "toggle", label: t("当前标签页标题加粗", "Bold title for the active tab") },
    {
      key: "titleFade",
      type: "toggle",
      label: t("长标题右侧渐隐", "Fade out long titles"),
      help: t("关闭后改为省略号“…”截断。", "When off, long titles end with an ellipsis instead."),
    },
    { section: t("尺寸与间距", "Size & spacing") },
    { key: "rowHeight", type: "range", min: 16, max: 56, suffix: px, label: t("标签行高", "Row height") },
    { key: "rowGap", type: "range", min: 0, max: 16, suffix: px, label: t("标签之间的间距", "Gap between tabs") },
    { key: "rowRadius", type: "range", min: 0, max: 16, suffix: px, label: t("标签圆角", "Corner radius") },
    { key: "rowPadX", type: "range", min: 0, max: 24, suffix: px, label: t("标签内左右边距", "Inner horizontal padding") },
    { key: "listPadX", type: "range", min: 0, max: 24, suffix: px, label: t("列表与侧栏边缘的距离", "List margin from sidebar edges") },
    { key: "indentPx", type: "range", min: 0, max: 40, suffix: px, label: t("每级树形缩进", "Indent per tree level") },
    { section: t("树形引导线", "Tree guide lines") },
    {
      key: "treeLineColor",
      type: "color",
      label: t("引导线颜色", "Guide line color"),
      help: t("关闭开关时跟随标签文字颜色。", "Follows the tab text color while the switch is off."),
      fallback: "#9aa0a6",
    },
    { key: "treeLineOpacity", type: "range", min: 5, max: 100, suffix: "%", label: t("引导线不透明度", "Guide line opacity") },
    {
      key: "treeLineElbow",
      type: "toggle",
      label: t("显示分支横线（├ └）", "Show branch connectors (├ └)"),
      help: t("关闭后只保留竖线。", "When off, only vertical lines are drawn."),
    },
    { section: t("图标", "Icons") },
    { key: "iconSize", type: "range", min: 10, max: 28, suffix: px, label: t("网站图标大小", "Favicon size") },
    { key: "iconGap", type: "range", min: 0, max: 20, suffix: px, label: t("图标与标题的间距", "Gap between icon and title") },
    { key: "pinnedSize", type: "range", min: 20, max: 48, suffix: px, label: t("固定标签方块大小", "Pinned tab tile size") },
  ];

  const sync = [
    { section: t("Firefox 账号同步", "Firefox Account sync") },
    {
      key: "enabled",
      type: "toggle",
      label: t("通过 Firefox 账号同步 Flarefox 设置", "Sync Flarefox settings with your Firefox Account"),
      help: t(
        "借用 Firefox 官方同步里的“设置”项：侧栏标签与外观布局、配色、标签休眠、历史记录接管、左上角按钮布局会在登录同一账号的设备间同步。标签页本身与树形层级不在同步范围内。",
        "Uses the “Settings” engine of the official Firefox Sync: sidebar tab & layout, colors, tab unloading, history takeover and toolbar button layout sync across devices signed in to the same account. Tabs and their tree structure are not synced."
      ),
    },
    {
      note: t(
        "按单个设置项合并：两台设备分别改了不同的项，两边的修改都会保留；同一项以最后修改的为准（按修改时间，而不是按同步先后）。新设备上从未改过的默认值不会覆盖其他设备。以后新增的设置项会自动加入同步，旧版本设备也不会把它们弄丢。",
        "Merged per setting: if two devices change different settings, both changes are kept; for the same setting the most recent change wins (by modification time, not sync order). Untouched defaults on a new device never overwrite other devices. Settings added in future versions join sync automatically and are preserved by older devices."
      ),
    },
    {
      note: t(
        "Firefox 大约每 10 分钟自动同步一次；侧栏底部最左侧的同步按钮可随时手动同步。",
        "Firefox syncs about every 10 minutes; the sync button at the far left of the sidebar's bottom bar syncs on demand."
      ),
    },
    { action: "sync-now", label: t("立即同步", "Sync now") },
    { action: "sync-prefs", label: t("打开 Firefox 同步设置", "Open Firefox Sync settings") },
  ];

  const newtab = [
    { section: t("新标签页", "New tab page") },
    {
      key: "enabled",
      type: "toggle",
      label: t("启用 Flarefox 新标签页", "Enable the Flarefox new tab page"),
      help: t(
        "启用后，Firefox 设置 → 主页与启动 的“新窗口”“新标签页”里会多出“Flarefox 新标签页”这个选项，选不选由你决定（启用时会问一次）。页面有时钟、搜索框、分组图标和壁纸；分组和图标存在书签“其他书签 / Flarefox 主页”里，随 Firefox 书签同步；外观在页面右下角的齿轮里设置。关闭后选项消失，正在使用的会恢复 Firefox 默认。",
        "Adds “Flarefox new tab page” to Firefox Settings → Home → “New windows” / “New tabs”; whether to use it is your choice (you're asked once when enabling). The page has a clock, search box, grouped shortcuts and wallpaper; groups and shortcuts live in the bookmark folder “Other Bookmarks / Flarefox Home” and sync with your bookmarks; appearance is set with the gear in the page's corner. Turning this off removes the option and gives Firefox its defaults back."
      ),
    },
    { action: "open-ffhome", label: t("打开 Firefox 主页与启动设置", "Open Firefox Home settings"), help: "about:preferences#home" },
    { action: "open-newtab", label: t("预览 Flarefox 新标签页", "Preview the Flarefox new tab page"), help: "about:flarefox-newtab" },
  ];

  const gestures = [
    { section: t("手势", "Gestures") },
    {
      key: "enabled",
      type: "toggle",
      label: t("启用鼠标手势", "Enable mouse gestures"),
      help: t(
        "在网页里按住右键拖动，松开后执行对应的命令。新标签页、Firefox 设置、about: 页面里也能用。按住 Shift 再点右键 = 普通右键菜单。",
        "Hold the right mouse button in a page, draw, release to run the command. Works on the new tab page, Firefox settings and about: pages too. Shift + right click = plain context menu."
      ),
    },
    {
      key: "gestures",
      type: "gestures",
      label: t("手势列表", "Gesture list"),
      help: t("点一个手势修改它，点“+”添加；鼠标移上去点右上角 × 删除。", "Click a gesture to change it, “+” to add one; hover and click × to remove."),
    },
    { section: t("行为", "Behaviour") },
    {
      key: "threshold",
      type: "range",
      min: 4,
      max: 60,
      suffix: "px",
      label: t("灵敏度（鼠标至少移动）", "Sensitivity (minimum movement)"),
      help: t("鼠标每移动这么远才记录一次方向。数值越小越灵敏，但手抖时形状更容易走样。默认 15。", "The direction is sampled every N px. Smaller = more sensitive, but shaky hands distort the shape more easily. Default 15."),
    },
    {
      key: "tolerance",
      type: "range",
      min: 5,
      max: 50,
      suffix: "%",
      label: t("容差（形状允许差多少）", "Tolerance (how different a shape may be)"),
      help: t(
        "画得和保存的形状差多少以内还算同一个手势。太小容易认不出，太大相似的手势容易认错。默认 20。",
        "How far a drawing may differ from the saved shape and still count. Too low misses gestures, too high confuses similar ones. Default 20."
      ),
    },
    {
      key: "wrapTabs",
      type: "toggle",
      label: t("上一个 / 下一个标签页到头后循环", "Previous / next tab wraps around"),
      help: t("按侧栏里显示的顺序切换（跳过折叠起来的子标签）；关掉后到第一个 / 最后一个就停下。", "Follows the sidebar order (folded children are skipped); when off it stops at the first / last tab."),
    },
    { section: t("显示", "Display") },
    { key: "trail", type: "toggle", label: t("画出手势轨迹", "Draw the gesture trail"), help: t("拖动时在网页上画出鼠标走过的线。", "Draws the mouse path over the page while you drag.") },
    { key: "trailWidth", type: "range", min: 1, max: 12, suffix: "px", label: t("轨迹粗细", "Trail width"), enabledIf: (d) => d.trail },
    {
      key: "trailColor",
      type: "color",
      fallback: "#0a84ff",
      label: t("轨迹颜色", "Trail colour"),
      help: t("关闭时跟随 Flarefox 强调色。", "Off = follow the Flarefox accent colour."),
      enabledIf: (d) => d.trail,
    },
    {
      key: "showLabel",
      type: "toggle",
      label: t("显示手势提示", "Show the gesture hint"),
      help: t("拖动时在网页中间显示箭头和将要执行的命令名。", "Shows the arrows and the command name in the middle of the page while you drag."),
    },
  ];

  const update = [
    { section: t("自动检测更新", "Automatic update checks") },
    {
      key: "enabled",
      type: "toggle",
      label: t("定期从 GitHub 检查新版本", "Check GitHub for new versions automatically"),
      help: t(
        "开启后按下方间隔在后台静默检查开源仓库版本；发现新版本时在顶部提醒，并可在侧栏设置按钮上看到圆点提示。",
        "Silently checks the public GitHub repo on the interval below and shows a top banner and sidebar badge when a newer version is available."
      ),
    },
    {
      key: "interval",
      type: "number",
      min: 1,
      unitKey: "intervalUnit",
      units: [
        ["hr", t("小时", "hours")],
        ["day", t("天", "days")],
      ],
      label: t("自动检测间隔", "Check interval"),
      help: t(
        "默认每 1 天检查一次（最小 1 小时）。关闭自动检测后仍可随时点击上方“立即检查更新”。",
        "Checks once per day by default (minimum 1 hour). You can always click “Check for updates” manually even when disabled."
      ),
    },
  ];

  return { discard, history, newtab, gestures, tabs, layout, look, sync, update };
}

/** Render a form into `container`. `draft` is mutated through onChange(key, value). */
function renderModuleForm(container, schema, draft, onChange, onAction) {
  container.replaceChildren();
  if (!draft) return;
  const enabledAll = draft.enabled !== false || !("enabled" in draft);

  for (const f of schema) {
    if (f.section) {
      const h = document.createElement("h3");
      h.className = "form-section";
      h.textContent = f.section;
      container.append(h);
      continue;
    }
    if (f.note) {
      const p = document.createElement("p");
      p.className = "form-note";
      p.textContent = f.note;
      container.append(p);
      continue;
    }

    const row = document.createElement("div");
    row.className = "appearance-row form-row";
    const text = document.createElement("div");
    text.className = "form-text";
    const label = document.createElement("strong");
    label.textContent = f.label;
    text.append(label);
    if (f.help) {
      const help = document.createElement("p");
      help.className = "form-help";
      help.textContent = f.help;
      text.append(help);
    }
    row.append(text);

    const controls = document.createElement("div");
    controls.className = "form-controls";
    const disabled =
      (f.key && f.key !== "enabled" && !enabledAll) || (f.enabledIf && !f.enabledIf(draft));

    if (f.action) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = f.label;
      b.addEventListener("click", () => onAction(f.action));
      label.textContent = "";
      text.prepend(b);
      row.append(controls);
      container.append(row);
      continue;
    }

    if (f.type === "toggle") {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "switch-control";
      b.setAttribute("role", "switch");
      b.setAttribute("aria-checked", String(!!draft[f.key]));
      b.setAttribute("aria-label", f.label);
      b.classList.toggle("selected", !!draft[f.key]);
      b.addEventListener("click", () => onChange(f.key, !draft[f.key], true));
      b.disabled = disabled;
      controls.append(b);
    } else if (f.type === "select") {
      controls.append(makeSelect(f.options, draft[f.key], (v) => onChange(f.key, v, true), disabled));
    } else if (f.type === "number") {
      const input = document.createElement("input");
      input.type = "number";
      const minVal = typeof f.min === "number" ? f.min : 0;
      input.min = String(minVal);
      input.value = String(draft[f.key]);
      input.disabled = disabled;
      input.addEventListener("input", () => onChange(f.key, Math.max(minVal, Number(input.value) || minVal)));
      controls.append(input);
      if (f.unitKey) {
        controls.append(makeSelect(f.units, draft[f.unitKey], (v) => onChange(f.unitKey, v, true), disabled));
      } else if (f.suffix) {
        const s = document.createElement("span");
        s.textContent = f.suffix;
        controls.append(s);
      }
    } else if (f.type === "color") {
      // 值为空 = 跟随默认；开关打开后才可选色
      const custom = !!draft[f.key];
      const picker = document.createElement("input");
      picker.type = "color";
      picker.value = draft[f.key] || f.fallback || "#888888";
      picker.disabled = disabled || !custom;
      picker.addEventListener("input", () => onChange(f.key, picker.value));
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "switch-control";
      sw.setAttribute("role", "switch");
      sw.setAttribute("aria-checked", String(custom));
      sw.setAttribute("aria-label", f.label);
      sw.classList.toggle("selected", custom);
      sw.disabled = disabled;
      sw.addEventListener("click", () => onChange(f.key, custom ? "" : picker.value, true));
      controls.append(picker, sw);
    } else if (f.type === "range") {
      row.classList.add("-range");
      const range = document.createElement("input");
      range.type = "range";
      range.min = String(f.min);
      range.max = String(f.max);
      range.step = String(f.step || 1);
      range.value = String(draft[f.key]);
      range.disabled = disabled;
      const num = document.createElement("input");
      num.type = "number";
      num.className = "range-number";
      num.min = String(f.min);
      num.max = String(f.max);
      num.value = String(draft[f.key]);
      num.disabled = disabled;
      const clamp = (v) => Math.min(f.max, Math.max(f.min, Math.round(Number(v))));
      range.addEventListener("input", () => {
        num.value = range.value;
        onChange(f.key, clamp(range.value));
      });
      num.addEventListener("input", () => {
        if (num.value === "" || !Number.isFinite(Number(num.value))) return;
        const v = clamp(num.value);
        range.value = String(v);
        onChange(f.key, v);
      });
      num.addEventListener("change", () => {
        num.value = range.value;
      });
      controls.append(range, num);
      if (f.suffix) {
        const s = document.createElement("span");
        s.className = "range-suffix";
        s.textContent = f.suffix;
        controls.append(s);
      }
    } else if (f.type === "text") {
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 8;
      input.value = draft[f.key];
      input.disabled = disabled;
      input.addEventListener("input", () => onChange(f.key, input.value));
      controls.append(input);
    } else if (f.type === "panels") {
      row.classList.add("-wide");
      if (typeof window.flarefoxRenderPanelChoices === "function") {
        window.flarefoxRenderPanelChoices(controls, draft[f.key], (v) => onChange(f.key, v, true), {
          isZh: document.documentElement.lang !== "en",
          disabled,
        });
      }
    } else if (f.type === "gestures") {
      row.classList.add("-wide", "-gestures");
      if (typeof window.flarefoxRenderGestureList === "function") {
        window.flarefoxRenderGestureList(controls, draft[f.key], (v) => onChange(f.key, v, true), {
          isZh: document.documentElement.lang !== "en",
          disabled,
          threshold: draft.threshold,
          tolerance: draft.tolerance,
        });
      }
    } else if (f.type === "textarea") {
      row.classList.add("-wide");
      const ta = document.createElement("textarea");
      ta.rows = 4;
      ta.spellcheck = false;
      ta.value = draft[f.key];
      ta.disabled = disabled;
      ta.addEventListener("input", () => onChange(f.key, ta.value));
      controls.append(ta);
    }
    row.append(controls);
    container.append(row);
  }
}

function makeSelect(options, value, onSelect, disabled) {
  const sel = document.createElement("select");
  for (const [v, label] of options) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = label;
    o.selected = v === value;
    sel.append(o);
  }
  sel.disabled = disabled;
  sel.addEventListener("change", () => onSelect(sel.value));
  return sel;
}
