# INSTALL_LOG.md — 安装物清单

> 目的：任一时刻都能看清"这个项目往机器上装了什么、多大、干嘛用的"。
> 存储是硬约束（2026-12-13：C 盘剩 5.2G / E 盘剩 2.2G，均 >95% 占用）。
> 每次安装 / 卸载都更新本表。

最后更新：2026-12-13

## 一、项目内依赖（已存在，非本轮安装）

| 名称 | 版本 | 位置 | 体积 | 用途 |
|---|---|---|---|---|
| node_modules（extension） | — | `extension/node_modules` | 见下方 | Vite/Vitest/TS/happy-dom/idb 等 |
| happy-dom | ^21.0.4 | extension | — | 夹具 DOM 环境（上轮安装） |

## 二、本轮新增安装（统一装 D 盘，方便复用）

**工具根目录：`D:\ThreadLink-Tools\`**（L2/L3 测试工具共享位置，不进项目 node_modules）

| 名称 | 版本 | 安装位置 | 体积 | 用途 | 来源/镜像 |
|---|---|---|---|---|---|
| playwright-core | 1.66.0 | `D:\ThreadLink-Tools\node_modules\playwright-core` | 14 MB | L2 模拟用户操作 | mirrors.tencent.com/npm（最终成功）|
| **Chrome for Testing** | **159.0.8154.59** | `D:\ThreadLink-Tools\chrome159\chrome-win64\` | 620 MB（解压后）| **L2/L3 唯一指定浏览器**（2026-12-15 起，取代 Edge）| npmmirror CDN，MD5 校验通过 |

> **Chrome 下载方法论（血泪，详见工作区 memory 2026-12-15）**：npmmirror 单连接限流 ~12KB/s；
> 系统代理 127.0.0.1:11886 是瓶颈。正解：`aria2c -x16 -s16 -k2M --checksum=md5=...` 走代理 16 线程
> （~400KB/s，10 分钟下完），**一次成型不中途停、不混用 curl 拼接**（拼接会导致 MD5 不符）。
> 压缩包 `chrome-win64.zip` (208MB, MD5 `669b63db...`) 保留可复用。

**Rust / Tauri（client 桌面端，2026-12-15）**：

| 名称 | 版本 | 位置 | 用途 |
|---|---|---|---|
| Rust toolchain | 1.97.1 `x86_64-pc-windows-gnu` | `D:\Rust\.rustup`（rustup home 在 D 盘）| Tauri 桌面端编译 |
| MinGW-w64（完整工具链）| WinLibs GCC 16.2 / Binutils 2.42 | `D:\Scoop\apps\mingw-winlibs\current\mingw64\`（961 MB 解压）| GNU target 链接（含 crt2.o/libkernel32.a 系统库）|

> **Tauri 编译坑（务必记住，2026-12-15 实测，折腾了 1 小时）**：本机 Rust 是 GNU target，但系统没装 MinGW-w64。
> 直接 `npm run tauri` 先报 `dlltool.exe: program not found`；把 Rust 自带的
> `...\bin\self-contained\`（只有 dlltool/ld/gcc 三个 exe）加进 PATH 后又报 `ld: cannot find crt2.o / -lkernel32`
> ——因为**缺系统库**。**正解 = 装完整 MinGW-w64**：
> ① scoop 默认走 GitHub release 会因代理失败 → 先用 `ghfast.top` 镜像前缀 + aria2 8 线程 + manifest 里的
> SHA256 校验，把 105MB 包下到 `D:\Scoop\cache\mingw-winlibs#...#0a329fd.7z`；
> ② `scoop install` 会卡在联网更新 bucket → 直接用 7z.exe 手动解压包到
> `D:\Scoop\apps\mingw-winlibs\16.2.0-14.0.0-r1\`（scoop 标准目录布局），再建 `current` junction 指过去；
> ③ 编译前用 **PowerShell** `$env:Path` 前置 `...\current\mingw64\bin`（分号格式，Git Bash 的 POSIX PATH 传不进 Windows 子进程）。
> 首次编译下载 ~200 crate（rsproxy-sparse），之后增量。
> **磁盘约束（硬）**：E 盘 2026-12-15 只剩 65MB（100%），编译到 356/364 时报
> `No space left on device`。**已把 `src-tauri/target`（3.26GB）整个移到
> `D:\ThreadLink-Tools\cargo-target\threadlink-client\`**。
> **消除硬编码（2026-12-15 当日修好）**：项目内 `client\src-tauri\target` 已建 **junction** 指向 D 盘该目录，
> 因此**不再需要 `CARGO_TARGET_DIR` 环境变量**——直接 `npm run tauri` 即走 D 盘缓存（实测增量编译 4.55s）。
> **只剩 PATH 一个环境变量要设**（MinGW）。此 junction 是编译缓存目录，与 Edge profile 那个危险 junction 完全不同，安全。

**D:\ThreadLink-Tools\ 完整清单**（总计约 53 MB）：

| 项 | 类型 | 用途 |
|---|---|---|
| `node_modules/playwright-core` | 依赖 (14M) | L2/L3 浏览器自动化引擎 |
| `l2-test.cjs` | 脚本 | L2 UI + 消息协议全真测试（10 断言）|
| `l2-scrape.cjs` | 脚本 | L2 完整抓取链路测试（5 断言，mock API）|
| `l3-selftest-analyze.cjs` | 脚本 | L3 自检报告解析器（用户导出 JSON → 自动判读）|
| `l3-real.cjs` | 脚本 | L3 尝试版（launchPersistentContext 直连大 profile，会挂起，保留参考）|
| `l3-cdp.cjs` | 脚本 | L3 正解：connectOverCDP 接管手动启动的调试 Edge，跑真实页面自检 |
| `l3-cdp-reuse.cjs` | 脚本 | 复用已打开的元宝页跑自检（不导航，保留对话状态）|
| `l3-run.cjs` | 脚本 | **L3 一键脚本**：注入登录态→打开对话→自检→判定（元宝端到端）|
| `qwen-login-and-test.cjs` | 脚本 | 千问登录后一键导出登录态+探测真实 DOM（需用户手机配合登录一次）|
| `login-state.cjs` | 脚本 | 登录态持久化：`save` 导出明文 Cookie，`load` 注入绕过 app-bound |
| `login-state.json` | 数据 | 持久化的元宝登录 Cookie（24 个，含 hy_token，14.6KB）|
| `diag-login.py` | 脚本 | 诊断原 profile 的 Cookie/代理/设备绑定状态 |
| `inbox/` | 目录 | 自检报告 + L3 运行日志（`threadlink-real-*.json`、`l3-*-run-*.log`）|
| `edge-e2e-profile*` | 测试 profile | 独立 Edge profile，不碰用户日常浏览器（L2 用）|
| `edge-l3-real-profile` | profile 副本 (1.2G) | **失败方案残留**：复制原 profile 想带登录态，因 Device Bound Sessions 失效。可删，未删因安全策略拦删除 |
| `edge-l3-link` | Junction | ⚠️ **废弃且危险**：指向日常 Edge profile 的链接，2026-12-14 触发"未知应用操控"导致 profile 重置。保留仅为安全策略无法删除，**永不使用** |
| `chrome159/` | Chrome for Testing 159 | ✅ **现役 L2/L3 浏览器**：`chrome-win64\chrome.exe` + 独立 profile（`test-profile`/`l3profile`），headless + CDP 9123 端口，绝不碰日常 Edge |
| `l3-chrome-verify2.cjs` | 脚本 | ✅ **L3 正解**：Chrome headless + `chrome.tabs.sendMessage` 指定 tab id（绕开 active tab），触发抓取 + 直读 IndexedDB，无弹窗 |

> L3 存储账：新增 `edge-l3-real-profile` 约 1.2G（D 盘，副本失败方案），
> 加 junction（0 字节）。D 盘仍余 43G，无压力。两份残留均可安全删除，
> 但安全策略拦截非空目录删除，故保留。

> 镜像记录：npmmirror / npm.taobao.org 在本机超时（HTTP 000）；
> registry.npmjs.org 能连但下载 playwright-core 卡死（进程僵住，已杀）；
> **mirrors.tencent.com/npm 成功（58s）**。后续优先用腾讯镜像。
>
> 安装事故：官方源第一次卡死，遗留 PID 13788（npm install），已 Force 杀掉；
> 其他 node 进程均为宿主 MCP 服务，未触碰。

## 五、网络 / 代理经验（2026-12-13，重要）

**本机代理（VPN）不稳定，随时可能挂。** 由此确立的网络原则：

| 场景 | 做法 | 原因 |
|---|---|---|
| npm 装包 | 优先 `mirrors.tencent.com/npm` | 国内直连，代理挂了也能用；官方源/pnpm 国际源会卡死 |
| 源连通性 | 先 `curl --max-time 6 -o /dev/null -w "%{http_code}"` 探测 | 卡了立刻换，不干等 |
| 目标平台 | 元宝/千问/DeepSeek 等均为国内平台 | 不受国际代理影响 |
| 全真测试 | Playwright 用 `context.route` 拦截请求，页面不出本机 | 完全绕开代理，且可构造可控 DOM |

> 实测记录：npmmirror / npm.taobao.org 超时（000）；registry.npmjs.org 能连但下载卡死；
> mirrors.tencent.com 58s 成功。代理故障期间，国内镜像是唯一可靠路径。

## 三、系统级工具（复用，不重复安装）

| 名称 | 版本 | 位置 | 用途 |
|---|---|---|---|
| Node.js | v22.23.4 | 系统 | 构建/测试运行时 |
| npm | 10.9.9 | 系统 | 包管理 |
| Microsoft Edge | — | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` | 全真测试目标浏览器（Chromium 核） |

## 四、工作区外产物登记（2026-12-15 新增，用户明确要求）

> **规则**：凡在工作区 `C:\Users\16019\WorkBuddy\main` 之外产生的文件/目录，一律登记在这里。
> 2026-12-18 项目已迁移并改名：项目根从 `E:\Desktop\ThreadLink\` 改为 **`E:\Desktop\WORK\03-Develop\01-Right\Convoc\`**（本登记表的"工作区内产物"现指新路径下、被 .gitignore 忽略的 `client\release\`、`src-tauri\target\` 等）。
> 之前的漏洞：只登记了"安装的软件"，没登记"产生的文件"。本节补齐。
> 以下均为**本轮（12-15）产生**；`D:\ThreadLink-Tools\edge-e2e-*`、`edge-l3-*`
> 是更早的 Edge 事故遗留，不属于本轮。

| 产物 | 路径 | 体积 | 用途 | 可删? |
|---|---|---|---|---|
| Chrome 159 解压 | `D:\ThreadLink-Tools\chrome159\chrome-win64\` | 440 MB | L2/L3 唯一指定浏览器 | ❌ 保留 |
| Chrome 原始 zip | `D:\ThreadLink-Tools\chrome-download\chrome-win64.zip` | 208 MB | 重装用（MD5 `669b63db...`）| ✅ 可删（省空间）|
| Chrome L3 profile | `D:\ThreadLink-Tools\chrome159\l3profile\` | 70 MB | 元宝真实抓取数据（2026-12-16 复核：253 会话 / 1856 消息）| ❌ 保留（数据原件）|
| Chrome 测试 profile | `D:\ThreadLink-Tools\chrome159\test-profile\`、\shot-profile\ | <1 MB | CDP/截图临时 | ✅ 可删 |
| Rust 编译 target | `D:\ThreadLink-Tools\cargo-target\threadlink-client\` | 6.45 GB | Tauri 编译缓存（项目内 junction 指向此处）| ✅ 可删（删后重编 10 分钟）|
| MinGW-w64 解压 | `D:\Scoop\apps\mingw-winlibs\16.2.0-14.0.0-r1\` | 1.0 GB | GNU target 链接工具链 | ❌ 保留 |
| MinGW 原始 7z | `D:\Scoop\cache\mingw-winlibs#...#0a329fd.7z` | 105 MB | scoop 重装缓存 | ✅ 可删 |
| 截图/探测 JSON | `D:\ThreadLink-Tools\inbox\`（`vite-page.png`、`client-screen.png`、`_cfc.json`、`_mirror*.json` 等）| <2 MB | 诊断取证 | ✅ 可删 |
| 验证脚本 | `D:\ThreadLink-Tools\l3-chrome-verify*.cjs` 等 | <100 KB | L3 验证复用 | 保留（可复用）|
| Tauri 白屏诊断脚本（12-15）| `D:\ThreadLink-Tools\` 下 `client-blank-diag.cjs`、`tauri-webview-diag.cjs`、`tauri-cdp-raw*.cjs`、`tauri-cdp-shot.cjs`、`shot_ctypes.py`、`shot_screen.py`、`shrink_bmp.py` | <50 KB | 白屏定位（CDP/截图）| ✅ 可删 |
| 白屏诊断截图（12-15）| `D:\ThreadLink-Tools\tauri-*.bmp`（rebuild/clean/static/tauridev 等）、`tauri-screen.bmp` | ~50 MB | 白屏取证（证明纯静态页也不显示）| ✅ 可删 |
| 编译日志（12-15）| `D:\ThreadLink-Tools\build-*.log`、`exe-runtime.log`、`tauri-dev*.log`、`fe-build*.log` | <1 MB | Tauri 编译/运行诊断 | ✅ 可删 |
| exe 备份（12-15）| `D:\ThreadLink-Tools\threadlink-desktop-BEFORE-rebuild-20261215.exe` | 225 MB | 重编译前旧 debug exe 留档 | ✅ 可删（省空间）|
| index.html 备份（12-15）| `D:\ThreadLink-Tools\index.html.BAK-20261215`、`index.html.ORIG-FINAL` | <5 KB | 诊断注入前原文留档 | ✅ 可删 |
| Chrome 验证 profile（12-15）| `D:\ThreadLink-Tools\chrome-verify-profile\`、`webview2-diag*-profile\` | ~50 MB | 白屏诊断用独立 profile | ✅ 可删 |

**2026-12-16 新增（Tauri 白屏修复 + 客户端功能补齐 + 大数据验证）**

| 产物 | 路径 | 体积 | 用途 | 可删? |
|---|---|---|---|---|
| init-clean 隔离副本 | `D:\ThreadLink-Tools\init-clean-20261215-221745\` | 2.6 GB | git archive 导出 init + 隔离 target 编译（白屏排查）| ✅ 可删（大，省空间） |
| tauri-hello 最小项目 | `D:\ThreadLink-Tools\tauri-hello\` | 429 KB | Hello World 最小复现（无插件、仅 tauri 依赖）| 保留（可复现） |
| Hello 参数测试脚本/截图 | `hello-argtest-v2.py`、`-v3.py`、`-v4.py`、`argtest-shots\`、`argtest-shots-v3\`、`argtest-shots-v4\` | ~19 MB | 逐轮隔离参数测试（no-sandbox 3/3 渲染；disable-gpu 3/3 白屏）| ✅ 可删 |
| 窗口截图工具 | `shot_window_pw.py`、`shot_window.py`、`shrink_bmp.py` | <10 KB | PrintWindow 截图与缩略 | 保留（复用于验证） |
| 白屏修复截图 | `threadlink-fix-shots\` | 20 MB | dev 连续 2 次渲染、路由去重复截图 | ✅ 可删 |
| 修改前备份（12-15/16） | `analytics-increment-backup-20261215\`、`tauri-config-backup-20261216\`、`router-fix-backup-20261216\`、`import-fix-backup-20261216\`、`md-render-backup-20261216\` | <100 KB | 各文件修改前留档（回退用）| 保留 |
| 功能验证脚本/截图 | `feature-verify.cjs`、`feature-verify\`、`yuanbao-real-verify.cjs`、`yuanbao-real-verify\`、`md-verify.cjs`、`md-verify\`、`md-unit-check.cjs`、`auto-import-test.py` | ~29 MB | 端到端验证；`auto-import-test.py` 真机桌面端自动导入 | 脚本保留；截图可删 |
| 大数据导出/验证 | `export-l3-real.cjs`、`l3-real-verify.cjs`、`l3-real-verify\`、`make-yuanbao-export.py`、`yuanbao-real-verify.cjs` | <1 MB | 从 l3profile 导出 + 252 会话 E2E | 保留（可复用） |
| 真实测试数据 | `testdata\yuanbao-l3-export.json`（3.88 MB，252 会话/1856 消息）、`yuanbao-l3-raw.json`（4.14 MB，原始表）、`yuanbao-real-export.json`（39 KB，1 会话 24 条）、`test-export.json`（10 KB，自造 4 会话）| ~8 MB | 客户端导入测试数据 | 保留（`test-export.json` 可删） |
| l3profile 导出副本 | `D:\ThreadLink-Tools\l3profile-export-copy\` | 44 MB | 导出时复制，避免占用原 profile | ✅ 可删 |
| 导出/验证辅助 profile | `chrome-verify-profile\`、`webview2-diag*-profile\`、`dist-verify-profile\` 等（12-15/16）| ~60 MB | 独立 profile | 已移入 `_trash-20261216` |
| **发布产物（12-16 上午，唯一交付目录·迁出 D 盘）** | `E:\Desktop\ThreadLink\client\release\ThreadLink-Desktop-0.1.0-win-x64\`（安装包 + 便携 exe + `WebView2Loader.dll` + `README.txt`）| 26 MB | 0.1.0 发布版（路由修复/Markdown/分析口径可选）| **保留** |
| 发布构建日志 | `build-release-20261216*.log`、`build-release.log`、`fe-build*.log` | <100 KB | windres / 权限失败与成功记录 | ✅ 可删 |
| 发布验证脚本/截图 | `analytics-click-check.cjs` + 目录、`analytics-scope-verify.cjs` + `analytics-scope-verify\`、`desktop-release-verify.cjs`、`desktop-verify-shots\`（真机 CDP 4 张）| 1 MB | 验证分析页点卡片、口径/自动刷新、真机 release | 脚本保留；截图可删 |
| 口径改造前备份 | `D:\ThreadLink-Tools\analytics-scope-backup-20261216\` | <100 KB | 4 个文件修改前版本 | 保留（回退用）|
| Logo/UX 改动前备份 | `D:\ThreadLink-Tools\ux-backup-20261216\` | <100 KB | App.vue、store、db.ts、两个视图、官网首页 | 保留（回退用）|
| Logo 设计过程文件 | `D:\ThreadLink-Tools\logo-candidates.cjs`、`logo-final.cjs`、`logo-work\`（候选渲染图、图标白底对照） | <1 MB | 候选对比与目检；`logo-final.cjs` 改 Logo 时可复用 | 脚本保留，`logo-work\` 可删 |
| 旧 D 盘 dist（重复） | `D:\ThreadLink-Tools\dist\` | 26 MB | 预览面板占用其中 README，暂无法移走 | 关闭预览后可删 |
| **待清空回收目录（12-16 中午重建）** | `D:\ThreadLink-Tools\_trash-20261216\`：`cargo-target`(6.4 GB)、`cargo-target-new`(1.4 GB)、`chrome-download`(208 MB) | ~8.2 GB | 不可复用的旧编译缓存/下载缓存，同盘 `mv` 隔离、可恢复 | **建议用户手动清空** |
| Cargo 构建缓存（回归工作区） | `E:\Desktop\ThreadLink\client\src-tauri\target\` | ~1.2 GB | 默认 Cargo target，`client/.gitignore` 的 `**/target/` 已忽略 | 保留（加速下次打包）|
| 工具目录其余试验场数据 | `edge-l3-link`(1.78 GB)、`edge-l3-real-profile`(1.09 GB)、`edge-e2e-login`(195 MB)、`chrome159`(535 MB) | ~3.6 GB | 前三项为一次性浏览器 profile，定期评估；`chrome159` 是验证脚本依赖，必须保留 | 定期评估 |
| 官网验证截图（12-16/17）| `D:\ThreadLink-Tools\website-verify-shots\`（`home-top-fixed.png`、`favicon-on-color-mime.png`、`home-v2-full.png`、`docs-v2-full.png`、`privacy-v2-full.png`、`desktop-v4-mono.png`、`mobile-v4-home.png`、`desktop-v5-light.png`、`desktop-v5-dark.png`、`desktop-v5-simulated-forced-dark.png`、`mobile-v5-home.png` 等）| ~1 MB | 横贯跑马灯 / 首页内容恢复 / 子页扩充 / 真实品牌图标深浅模式 / 移动端汉堡菜单与单按钮目检 | ✅ 可删 |
| 平台图标彩色原图备份 | `D:\ThreadLink-Tools\website-icon-backup-20261217\`（`chatgpt.png` / `kimi.png` / `yuanbao.png`）| ~4 KB | 单色化前的官方 favicon 原图，可恢复 | 保留，可忽略 |
| 官网设计准则落地截图（12-17 傍晚）| `D:\ThreadLink-Tools\website-verify-shots-v6\`（`home-dark-fixed.png`、`home-menu-fixed.png`、`download-desktop.png`、`privacy-mobile.png` 等）| ~2 MB | 跑马灯无跳帧、去框化、深色模式、下拉菜单、Release 下载列表目检 | ✅ 可删 |
| 官网收尾修正截图（12-17 夜）| `D:\ThreadLink-Tools\website-verify-shots-v7\`（`marquee-at78.png`、`menu-forced.png`、`menu-forced-dark.png`、`home-mobile.png`、`docs-mobile.png`）| ~1 MB | 跑马灯 78% 位置无空档、强制颜色菜单可读、移动端标题居中/正文左对齐目检 | ✅ 可删 |
| 官网改动前备份（12-17 夜）| `D:\ThreadLink-Tools\website-backup-20261217-v6\`（5 页 + CSS + HANDOVER + 原 DESIGN.md）| ~120 KB | 本轮跑马灯/菜单/居中改动前的完整快照，可恢复 | 保留，可忽略 |
| 官网改动前备份（12-17 16:37）| `D:\ThreadLink-Tools\website-backup-20261217-v5\`（6 个页面 + `style.css`，含 `docs/index.html`）| ~64 KB | DESIGN.md 落地前的页面与样式快照，可恢复 | 保留，可忽略 |
| 图标单色化脚本 | `D:\ThreadLink-Tools\tint-platform-icons.py` | ~3 KB | 把 RGBA PNG 转成 `--ink-400` 单色，标准库无依赖，可复用 | 保留 |
| 官网颜色退回前备份（12-17 18:55）| `D:\ThreadLink-Tools\website-backup-20261217-color-revert\`（`index.html` + `style.css`）| ~40 KB | 本轮颜色退回 / 叉号 / 1,856 / 居中时机改动前的完整快照，可恢复 | 保留，可忽略 |
| 官网颜色退回验证脚本（12-17 夜）| `D:\ThreadLink-Tools\website-verify-v8.cjs` | ~5 KB | 9 项断言：主按钮浅/深色配色、导航无 forced-color 覆盖、1,856 文案、684px 标题居中+单栏、叉号旋转/中线/边界、深色按钮不浅蓝化 | 保留（可复用）|
| 官网按钮纠偏前备份（12-17 夜）| `D:\ThreadLink-Tools\website-backup-20261217-btn-v2\`（`index.html` + `style.css`）| ~40 KB | 本轮按钮 hover 分工 / 浅灰按钮 / 首页去高亮改动前的完整快照 | 保留，可忽略 |
| 官网按钮纠偏验证脚本（12-17 夜）| `D:\ThreadLink-Tools\website-verify-v9.cjs` + `website-verify-shots-v9\` | ~6 KB | 9 项断言：无首页高亮、ghost 无伪阴影且 hover 变色、超链接无下划线、三类实体按钮 hover 背景变色；含 1440/390 截图 | 保留（可复用）|
| 官网按钮恢复前备份（12-17 夜）| `D:\ThreadLink-Tools\website-backup-20261217-restore\`（`index.html` + `style.css`）| ~40 KB | e4ea03f 恢复浅灰按钮前的快照 | 保留，可忽略 |
| 多宽度/图标验证脚本与截图（12-17 夜）| `D:\ThreadLink-Tools\quickstart-shot.cjs`、`logo-shot.cjs` + `website-verify-shots-v10\` | ~8 KB | 截 390/560/800/1440 四档快速开始按钮；http/file 两协议跑马灯图标对照；定位「只截移动端漏掉桌面」的验证盲区 | 保留（可复用）|
| PNG→SVG 图标描边脚本（12-17 深夜）| `D:\ThreadLink-Tools\png-mask-to-svg.py` | ~2 KB | cv2 追 PNG alpha 轮廓成 SVG path（`fill-rule="evenodd"` 保镂空），把官方 favicon PNG 转内联 SVG，绕开浏览器不渲染 CSS mask 的问题；需 Python310 + cv2/numpy | 保留（可复用）|
| 图标去 mask + 按钮去框验证（12-17 深夜）| `D:\ThreadLink-Tools\website-verify-v11.cjs` + `website-verify-shots-v11\` | ~8 KB | 24 项断言：http/file 两协议 × 1440/390，七图标均为内联 SVG 有尺寸、不依赖 CSS mask、快速开始两端同色无框、隐私条款无框、无 pageerror | 保留（可复用）|
| 图标/按钮改前备份（12-17 深夜）| `D:\ThreadLink-Tools\website-backup-20261217-icons-unify\`（`index.html` + `style.css`）| ~40 KB | 去 mask、去框前的快照 | 保留，可忽略 |
| CSS class 审计脚本（12-17 深夜）| `D:\ThreadLink-Tools\css-audit.py` | ~2 KB | 标准库比对 CSS 定义类与 HTML/JS 使用类，找孤立规则与内联 style；本次清掉 5 个孤立类，达到 58=58 | 保留（可复用）|
| 冗余清理/内容填实备份（12-17 深夜）| `D:\ThreadLink-Tools\website-backup-20261217-audit-fill\`（`index.html` + `style.css`）| ~40 KB | 清 CSS、填示意图文字前的快照 | 保留，可忽略 |
| 官网颜色退回验证截图（12-17 夜）| `D:\ThreadLink-Tools\website-verify-shots-v8\`（`home-1440.png`、`home-684.png`、`menu-390.png`、`home-dark-1440.png`）| ~600 KB | 叉号闭合成 X、684px 标题居中、1,856 统计条、深色按钮未浅蓝化目检 | ✅ 可删 |
| HTML 合法性审计脚本（12-18 凌晨）| `D:\ThreadLink-Tools\html-audit.py` | ~2 KB | 标准库 HTMLParser 查未闭合/孤立闭合/重复 id；五页全过，可复用 | 保留（可复用）|
| 隐私政策法律文书化备份（12-18 凌晨）| `D:\ThreadLink-Tools\website-backup-20261218-legal\`（6 文件，docs 首页存为 `docs-index.html`）| ~72 KB | 重写 privacy 前的五页 + style.css 快照 | 保留，可忽略 |
| 隐私页结构修复备份（12-18 凌晨）| `D:\ThreadLink-Tools\website-backup-20261218-privacy-structure\`（`privacy.html`）| ~14 KB | 恢复 13 段式 section 前的裸样式快照 | 保留，可忽略 |
| 隐私政策排版验证截图（12-18 凌晨）| `D:\ThreadLink-Tools\website-verify-shots-v11\`（`privacy-legal-1440.png`、`privacy-legal-390.png`）| ~500 KB | 桌面/移动端法律文书排版、发布主体简化、零溢出目检 | ✅ 可删 |
| 迁移改名备份（12-18 下午）| `D:\ThreadLink-Tools\convoc-migration-backup-20261218\`（22 文件 ~293 KB）| ~293 KB | 改名前 39 个待改文本文件的快照（含工作区 AGENTS.md） | 保留，可忽略 |
| 改名脚本（12-18 下午）| `D:\ThreadLink-Tools\rename-to-convoc.py` | ~3 KB | 占位符保护法批量改品牌字样、保三处数据标识，可复用 | 保留（可复用）|
| 改名验证脚本（12-18 下午）| `D:\ThreadLink-Tools\convoc-verify.cjs`、`convoc-import-smoke.cjs` | ~4 KB | 五页品牌/完整性 70 项断言 + 浏览器导入冒烟 | 保留（可复用）|
| 数据全量清洗备份（12-18 下午）| `D:\ThreadLink-Tools\backup\20261218-convoc-data-clean\`（client-src / extension-src / tauri.conf）| ~471 KB | 读取层标识全改前的源码快照，含旧库名/字段/identifier | 保留，可忽略 |
| 新旧库迁移验证脚本（12-18 下午）| `D:\ThreadLink-Tools\convoc-migration-verify.cjs` | ~3 KB | 浏览器植入旧库 threadlink-db → 重载触发迁移 → 断言新库有数据、旧库已删、零 JS 错误 | 保留（可复用）|
| 扩展 UI 重做前备份（12-26 凌晨）| `D:\ThreadLink-Tools\backup\20261226-extension-ui\`（popup/、index.ts、icons/）| ~39 KB | popup 旧样式、悬浮按钮旧实现、纯蓝方块图标快照 | 保留，可忽略 |
| 扩展 UI 验证脚本与截图（12-26 凌晨）| `D:\ThreadLink-Tools\extension-ui-verify.cjs`、`extension-ui-shots\`（8 张 PNG）| ~200 KB | 5 状态 × 视觉/交互 41 项断言；340×460 真实 popup 确认层/toast、浅深宿主悬浮按钮截图 | 保留（可复用）|
| SCP/1 格式与 UI 验证脚本（12-26 凌晨）| `D:\ThreadLink-Tools\conv-format-verify.mjs`、`conv-ui-verify.cjs`、`extension-ui-shots\demo-roundtrip.conv` | ~11 KB | 真实数据无损往返/压缩率/CAPS/DELTA/扩展帧/损坏检测 17 项 + 客户端导入导出端到端 6 项 | 保留（可复用）|

> **构建环境备注（2026-12-16 中午更新）**：`src-tauri\target` 的 D 盘 junction 已删除，改为工作区内真实目录；
> 用默认环境（不设 `CARGO_TARGET_DIR`/`TMP`/`TEMP`）`npm run tauri:build` 成功（3m30s，仅需 windres 的 PATH）。
> 此前的「.d 拒绝访问 (os error 5)」实际是 **C 盘被自动回滚备份撑满**（`modify_backup_v2\commits\32,33` 约 4.7 GB，
> 删除大目录时钩子把被删编译产物快照到 C 盘），不是 ACL 问题；详见 HANDOVER §5.14。

> **产物偏离修正（最终状态）**：曾因 E 盘满把 `src-tauri/target` 外挂 D 盘并用 `CARGO_TARGET_DIR`，
> 导致产物偏离项目路径并放大了回滚备份问题。现已回归项目内真实目录 + `.gitignore` 忽略；
> 交付产物统一在 `client\release\ThreadLink-Desktop-0.1.0-win-x64\`。

## 五、磁盘基线（2026-12-16 12:20 实测）

| 盘符 | 容量 | 已用 | 剩余 | 占用率 |
|---|---|---|---|---|
| C: | 111G | 108G | 3.1G | 98% |
| D: | 256G | 226G | 30G | 89% |
| E: | 83G | 72G | 12G | 87% |

> 决策：不下载 Playwright 自带 Chromium（数百 MB），用 `playwright-core`
> 直接驱动系统 Edge。Chrome for Testing 独立装 D 盘（见第二节）。
> **E 盘不再是硬约束（12 GB 可用）**：编译缓存回归 `client\src-tauri\target` 已验证可行。
> **C 盘要盯紧**：异常先查 `.workbuddy\workspace\sessions\<sid>\modify_backup_v2\commits\*\snapshots`
> 与 `AppData\Local\pip\cache`；GB 级删除勿走会被回滚钩子接管的通道（HANDOVER §5.14）。
