# site/ —— 项目官网（GitHub Pages）

纯静态页面，没有构建框架、不加载外部字体或脚本。**演示里的界面就是真实的 Flarefox 界面**：
侧栏用的是浏览器里同一份 `sidebar.css` / `sidebar.html` / `tab-row.mjs`，只是数据换成演示用的标签（和设置页「外观」里的预览同一做法）。

正式网址 `https://sanhua1.github.io/flarefox/`，由开源库 `sanhua1/flarefox` 的 GitHub Pages 工作流部署。

## 本地预览

```bash
node tools/serve-site.mjs        # http://localhost:8173/
```

演示用 ES 模块和同源 iframe，**必须走 http**，双击 `index.html` 打开时演示是空的。

## 结构

```
index.html              全部文字（英文写在 HTML，中文写在 data-zh 属性）+ 各段骨架
assets/css/site.css     官网本身的样式（浅色暖调、大字留白）
assets/js/engine.js     window.FX：播放时间轴、可见性和暂停控制、演示窗口缩放与挂载
assets/js/i18n.js       中英切换（data-zh ↔ data-en，localStorage 记住，?lang=zh|en 可强制）
assets/js/showcase.js   功能页签、当前选中项、移动端说明和桌面预览叠放
assets/js/scene-*.js    每段演示一个文件：把播放进度换算成演示窗口的状态（标签列表、悬停、拖动、菜单、光标……）
assets/js/main.js       接线：图标、语言、安装页签、复制按钮、“更多功能”卡片的小动画
demo/window.html        演示用的 Flarefox 窗口：左上角按真实界面实测重建 + 真实侧栏 iframe + 网页区，
                        以及地址栏展开（真实 urlbar-full.css）、手势轨迹与提示、标签右键菜单、模拟光标
demo/window-demo.mjs    window.flarefoxWindow.render(state)：画一帧；rectOf(spec) 给光标找目标
demo/sidebar.html       真实侧栏（加载 ffx/sidebar/sidebar.css）
demo/sidebar-demo.mjs   window.flarefoxDemo.render(state)：用 tab-row.mjs / tree-logic.mjs / panel-bar.mjs 渲染演示标签
demo/demo-theme.mjs     演示窗口的深色 / 浅色配色：用真实的 appearance-palette.mjs 算出窗口与侧栏的 CSS 变量
ffx/                    生成的目录：node tools/build-site.mjs 从 browser/ 复制的真实源码 + Firefox 图标（MPL-2.0），不要手改
assets/img/flarefox.svg logo（从 browser/.../settings/icons/flarefox.svg 复制，改 logo 时两边一起改）
assets/img/demo/       官网演示专用的扩展图标和固定标签页图标
```

## 和真实界面保持一致

- 改了浏览器里的侧栏、`urlbar-full.css`、`urlbar-url-logic.mjs`、`gesture-logic.mjs` 之后，运行 `node tools/build-site.mjs`
  同步到 `ffx/`（`--check` 只检查是否过期）。
- 左上角的位置尺寸、配色来自真实界面的实测：`bash tools/dev-eval.sh tools/checks/site-reference.js out.json`；
  右键菜单的项目来自 `tools/checks/site-reference-menu.js`。界面改了布局或默认按钮后重新测量，再改 `demo/window.css`、`demo/window-demo.mjs`。
- 配色用作者本人的 Flarefox（深灰底 + 玫红强调色），按钮与侧栏布局用新装的默认值（`DEFAULT_ROW1_ACTION_IDS`、`DEFAULT_QUICK_ACTION_IDS`、`TABS_DEFAULTS`）。
- 顶栏的 ☾ / ☀ 按钮切换演示窗口的深色 / 浅色（官网本身始终是浅色；默认深色，localStorage `flarefox-demo-theme` 记住，`?theme=light` 可强制）。
  两套颜色都由 `demo/demo-theme.mjs` 调真实的 `resolveFlarefoxPalette` 算出：深色 = 作者的外观设置；浅色 = Firefox 自带“浅色”主题
  （它不声明颜色，Flarefox 走浅色兜底）+ 同样的玫红强调色。变量按 LeftChrome / sidebar.mjs 的映射方式写入；Firefox 图标是烘焙成白色的，浅色下用 `filter: invert(0.92)` 压暗。
  截图：`node tools/checks/site-shots.mjs --theme light`。
- 扩展栏的 Tampermonkey、uBlock Origin、Bitwarden 和 Dark Reader，以及固定区的 Claude、ChatGPT 和 Gemini，均为官网演示数据。
- 网页区里的内容是普通网页的示意，不是浏览器界面。

## 演示图标来源

- 扩展栏使用 Simple Icons 16.39.0 的图标，按演示窗口的深浅色调整着色。 [来源](https://github.com/simple-icons/simple-icons/tree/16.39.0) · [CC0 许可](third-party/simple-icons-LICENSE.txt)
- 固定标签页使用 Lobe Icons 1.107.0 的 Claude、OpenAI 和 Gemini 图标。ChatGPT 图标加了浅底以适配两种窗口主题。 [来源](https://github.com/lobehub/lobe-icons) · [MIT 许可](third-party/lobe-icons-LICENSE.txt)

## 演示怎么工作

- 首页先显示 Flarefox 的完整界面，然后循环演示 Firefox 的顶部工具栏如何移到左上角、横排标签如何变成侧栏树。
- 功能区桌面端左边是功能列表，右边是叠放的演示窗口。窄屏用横向页签、当前功能说明和单个窗口。功能窗口进入视口后，从树形标签开始自动轮播四项。点选功能会从头播放，焦点留在页签或面板内时暂缓自动切换。
- `engine.js` 只推进可见的播放区域。切走页面或把演示滚出视口时暂停计时，回来接着播放。两个播放按钮控制同一个暂停状态。
- `scene-*.js` 定义 `update(p)`、总时长和静止帧 `still`。自动和手动播放都走完整时间轴。系统开启“减少动态效果”时，官网外层的过渡和装饰动画会停用，产品演示用自己的暂停按钮控制。演示窗口按 `data-w` / `data-h` 的设计比例缩放。
- 页签切换与预览叠放逻辑移植自 Zen Browser 官网的 `Features.astro`，使用 MPL-2.0。完整许可放在站点内。 [上游源码](https://github.com/zen-browser/www/blob/ef21825aad32d60aa6fa2b4215d734bc426881cd/src/components/Features.astro) · [许可](third-party/zen-browser-www-LICENSE.txt)

## 发布与验证

```bash
node tools/build-site.mjs --check
node tools/checks/site-shots.mjs --verify
node tools/checks/site-shots.mjs --url https://sanhua1.github.io/flarefox/ --verify
node tools/checks/site-shots.mjs --lang zh --reduced '#demo-tree' '#demo-discard'
node tools/checks/site-shots.mjs --width 390 --height 844 --lang en --theme light --verify --reduced
```

从开发库运行 `bash tools/publish-release.sh "chore(site): update website" --site-only --push` 更新开源库的站点、Pages 工作流和两份 README。主分支的站点或工作流有改动时会自动部署。

截图默认写到系统临时目录 `flarefox-site-shots/`。给选择器加 `@毫秒数` 可以指定切换后多久截图，如 `'#demo-urlbar@3300'`。`--verify` 额外检查首屏自动播放和标签飞动的中间帧、扩展栏和固定标签图标、功能轮播、页签和键盘、双语、深浅色、播放重启和暂停逻辑。版本号写在 `index.html` 的 `data-version`，发版时手动更新。
