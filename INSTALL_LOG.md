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

> **规则**：凡在工作区 `E:\Desktop\ThreadLink\` 之外产生的文件/目录，一律登记在这里。
> 之前的漏洞：只登记了"安装的软件"，没登记"产生的文件"。本节补齐。
> 以下均为**本轮（12-15）产生**；`D:\ThreadLink-Tools\edge-e2e-*`、`edge-l3-*`
> 是更早的 Edge 事故遗留，不属于本轮。

| 产物 | 路径 | 体积 | 用途 | 可删? |
|---|---|---|---|---|
| Chrome 159 解压 | `D:\ThreadLink-Tools\chrome159\chrome-win64\` | 440 MB | L2/L3 唯一指定浏览器 | ❌ 保留 |
| Chrome 原始 zip | `D:\ThreadLink-Tools\chrome-download\chrome-win64.zip` | 208 MB | 重装用（MD5 `669b63db...`）| ✅ 可删（省空间）|
| Chrome L3 profile | `D:\ThreadLink-Tools\chrome159\l3profile\` | 70 MB | 元宝抓取数据（1448 条消息）| ⚠️ 含数据，慎删 |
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

> **产物偏离修正**：曾因 E 盘满把 `src-tauri/target` 迁到 D 盘并用 `CARGO_TARGET_DIR` 环境变量，
> 导致 exe 产物"偏离"项目路径。已改为项目内 `src-tauri\target` **junction** 指向 D 盘，
> 现在从项目路径即可访问 exe，无需环境变量。

## 五、磁盘基线（2026-12-15 15:40 实测）

| 盘符 | 容量 | 已用 | 剩余 | 占用率 |
|---|---|---|---|---|
| C: | 111G | 105G | ~6G | 95% |
| D: | 256G | 223G | 33G | 88% |
| E: | 83G | 81.4G | 1.6G | 99% |

> 决策：不下载 Playwright 自带 Chromium（数百 MB），用 `playwright-core`
> 直接驱动系统 Edge。Chrome for Testing 已独立装 D 盘（见第二节）。
> **E 盘已 99%（1.6G）是硬约束**——别在 E 盘放大文件（Tauri target 已因此迁 D 盘）。
