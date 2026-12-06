<p align="center">
  <strong><a href="https://sanhua1.github.io/flarefox/">Flarefox 官网与交互演示</a></strong>
</p>

<p align="center">
  <img src="payload/profile/chrome/settings/icons/flarefox.svg" width="128" height="128" alt="Flarefox logo" />
</p>

<h1 align="center">Flarefox</h1>

<p align="center">
  把 Firefox 改造成“左上角一个角落 + 原生树形标签侧栏”的浏览器。<br />
  不换浏览器、不装扩展，一条命令安装。
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b>
</p>

---

<p align="center">
  <img src="docs/images/screenshot.png" alt="Flarefox：左上角集中的浏览器控件、原生树形标签侧栏与 Flarefox 设置页" />
  <br />
  <sub>左上角是集中的浏览器控件，下面是原生树形标签侧栏，右边是 Flarefox 设置页。</sub>
</p>

## 它做了什么

Flarefox 不是新浏览器，也不是扩展。它通过 [fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig)
在 Firefox 的特权界面层运行，直接改造 Firefox 自己的界面：

- **左上角集中布局**：后退 / 前进 / 刷新、地址栏、下载、扩展按钮都收进左上角的紧凑区域，
  顶部不再横着一整条工具栏，屏幕留给网页。
  点开窄地址栏时，长网址会折行完整显示，参数一行一个列出来；utm_*、fbclid 这类跟踪参数会被标出，复制前可一键去掉。
- **原生树形标签侧栏**：自带的树形标签（父子层级、折叠、拖拽整棵子树、一键关闭整枝、固定标签、搜索、最近关闭），
  直接用 Firefox 内部的标签数据，不经过扩展沙盒，没有启动闪烁，重启后层级完整保留。
- **侧栏书签面板**：侧栏顶部一键（或 Ctrl+B）在标签页和书签之间切换。用的就是 Firefox 原生书签，
  右键菜单、编辑、拖拽排序都和原版一致；可以把标签直接拖进书签。
- **自动休眠标签页**：按时间或名单自动卸载后台标签，省内存；正在播放声音、填写表单、固定的标签会被保护。
  标签右键菜单里还有“立即休眠 / 不要自动休眠 / 永不休眠此网站”。
- **全页历史记录** `about:flarefox-history`：按日 / 月浏览、日历、站点筛选、全文搜索、批量删除，
  可选择接管 Ctrl+H、Ctrl+Shift+H 和工具栏的历史按钮。
- **新标签页** `about:flarefox-newtab`（可选；默认在 Firefox 设置里提供，用不用由你选）：大时钟 + 日期 + 农历、搜索框（按 Tab 在你选定的引擎之间切换）、
  分组图标（存成普通书签，随 Firefox 同步）、壁纸（必应每日一图 / 网络图片，选一张图片会自动上传到公共图床并填好链接；可调模糊和遮罩）。
  它不会自己替换任何东西：到 Firefox 设置 → 主页与启动 的“新窗口”“新标签页”里选择“Flarefox 新标签页”才会使用（不想看到这个选项，在 Flarefox 设置 →「新标签页」里关掉）。
- **鼠标手势**：按住右键画：左 / 右 = 后退 / 前进，上 / 下 = 侧栏里的上一个 / 下一个标签，逆时针画圈 = 刷新，画叉 = 关闭标签，
  先左再上 / 先左再下 = 滚到顶部 / 底部。按形状相似度识别，斜线、弧线都行，画得不标准也能认。所有页面都能用，包括新标签页和
  Firefox 自带的 `about:` 页面（扩展进不去的地方）。在设置里直接画出手势来修改，共 22 个命令。交互参考 Gesturefy（没有使用它的代码）。
- **设置页**：「外观」一页搞定按钮布局、配色（默认跟随 Firefox 主题色）和侧栏像素级布局，左侧是与真实左上角 + 侧栏一模一样的实时预览，可直接拖按钮、拖分隔条改宽度；另有休眠、历史、新标签页、手势、同步、更新。
- **设置同步**：登录 Firefox 账号后，Flarefox 的设置随 Firefox 同步在多台电脑间自动合并（按每一项的修改时间）。
- **固定标签页同步**：在一台电脑上固定的网站，会出现在其他电脑的固定标签页里（点到才加载），顺序也一致；取消固定也会同步（标签页留着不关）。同样走 Firefox 同步，大约 10 分钟一次，或手动点“立即同步”。
- **自动检测更新与一键更新**：默认每天检查一次 GitHub 上的最新版本号（检测间隔可在设置页「更新」里自定义或关闭）；发现新版本时会在页面顶部横幅和侧栏设置图标上提示，点“立即更新”确认后自动打开终端运行官方安装脚本完成更新。

界面语言跟随 Firefox：中文 Firefox 显示中文，其他语言显示英文。

## 安装前

1. 安装 [Firefox](https://www.mozilla.org/firefox/)（正式版）。没打开过也没关系，安装脚本会自动创建配置文件。
2. **如果装了 Sidebery，必须先卸载**（Firefox 菜单 → 扩展和主题 → Sidebery → 移除）。
   Flarefox 自带树形标签侧栏，两者会抢同一个侧栏，所以安装脚本检测到 Sidebery 会直接停止。
3. 如果在用鼠标手势扩展（如 Gesturefy），请先停用，否则两边会同时响应同一个拖动。
4. 安装时 Firefox 会被自动关闭并在装完后重新打开。关闭是正常退出，标签页会话会保存；
   如果你的 Firefox 没有开启“打开先前的窗口和标签页”，重新打开后可以在“历史 → 恢复先前的会话”找回。

## 一键安装

### Windows 10 / 11

打开 **PowerShell**（不需要管理员），粘贴运行：

```powershell
irm https://raw.githubusercontent.com/sanhua1/flarefox/main/install.ps1 -OutFile $env:TEMP\flarefox-install.ps1; powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\flarefox-install.ps1
```

Firefox 装在 `C:\Program Files` 时会弹出一次 UAC 确认（用于写入两个启动文件）。

### macOS

打开“终端”，粘贴运行：

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash
```

如果提示 macOS 阻止修改 Firefox.app：到“系统设置 → 隐私与安全性 → App 管理”允许“终端”，再运行一次。

### Linux

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash
```

支持 Mozilla 官方压缩包和发行版原生包（写入程序目录时会要求 `sudo` 密码）。
**不支持 Snap / Flatpak 版 Firefox**（沙盒里的程序目录只读，无法加载 Flarefox）。

## 安装脚本做了什么

全程自动，不需要回答任何问题：

1. 找到 Firefox 和你正在使用的配置文件（从没启动过的话，会在后台启动一次来创建）。
2. 检查扩展冲突：
   - 装了 **Sidebery** → 打开扩展管理页并**停止安装**，卸载后再运行。
   - 发现其他可能冲突的扩展 → **只提示，不阻止**：
     - 标签休眠类（如 Auto Tab Discard）：与 Flarefox 自动休眠重复，建议二选一；
     - 其他标签侧栏（如 Tree Style Tab）：与 Flarefox 树形侧栏重复；
     - 历史记录类：可能同样接管 Ctrl+H。
3. 正常关闭 Firefox（不会强制结束进程）。
4. 把要替换的文件备份到 `<配置文件>/flarefox-backups/<时间>/`。
5. 安装文件、在 `user.js` 写入一个带标记的设置块（重复安装只会替换这个块，不动你自己的设置）、清除启动缓存。
6. 重新打开 Firefox。

只检查不安装：

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash -s -- --check
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\flarefox-install.ps1 -CheckOnly
```

## 使用

- **设置**：右键左上角区域 → “Flarefox 设置”，或点侧栏底部的齿轮。
- **历史记录**：Ctrl+H（可在设置里关闭接管），或侧栏底部的时钟按钮。
- **最近关闭的标签页**：侧栏底部的回收站按钮。
- **新标签页**：到 Firefox 设置 → 主页与启动 里选择（默认已提供，Flarefox 设置 →「新标签页」可关掉这个选项）；外观在页面右下角的齿轮里设置，右键图标可编辑。
- **鼠标手势**：在网页里按住右键画，松开执行；Shift + 右键始终是普通右键菜单。Flarefox 设置 →「手势」里点一个手势可以重画或换命令。
- **临时关闭 Flarefox**：设置页右上角的总开关（见下文）。

## 更新与修复

Flarefox 会按设定的间隔（默认每天一次）检测新版本；有更新时可直接点顶部提示条或设置页「更新」里的**立即更新**，确认后会自动打开终端运行官方安装脚本。也可以随时手动再运行一次同样的安装命令——每次都会重新检测、重新备份、安装最新版本。

Firefox 大版本更新偶尔会覆盖程序目录里的两个启动文件，导致 Flarefox 消失——再运行一次安装命令就能修复。

## 开启、关闭与卸载

Flarefox 装好后有三种状态：

| 状态 | 怎么切换 | 效果 |
|---|---|---|
| **开启** | 默认 | 全部功能生效 |
| **关闭** | Flarefox 设置页右上角的总开关 → “立即重启并关闭” 或 “下次启动时关闭” | Firefox 恢复原样：左上角布局、树形侧栏、自动休眠、历史接管全部停用，侧栏相关的 Firefox 设置还原为默认值。Flarefox 的设置会保留，文件仍在 |
| **卸载** | 运行卸载命令（见下） | 删除 Flarefox 的全部文件和设置，Firefox 回到安装前的样子 |

关闭后要重新开启：在 Firefox 工具栏空白处点右键 → **开启 Flarefox（重启 Firefox）**。重新运行安装命令也会自动开启。

### 卸载

macOS / Linux：

```bash
curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | bash -s -- --uninstall
```

Windows（PowerShell）：

```powershell
irm https://raw.githubusercontent.com/sanhua1/flarefox/main/install.ps1 -OutFile $env:TEMP\flarefox-install.ps1; powershell -NoProfile -ExecutionPolicy Bypass -File $env:TEMP\flarefox-install.ps1 -Uninstall
```

卸载脚本同样全自动：正常关闭 Firefox → 备份 → 删除程序目录的两个启动文件（只删 fx-autoconfig 的）、
配置文件里 Flarefox 的文件（`userChrome.css` 只在确认是 Flarefox 的时才删）、`user.js` 里的 Flarefox 设置块、
以及 `prefs.js` 里 Flarefox 写入的偏好 → 重新打开 Firefox。你自己的 `userContent.css`、其他脚本和设置不会动。

- 想以后重装时保留 Flarefox 的设置：macOS / Linux 加 `--keep-settings`，Windows 加 `-KeepSettings`。
- 备份目录 `<配置文件>/flarefox-backups/` 不会被删除，确认不需要后可以手动删掉（配置文件位置见 `about:profiles`）。
- 标签页的树形层级记录在 Firefox 会话里，卸载后不再使用，也不会影响 Firefox。

## 安装了哪些文件

```text
Firefox 程序目录
├── config.js                        fx-autoconfig 启动文件
└── defaults/pref/config-prefs.js

Firefox 配置文件
├── user.js                          Flarefox 设置块（启用 userChrome 与脚本）
├── prefs.js                         Flarefox 自己的设置，以及开启时需要的侧栏偏好
└── chrome/
    ├── userChrome.css
    ├── platform-windows-linux.css   Windows / Linux 窗口按钮
    ├── JS/LeftChrome.uc.js          界面主脚本
    ├── settings/                    设置页、树形侧栏、休眠、历史、同步模块
    └── utils/                       fx-autoconfig 运行时
```

## 高级选项（环境变量）

| 变量 | 作用 |
|---|---|
| `FLAREFOX_PROFILE` | 指定配置文件目录（默认：正在运行的配置文件，否则 Firefox 的默认配置文件） |
| `FLAREFOX_REF` | 安装某个分支或标签，例如 `v0.7.4`（默认 `main`） |
| `FLAREFOX_REPO` | 从其他仓库安装（默认 `sanhua1/flarefox`） |
| `FLAREFOX_FIREFOX_APP` | macOS：Firefox.app 路径 |
| `FLAREFOX_FIREFOX_ROOT` | Windows / Linux：Firefox 程序目录 |

例：`curl -fsSL https://raw.githubusercontent.com/sanhua1/flarefox/main/install.sh | FLAREFOX_REF=v0.7.4 bash`

## 兼容性

| 系统 | 状态 |
|---|---|
| Windows 11 + Firefox 160 | 日常使用 |
| macOS + Firefox 156 | 日常使用 |
| Linux | 安装脚本已实现，界面尚未完整测试，欢迎反馈 |

Flarefox 使用 Firefox 内部接口，Firefox 大版本更新后可能需要跟进修复。

## 安全说明

fx-autoconfig 让脚本以浏览器自身的权限运行，因此请只从你信任的来源安装，安装前可以先阅读
[`install.sh`](install.sh) / [`install.ps1`](install.ps1) 和 `payload/` 里的代码。
Windows 命令里的 `-ExecutionPolicy Bypass` 只对这一次 PowerShell 进程生效，不会修改系统的执行策略。
自动检测更新开启时，只会按设定间隔读取 GitHub 仓库的 `VERSION` 文件（可在设置页「更新」里关闭；设置同步走的是 Firefox 自己的同步服务）；Flarefox 不收集也不上传任何个人数据。

## 许可

Flarefox 使用 [Apache License 2.0](LICENSE)。内置的 fx-autoconfig 运行时使用 MPL 2.0，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

Flarefox 是独立的个人项目，与 Mozilla、Zen Browser、Sidebery 均无关联。“Firefox”是 Mozilla 基金会的商标。
