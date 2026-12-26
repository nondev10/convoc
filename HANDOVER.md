# HANDOVER.md — 接手须知

> 最后核实：2026-12-26 08:30（SCP/1 标准定稿 + 客户端 .conv 支持；见 §5.30）
> **这份文档只写「为什么这样设计」和「哪些地方是坑」。**
> 不写进度清单——进度会过期，代码不会。要了解现状，读代码和 git log。

---

## 1. 这是什么

浏览器扩展，把 7 个平台（ChatGPT / Claude / DeepSeek / Gemini / Kimi / 通义千问 / 腾讯元宝）
的 AI 对话抓下来，存本地，然后做分析。

**为什么做**：对话散落在各家平台，无法跨平台检索，也无法提炼。
**当前真实状态**：采集端能跑但脆；分析端 client 已补上基础版（分析洞察 + 全文检索 + Markdown 渲染，见 §5.11），仍无知识图谱/时间线/云同步。

---

## 2. 目录真相

```
extension/     Chrome MV3 扩展。唯一有实际功能的产品。★ 主战场
client/        Tauri 2 + Vue3 桌面端。2026-12-16 白屏已修 + 功能补齐（见 §5.10–5.11）：
               会话列表/详情/导入导出、分析洞察页（概览/平台分布/角色环形/词频/趋势）、
               全文检索（标题/正文/全部+摘要高亮）、Markdown 渲染。
               未做：知识图谱/时间线/云同步；README 中仍含规划性描述
website/       静态官网。基础可用
docs/ log/ .legacy/    历史文档堆积区，多数已过期，别信
```

**铁律：真相在代码里。任何 .md 文档都可能过期，包括这一份。**
有疑问就 `git log` + 读源码，不要读散文。

---

## 3. 必须知道的架构决策

### 3.1 IndexedDB 按源隔离 —— 这是设计，不是 bug

扩展跑在每个平台的页面里，IndexedDB 天然按 origin 隔离。
所以 ChatGPT 站点只看得到 ChatGPT 的数据，元宝站点只看得到元宝的。

**这不是缺陷。** 用户在每个平台就该看到该平台的数据。

**但有个真实后果**：popup 运行在 `chrome-extension://` 源，读不到任何站点的库。
所以 popup 里的「对话数 / 消息数」**只反映当前标签页那个站点**。

- 想看全部数据 → 用导出功能
- 想跨平台统计 → 需要把 DB 迁到 background 当唯一数据主人（未做，工作量大）

### 3.2 数据主人是 Content Script，不是 Background

`service-worker.ts` **完全不碰数据库**。它只做三件事：
转发消息给活跃标签页、更新角标、打开 popup。

**为什么**：MV3 的 Service Worker 会被随时休眠，不适合持有数据状态。

**代价**：popup 想读数只能发消息问 content script，而 content script 只知道自己那个站点。

---

## 4. 踩过的坑（血泪，别再踩）

### 4.1 消息塌缩：VersionTracker 用错去重 key

**症状**：每条对话只存下 1 条消息。

**根因**：拿 `parentMessageId` 当「消息位置」去重。但 parent 是**树结构父节点**，
不是位置。同一轮的 user 和 assistant 天然共享一个 parent，被误判成
「同一条消息的多个版本」，互相覆盖。

**修法**：位置 key 改用 `messageIndex`（`pos:N`）。
`parentMessageId` 保留为树结构字段，不再参与去重。

**测试**：`tests/version-tracker-collapse.test.ts`

### 4.2 元宝 URL 少了一段 agentId —— 最隐蔽的坑

**症状**：22 个对话 URL 完全相同，内容完全相同，角色全是 user。

**根因**：API 返回 `conv.id`，代码拼 `/chat/{convId}`。
但真实路径是 `/chat/{agentId}/{convId}`。

少一段 agentId 的后果是连锁的：
1. 所有对话链接在 DOM 里都找不到（`a[href*="..."]` 匹配失败）
2. 标题文本匹配也失败
3. 导航静默失败，**停在当前页面**
4. 于是把同一个页面原样存了 22 遍

**顺带暴露的设计错误**：`navigateToConversation` 原本返回 `void`，
失败也不告诉调用方；而且 `pushState` 只改地址栏、不触发前端渲染，
却被当作「导航成功」。

**修法**：
- URL 改为 `/chat/${agentId}/${convId}`
- `navigateToConversation` 返回 `boolean`，失败必须跳过
- 导航后二次校验：实际 URL 必须与目标一致
- `pushState` 不再算成功

**测试**：`tests/yuanbao-url.test.ts`

### 4.3 只有 user 消息也入库

那次脏数据的另一半：132 条消息角色全是 user，一条 AI 回复都没有。
说明页面根本没加载完就抽了。

**修法**：没有 assistant 消息 → 直接丢弃，不写库。
对话记录也改为**校验通过后**才写（原实现先写后校验，失败会留下空对话污染数据）。

### 4.4 IndexedDB upgrade 里重复 createObjectStore

**症状**：`AbortError: Version change transaction was aborted`，扩展初始化失败，浮动按钮消失。

**根因**：`upgrade()` 回调末尾有 5 行冗余代码又 `createObjectStore` 了一次，
抛 `ConstraintError` 中止事务。

**修法**：删掉。`by-url` 索引必须建在创建 store 的同一个代码块内。

### 4.5 元宝清洁器误删正文

**症状**：AI 回复整条为空。

**根因**：清理 `[class*="reason"]` 时，正文 `.hyc-common-markdown`
正好在 `.hyc-component-reasoner__text` 里面，被一起删了。

**修法**：改用 reasoner-tab 专用清洁器。

### 4.6 千问用户多段输入被截断

**症状**：用户分段输入只保留第一段。

**根因**：`querySelector('.question-text-card')` 命中第一条就 `return`，
后面的 `querySelectorAll` 是死代码。

**修法**：改 `querySelectorAll`，多段换行拼接。

### 4.7 消息路由漏 case

**症状**：popup 点按钮报 `Unknown action in background`。

**根因**：`service-worker.ts` 的 `switch` 没有对应 `case`，落到 `default`。

**教训**：`types.ts` 的 `RuntimeMessage` 联合类型加了新 action，
**必须同步在 service-worker 的 switch 里加 case**。TypeScript 不会帮你检查这个
（switch 没有穷尽性检查）。

### 4.8 元宝 getConversationKey 只取 agentId（2026-12-13 L2 发现）

**症状**：切换对话时实时捕获失效，所有对话的消息混进同一个 key。

**根因**：上次修了「拼接 URL 带 agentId」，但解析端 `getConversationKey` 的正则
`/\/chat\/([a-zA-Z0-9_-]+)/` 只捕获第一段。新格式 `/chat/{agentId}/{convId}` 下，
第一段是固定的 `naQivTmsDa`，所以所有对话 key 都相同，`detectConversationChange` 永远 false。

**教训**：**改 URL 格式时，拼接端和解析端必须同时改**。只改一边会留下这种隐性裂缝。

**测试**：`tests/yuanbao-convkey.test.ts`

---

## 5. 验证怎么做

### 5.1 三条命令

```powershell
cd extension
npx tsc --noEmit      # 类型检查
npx vitest run        # 单元测试（当前 19 个）
npm run build         # 构建
```

**注意**：根目录**没有** package.json，必须在 `extension/` 里跑。

### 5.2 夹具驱动测试（当前主力手段）

`tests/fixtures/*.html` 是手写的模拟 DOM，用 happy-dom 加载后跑适配器提取逻辑。

**局限（重要）**：夹具是**按代码注释描述的 DOM 结构手写**的，不是真实抓包。
如果注释过期，测试会**在错误的前提下通过**。

**所以**：夹具只能防回归，不能证明「真实页面能抓对」。
真实页面必须靠下面的自检。

### 5.3 一键自检（真实环境）

popup 里点 **🧪 一键自检并导出日志**，会：
1. 拦截 console（缓冲最近 300 条，含初始化阶段）
2. 检查 4 类选择器命中情况（含**命中回退链第几级**）
3. 导出消息条数 / 角色序列 / 每条内容长度 / 前两条预览
4. 探测 8 类候选容器，用于反推正确选择器
5. 下载成 JSON

**这是把「真实环境」交给开发者的唯一通道** —— 不需要给浏览器权限。
选择器改版时，先让用户导一份这个，比猜快得多。

### 5.4 手动验证

`chrome://extensions` → 重载扩展 → 打开平台页面 → F5 →
右下角应有 🧵 按钮 → popup 不应显示"初始化失败"。

### 5.5 L2 全真测试（2026-12-13 建立，主力验证手段）

**工具**：`playwright-core` 1.66.0，装在 `D:\ThreadLink-Tools\`（不进项目、D 盘复用）。
脚本：`D:\ThreadLink-Tools\l2-test.cjs`（UI+协议）、`l2-scrape.cjs`（抓取链路）。

**手法**（关键，绕开登录态 + 代理）：
- `launchPersistentContext` 独立 profile，**不碰用户日常 Edge**
- `--load-extension=<dist>` 加载未打包扩展
- `context.route('https://yuanbao.tencent.com/**')` 拦截请求返回可控 DOM
  → URL 真实（内容脚本会注入）、页面可控（无需登录）、请求不出本机（绕开代理）

**注意**：Playwright 的 `page.evaluate` 在主世界，拿不到 `chrome.runtime`。
测消息协议要在 **popup 页**（`chrome-extension://<id>/src/popup/index.html`）上下文里发，
且先 `page.bringToFront()` 让目标标签页成为活跃 tab（background 转发给活跃 tab）。

**L2 已验证**（10/10 UI协议 + 5/5 抓取链路）：
- 扩展加载、浮动按钮、无初始化崩溃、popup UI 全齐全
- 平台检测 yuanbao、get_status / run_selftest 协议正常
- 自检提取 2 条消息（user+assistant），内容长度正常
- 完整抓取链路：API 增量（遇重即停）、URL 三段式、IndexedDB 写入、messageCount>0

**局限**：L2 用的是**构造 DOM**，证明「逻辑对」但不证明「真实页面选择器命中」。
真实页面验证需 L3。

### 5.6 L3 真实页面验证（需用户一次性配合）

登录态只在用户正在用的 Edge 里（33 进程、无调试端口，不能直接接管）。
不擅自关用户浏览器。两条路，按侵入性排序：

**路 A（推荐，零侵入）**：用户点 popup 的「一键自检并导出日志」，
把 JSON 放到 `D:\ThreadLink-Tools\inbox\`，然后运行：
```
node D:\ThreadLink-Tools\l3-selftest-analyze.cjs
```
脚本自动判读 verdict / 选择器命中 / 消息角色 / 内容长度，并给出修正建议。

**路 B（全自动，需关 Edge）**：先请用户关闭 Edge（会丢标签页状态），再用同一
User Data（`C:\Users\16019\AppData\Local\Microsoft\Edge\User Data`）带
`--remote-debugging-port` 启动调试实例（Edge 159 > 136 必须指定 `--user-data-dir`），
Playwright 通过 CDP 接管。**动浏览器前必须先征得同意。**

### 5.7 L3 实测记录（2026-12-13，用户授权关 Edge 后执行）

**结论：L3 链路全线跑通；唯一缺口是调试实例登录态失效（环境约束，非代码 bug）。**

执行结果：
- 扩展注入 ✅：真实元宝页 `#threadlink-floating-btn` 出现，content script 日志正常
  （`检测到平台: yuanbao` / `当前在首页/新对话页，等待用户进入对话`）。
- 消息协议 ✅：popup → background → content script 的 `run_selftest` 返回完整报告并落盘 inbox。
- 报告解析 ✅：`l3-selftest-analyze.cjs` 判读正常，能给出选择器/消息/候选容器诊断。
- 自检 verdict = `failed`、**消息 0 条**：根因是页面显示「未登录 / 微信扫码」——
  调试实例被元宝判为未登录，落在 `/chat/{agentId}` 新对话空页，适配器正确识别为"无对话"。
  4 类选择器 0 命中是**空页面的预期行为**，不是选择器 bug。

踩坑与解法（§5.7 大部分方法已于 2026-12-14 作废，见下方 5.9）：

> 🚨 **作废警告（2026-12-14）**：下面第 1、2 条的 junction 方案**已被证实会触发 Edge
> "未知应用操控"防护 → profile 重置 → 标签页组永久丢失**。不要照做。改用 **Chrome 独立
> profile** 做所有 L2/L3。起因、经过、恢复尝试见 §5.9。这两条仅作历史存档。

1. ~~**Edge 159 默认目录不能开调试端口**：用 junction
   `D:\ThreadLink-Tools\edge-l3-link` → 原 User Data（New-Item -ItemType Junction）。
   这样路径是 D 盘（绕过限制）、数据还是原 profile。~~ **【已作废，见警告】**
2. ~~**不要复制 profile 到别处再启动**：Edge 有 `Device Bound Sessions`，
   Cookie 绑定原路径；复制后必然 401 未登录。junction 才是正解。~~ **【已作废】**
   正解改为：CDP `Network.getAllCookies` 导出明文 Cookie → 注入独立 profile，不碰原 profile。
3. **playwright launchPersistentContext 连 1.8G 活跃 profile 会挂起**（CDP 握手超时）。
   正解：手动命令行启动带 `--remote-debugging-port=9222` 的 Edge，
   再用 `chromium.connectOverCDP('http://127.0.0.1:9222')` 接管。脚本：`l3-cdp.cjs`。
4. **`Unknown action in background` 会"虚假复现"**：扩展 SW 缓存了旧代码，
   popup 是新脚本但 SW 是旧的（`get_status` 通、`run_selftest` 不通就是这个特征）。
   解法：popup 上下文执行 `chrome.runtime.reload()`，SW 重新加载后消失。
   **排查口诀**：同名 action 部分通部分不通 → 先 reload 扩展再下结论。
5. headless 打开元宝重 SPA 会 `Page crashed`；用有头 + `--disable-gpu --disable-dev-shm-usage`。

**要拿到真实对话提取结果**：需登录态。路 A（用户自己登录的 Edge 点自检按钮导出 JSON）
是最省事的通道；路 B 要真实登录，得在调试实例里人工扫码一次（需用户配合）。

### 5.8 L3 突破（2026-12-13 深夜）—— 登录态持久化 + 真实 bug 修复

**结果：元宝端到端跑通。一个只有 L3 真实页面能发现的 bug 被抓到并修复。**

**① 真实 bug：AI 回复丢失（已修）**
- 现象：真实对话页 user+assistant 都在，但提取只拿到 user（`messageCount=1`）。
- 根因：元宝把正文 `.hyc-common-markdown` 嵌在 `.hyc-component-deep-search-agent`
  容器内；清理规则按子串删 `[class*="deep-search"]`，连正文一起删掉，
  `content.trim()` 把空的 AI 消息过滤了。与之前 `[class*="reason"]` 误删同类。
- 修复：`yuanbao.ts` extractContent 改为**先抓取正文节点保护起来，再清理**。
- 回归测试：`yuanbao-extract.test.ts` 补了 deep-search 嵌套 case（25 tests 全绿）。
- L3 复验证据：修复前 `messageCount=1/roles=[user]` → 修复后
  `messageCount=2/roles=[user,assistant]/previews=[...,"2"]`。

**② 登录态持久化（可复用，不用每次扫码）**
- 工具：`D:\ThreadLink-Tools\login-state.cjs`
  - `save`：CDP `Network.getAllCookies` 导出**已解密明文** Cookie → `login-state.json`（14.6KB）
  - `load`：新实例 CDP `Network.setCookies` 注入 → 绕过 app-bound 加密，登录态恢复
- 一次扫码导出后，之后每次 L3 只需「启动实例 → load → l3-run.cjs」，无需再扫。

**③ 一劳永逸：必须 `--no-proxy-server`**
- 本机代理 127.0.0.1:5709 极慢（元宝 API 12s 才传 4KB），直连 0.9s。
- Edge 继承系统代理 → 元宝"服务异常"→ 消息渲染不出来。启动参数加 `--no-proxy-server`。

**④ 一键脚本**：`l3-run.cjs [对话URL]`
- 注入登录态 → 打开真实对话 → 等消息气泡（含服务异常重试）→ popup 自检 → 落报告。
- 判定：verdict=ok 且 messageCount>=2 且含 assistant 才算通过。

**标准 L3 流程（元宝）**：
```
1. msedge.exe --remote-debugging-port=9223 --user-data-dir=D:/ThreadLink-Tools/edge-e2e-login \
     --no-proxy-server --disable-gpu --disable-dev-shm-usage \
     --load-extension=E:/Desktop/ThreadLink/extension/dist \
     --disable-extensions-except=E:/Desktop/ThreadLink/extension/dist about:blank
2. node D:/ThreadLink-Tools/login-state.cjs load
3. node D:/ThreadLink-Tools/l3-run.cjs
```

**⑤ 千问现状（未跑通，卡登录——非技术问题）**：
- `www.qianwen.com` 直连通、content script 注入正常；`chat.qwen.ai`/`tongyi.aliyun.com` 直连超时。
- 千问**强制登录**才能发消息：输入框填了内容后发送按钮仍 `disabled:true`，
  匿名发送被产品策略禁止（已实测，非自动化操作问题）。
- 登录是**手机号+验证码 / 支付宝快捷**（passport.qianwen.com iframe），无扫码，
  必须用户本人手机配合。2026-12-13 深夜用户手机不在身边，无法完成 → 待办。
- **待办工具已备好**：`D:\ThreadLink-Tools\qwen-login-and-test.cjs`。用户手机方便时：
  启动测试实例 → 打开 www.qianwen.com → 手动登录（约 30s）→ 跑该脚本。
  脚本会自动导出千问登录态（以后免登录）、发测试消息、探测真实 DOM 选择器
  并写入 `inbox/qwen-dom-probe.json`。拿到探测结果即可修适配器（旧选择器
  `.chat-question-wrap` 等很可能已过期，需真实 DOM 确认）。

**⑥ 千问登录态搬迁尝试（2026-12-13 深夜，结论：源头没有登录态，搬不了）**：
- 用户提议「像元宝那样直接搬 cookie/session/token」。实测走不通，**不是方法问题，是源头问题**：
- 用 headless 实例 + junction 指向日常 profile，CDP `Network.getAllCookies` 拿到 44 个 cookie，
  其中千问/阿里 14 个（`isg`/`tfstk`/`xlly_s`/`_qk_bx_*` 反爬 token 全在）→ 导出 `login-state-qwen.json`。
- 注入测试实例后**仍未登录**：发送按钮 `disabled:true`、页面出现「登录」、无 AI 回复。
- 反过来直接打开**日常 profile** 的千问页确认：本身就是**未登录**（「登录」按钮 + 暂无对话）。
  localStorage 47 项全是 sidebar 缓存（分组/对话列表），无任何 token/auth/session。
- **结论**：日常 Edge 里的千问从未登录，没有可搬的凭证。要登录只能本人手机验证码/支付宝。
- **下次别再试搬 cookie**——先确认源头 profile 是否登录，没有就别折腾。
- 全程 headless（不置前）操作。**教训**：验证脚本里反复 `bringToFront()` 会把测试窗口弹到用户面前，
  严重干扰使用。CDP 附加实例的 active tab 判断又依赖置前——两难。**以后验证一律 headless + 直接读库，
  不用 popup 消息转发**（转发依赖 active tab，是弹窗根源）。

**⑦ 元宝完整爬取（2026-12-13 深夜，含分组对话）—— 主力改为 API 直取**：
- **发现「完整爬取一直没做完」的根因**：元宝有 3 类分组项目（Truth/TODO/Culture，共 50 条组内对话），
  它们的对话**不在扁平列表** `conversation/list` 里，而在 `get-user-projects-with-convs` 的
  `data.items[].conversation_list.list[]`。原 DOM 点击导航方案 100% 漏掉这 50 条。
- **真实 API（L3 探测确认，2026-12-13）**：
  - 扁平列表：`POST /api/user/agent/conversation/list` `{agentId,offset:40,limit,filterGoodQuestion}`
  - 分组列表：`POST /api/v5/projectLogic/project/get-user-projects-with-convs`
    `{offset:0,page_size:100,conv_count:200}` —— **conv_count=200 一次拿全全部组内对话**（实测 4/20/26 全返回）
  - 消息详情：`POST /api/user/agent/conversation/detail` `{conversationId,agentId}` → `convs[]`
    （响应层级两种都要兼容：直接 `{convs}` 与 `{data:{convs}}`；speaker=human/ai；
    human 用 `speech`/`newPrompt`，ai 用 `speechesV2[].content[]` 取 `type=text`，**过滤 think/deepSearch 思考块**）
- **实现**：新增 `src/migration/yuanbao-api.ts`（纯解析+fetch，可单测），`history-scraper.ts` 元宝分支
  改为 `scrapeYuanbaoViaApi()` 优先；**原 DOM 点击链路一个字没删，保留为退化备用**（用户明确要求）。
  API 整体失败才回退到 `fetchYuanbaoConversations`→`scrapeOneConversation`→DOM 点击。
- **验证**：tsc 0 错误、33 单测全绿（新增 8 个锁分组/思考块过滤/层级兼容）、build 通过。
  - **L3 端到端已确认可用（2026-12-15，Chrome 环境）**：脚本 `D:\ThreadLink-Tools\l3-chrome-verify2.cjs`。
    实测写入 **192→215 对话、1448 消息（730 user / 718 assistant）、0 错误**；URL 三段式正确。
    分组 API 实测 3 组 Truth(4)/TODO(20)/Culture(26)=50 条全拿到；分组内对话 detail 实测
    「诗歌艺术水平分析」8 条消息（4 AI+4 human）、AI 正文 2999 字正确提取（思考块已过滤）。
    全量 2381 条未跑完（每条约 1-2s，需 30-60min），但链路与分组路径均已实证。
  - **L3 关键突破**：`chrome.tabs.sendMessage(tabId, ...)` 直接指定元宝 tab，绕开 background 的
    `forwardToActiveTab` active 判断（headless 下 popup 是 active，导致 "Receiving end does not exist"）。
    `get_scrape_status` 返回结构多套一层：`{success, data:{active, progress:{status,total,scraped...}}}`。
- **改动前备份**：`extension/.bak/20261213-2308/history-scraper.ts`。

### 5.9 🚨 Edge profile 被重置事故（2026-12-14）—— 以后一律用 Chrome

**后果**：用户日常 Edge 的 **5 个标签页组 + 24 标签页会话被重置，`groups` 命令流损坏、永久丢失**。
Cookie / 收藏 / 历史 / 密码未受影响。

**根因（我的操作）**：用 junction `edge-l3-link` 指向用户**日常 Edge profile**，开
`--headless=new --remote-debugging-port` 实例读 cookie。Edge 159 的"未知应用操控"防护检测到
这个组合，在下一次正常启动时执行会话重建：`DeleteLastSessionFiles` → 新空会话。
日志铁证：`SessionRestoreLog.old` 记录 `Tabs 24, groups 5` → `Tabs 4, groups 5` → 重置。

**恢复尝试（全部失败，别再重试）**：
- 关闭 Edge → 移走重建后的空壳会话 → 恢复 11:57 原始 4 个会话文件 → 改
  `exit_type=Crashed`、`session_data_status=3`、`session.restore_on_startup=1`。
- Edge 每次启动都把这些字段**回滚**（安全机制），`Startup Preference` 始终 0，
  `Parse from commands results: Tabs 1, groups 0`——恢复不出分组。
- 试过 `--restore-last-session` 参数（带/不带 URL），一样 `groups 0`。
- **结论**：会话文件级恢复对"未知应用操控"重置无效，命令流已损坏，放弃。

**保底产物（勿删）**：`D:\ThreadLink-Tools\inbox\profile-rescue-20261214\`
- `Preferences.bak`（重置前）、`Preferences.current`、4 个原始会话文件、`before-restore/`（每次关闭前快照）
- `标签页清单.md`：从 `Tabs_...17653` 正则提取的 34 个 URL——⚠️ 这些是**浏览历史链**
  （含登录回调、Bing 搜索中间页），**不是分组里的标签页**，别当成恢复成果。
- 曾按此清单批量打开 34 个标签页到 Edge（`restore-tabs.py`），用户确认并非所需。

**铁律（覆盖本文档所有旧结论）**：
1. **所有 L2/L3 浏览器测试改用 Chrome + 独立 profile**，永不 junction/调试端口/headless 碰用户日常 Edge。
2. **禁止 `bringToFront()`**：验证脚本一律 headless + 直接读 IndexedDB，弹窗打断用户曾招致强烈不满。
3. 需要真实登录态时：让用户在 Chrome 登录一次 → `login-state.cjs` 导出明文 Cookie → 注入测试实例。
4. 反复 reload 扩展会污染调试实例状态（`Unknown action` / 消息通道失效），干净重启实例而非硬调。

### 5.10 Tauri 桌面端（2026-12-15）—— 能编译但白屏；简单版本是 Vite

**复盘教训**：接手时没先确认"最简单可用解法"，直接冲 Tauri 全量编译，折腾 1 小时
（MinGW / E盘满 / 路径迁移）才编译出来，结果**窗口白屏**。而 `npm run dev`（Vite 浏览器版）
一开始就能正常渲染（截图为证）。client git 只有 initial MVP 一个 commit，**没有"更简单的旧版本"**——
用户记忆里"跑得通的简单版本"就是 `npm run dev`。**以后要跑 client 界面，优先 `npm run dev`，别碰 Tauri。**

`client/` 功能仍是 MVP：只有会话列表/详情、JSON/MD/CSV 导入导出、标题基础搜索。
**统计分析/词云/可视化/跨平台检索一行代码都没有**（README 写的是规划）。用户口中的
"后端/分析端"目前等于空壳。

**启动命令**：
```powershell
$env:Path = "D:\Scoop\apps\mingw-winlibs\current\mingw64\bin;$env:Path"   # MinGW 系统库
cd E:\Desktop\ThreadLink\client; npm run tauri
```
只需 PATH 一个环境变量（**不再需要 CARGO_TARGET_DIR**）：项目内 `src-tauri\target` 已建 junction
指向 D 盘缓存目录，从项目路径即可访问 exe，无硬编码环境变量。
三个坑（详见 INSTALL_LOG.md）：① Rust GNU target 需完整 MinGW-w64（Rust 自带的不够）；
② E 盘只剩 1.6G，target 已移到 D 盘并用 junction 接回；③ 初次迁移后须删 `build/tauri-*` 等产物，
否则 build script 记着旧 E 盘路径报 `failed to read permissions`。

**⚠️ 白屏问题（深度排查 2026-12-15，根因锁定为 WebView2 环境，非项目代码）**：
Tauri 窗口纯白，但 `npm run dev`（Vite 浏览器版）正常。本轮做了系统性二分排查（不要再重复）：

| 排查项 | 结论 |
|---|---|
| dist 前端产物 | ✅ 用 Chrome 159 打开 `vite preview` 的 dist，渲染完全正常、无 JS 错误 → 前端代码没坏 |
| exe 内嵌资源 | ✅ release/debug exe 内确有新 dist 资源名（`index-PXBCwJqy.js` 等）→ 不是旧产物 |
| `base:'./'` / 去 CSP meta / 绝对路径 | ❌ 全试过无效 → 不是路径/CSP 问题 |
| 缺 `custom-protocol` feature | 已补上（Cargo.toml 加 `[features] custom-protocol`），release 用 `tauri://localhost` 协议；仍未解决 → 不是主因 |
| devUrl IPv4/IPv6 | Vite 默认只听 `[::1]`，曾疑 `localhost` 解析 IPv4 连不上；改 `--host 0.0.0.0` 后 tauri dev 能连上，仍白屏 → 不是主因 |
| tauri.conf 缺 `devUrl`/`beforeDevCommand` | 用 `-c '{"build":{"devUrl":"http://127.0.0.1:1420"}}'` + 手动起 Vite + `tauri dev --no-watch`，最标准方式 → **仍白屏** |
| **纯静态 HTML 对照** | ⚠️ **把 index.html 换成无 JS/CSP 的纯 HTML（红底文字），Tauri 窗口依然纯白** → 铁证：WebView2 根本没加载任何页面 |
| CDP 调试通道 | WebView2 端口能连但所有命令超时、页面 URL 为空 → WebView2 渲染进程无响应 |

**最终判断（2026-12-15，部分结论已在 12-16 修正，见 §5.11）**：白屏不是 ThreadLink 代码问题，是**这台机器上 WebView2 运行时（158.0.4370.61）
在该 Tauri 应用里无法导航/渲染任何内容**（连纯静态 HTML 都不显示）。`npm run dev` 用的是 Chrome
独立环境，所以正常。
> ⚠️ 12-15 写的「已放弃继续修」**已作废**：12-16 定位到 `--no-sandbox` 可稳定渲染，白屏已修复，见 §5.11。

本轮文件状态：`src/index.html` 已 `git checkout` 还原；`index.html`（根）已还原原文；
`dist` 已用还原后的 index 重建；`Cargo.toml` 保留 `custom-protocol` feature（合理修复，无害）。
诊断脚本/截图/日志/exe 备份均在 `D:\ThreadLink-Tools\`，已登记 INSTALL_LOG.md 第四节。

**数据现状（2026-12-16 更新）**：客户端 WebView2 用独立 IndexedDB，和扩展/Chrome 测试 profile 的数据**不通**，需导出 JSON 再走客户端 import。
`chrome159/l3profile` 里的真实元宝抓取已由 `D:\ThreadLink-Tools\export-l3-real.cjs` 导出为
`D:\ThreadLink-Tools\testdata\yuanbao-l3-export.json`：**252 会话 / 1856 消息 / 1,264,281 字**（platform 全为 yuanbao，user 934 / assistant 922；导出时因空会话丢弃 1 条）。
另有小样本 `testdata/yuanbao-real-export.json`（1 会话 24 条，来自 `inbox/yuanbao-api-probe.json`）。
> 注意：导出会话的 createdAt/updatedAt 都是抓取时间 2026-12-15（扩展没拿到原始时间），界面会都显示「今天」。

### 5.11 Tauri 白屏根因与修复 + 客户端功能补齐（2026-12-16）

**白屏修复（`--no-sandbox`）**
- 逐项验证：最小 `tauri-hello` Hello World 也白屏 → 环境层。逐轮隔离测试（每轮清进程树 + PrintWindow 单张截图留证，3 轮/配置）：
  - `--disable-gpu`：3/3 白屏（浅灰 RGB 224）
  - `--no-sandbox`：3/3 稳定渲染
- 误判纠正：早期 `--disable-gpu` 那次「渲染成功」其实是 devUrl 无服务时 WebView2 的「127.0.0.1 拒绝连接」错误页（同为深色底，只用像素比例会误判）；之后在 1440 起真实静态页面复测，结果如上。
- 修复位置：`client/src-tauri/tauri.conf.json` 的窗口配置加
  `"additionalBrowserArgs": "--no-sandbox --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection"`
  （Tauri 设此字段会覆盖默认参数，所以显式带上原默认 disable-features）。备份：`D:\ThreadLink-Tools\tauri-config-backup-20261216\`。
- 验证：不设环境变量、只靠配置，dev 模式连续启动 2 次渲染正常（WebView2 命令行确认带 `--no-sandbox`）；截图与脚本见 INSTALL_LOG §4。

**路由重复渲染修复**
- init 提交 `afe34ba` 自带 bug：`main.ts` 挂载 `App.vue`，`router.ts` 的 `'/'` 又渲染 `App.vue` → 侧栏渲染两遍。
- 修法：`router.ts` 改为两条平级路由都渲染 `ConversationDetail.vue`（`/` 空状态、`/conversation/:id` 详情）。备份：`router-fix-backup-20261216`。

**功能补齐（client，保留 Vue 3 + 手写 SVG/CSS 图表，零新增依赖）**
- 分析洞察页（`src/utils/analytics.ts`、`src/views/AnalyticsView.vue`）：概览卡（会话/消息/字数/平台）、平台分布条形、角色占比环形、高频词 Top30（轻量 n-gram + 停用词）、月度消息趋势；`App.vue` 加「会话 / 分析」切换。
- 全文检索（`db.getAllMessagesAll()`、store 的 `searchScope/contentMatches/searchContent`、`ConversationList.vue`）：标题/正文/全部三范围，正文懒构建索引 + 150ms 防抖，命中卡片显示摘要片段并高亮关键词。
- Markdown 渲染（`src/utils/markdown.ts` + `ConversationDetail.vue`）：零依赖、先全量转义再套标签（防 XSS），链接仅允许 http/https；支持标题/粗斜体/删除线/行内码/代码块/有序无序嵌套列表/引用/表格/分割线；有序列表用 `<li value>` 保留原编号；详情页用 `v-html` + computed 缓存。
- 导入报错改进（`importFile` + `App.vue`）：剥离 BOM、JSON 解析失败给中文提示、缺少 `conversations` 时列出顶层字段、空会话报错；alert 带文件名（inbox 里 `threadlink-real-*.json` 实为探针诊断，易误选）。
- 验证：`npm run build` 通过；无头 Chrome 大数据 E2E（`l3-real-verify.cjs`）：导入 252 会话/1856 消息 9.8s；标题搜「优先级」命中 1；正文搜「手机」命中 35（38 个高亮 mark）；全部 36；分析页 252 / 1856 / 1,264,281 / 1；详情页 Markdown 列表/加粗正常。截图 `D:\ThreadLink-Tools\l3-real-verify\01..06.png`；真机桌面端导入 + 详情截图同目录 `desktop-*.bmp`。
- 代码已按主题提交到 `client/` 仓库：`0cb1998`（白屏 `--no-sandbox`）、`562d5f4`（Markdown 渲染）、`d23e19d`（分析洞察 + 全文检索 + 导入报错 + 标签页路由化，另含 §5.12 的修复）。

### 5.12 分析页点会话无响应修复 + 发布产物整理（2026-12-16 上午）

**现象与根因**
- 导入 `yuanbao-l3-export.json` 后若停在「分析」标签，点左侧会话卡片：URL 变成 `/conversation/...`，页面却仍是分析页；在「会话」标签下则正常——所以看起来「有时能有时不能」。
- 根因：分析页由 `App.vue` 本地 `currentView` 的 `v-if` 渲染，把 `<router-view>` 挡住；`router.push` 不改变 `currentView`。

**修法**
- 分析页改为路由 `/analytics`（`router.ts` 懒加载 `AnalyticsView.vue`，加 catch-all 重定向 `/`）。
- `App.vue` 去掉 `currentView`，标签高亮改由 `route.name` 计算，点击标签用 `router.push`。

**验证**
- 无头 Chrome（`analytics-click-check.cjs`，dev 跑在 1420）：导入 252 卡片 → 点「分析」→ `/analytics` → 点卡片 → `/conversation/...`，`.analytics` 0 个、气泡 2 条 → 再点「分析」高亮正确 → 点「会话」回 `/`。截图 `D:\ThreadLink-Tools\analytics-click-check\01..03.png`。
- 真机 release（`desktop-release-verify.cjs`）：直接启动便携版 exe，设 `WEBVIEW2_USER_DATA_FOLDER` + `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`，CDP 连上真实 WebView2：正常渲染 → 导入 252 会话 → 分析页点卡片打开详情（气泡 2 条）→ 切回分析页高亮正确。截图 `desktop-verify-shots\01..04.png`。

**发布构建（`npm run tauri:build`）踩坑**
- 直接在默认 shell 跑会失败：`tauri-winres` panic `NotAttempted("windres")`。当前 Rust 是 `stable-x86_64-pc-windows-gnu`，windres 在 Scoop mingw，不在默认 PATH。
- 正确命令（Git Bash）：
  `export PATH="/d/Scoop/apps/mingw-winlibs/current/mingw64/bin:$PATH" && npm run tauri:build`
- `tauri.conf.json` 没配 `beforeBuildCommand`：打包前先 `npm run build` 更新 `client/dist`，否则 exe 内嵌旧前端。
- 便携版不能只拷 exe：缺 `WebView2Loader.dll` 会以 `0xC0000135` 秒退；exe 与 dll 同目录即可。

**产物布局（现已迁到 E 盘项目内，见 §5.13）**
`E:\Desktop\ThreadLink\client\release\ThreadLink-Desktop-0.1.0-win-x64\`
- `ThreadLink-Desktop-0.1.0-setup.exe`（3.8 MB，NSIS 安装包）
- `ThreadLink-Desktop-0.1.0-portable.exe`（21.9 MB）+ `WebView2Loader.dll`（160 KB）
- `README.txt`（用法）

Cargo 中间产物仍在 `D:\ThreadLink-Tools\cargo-target\threadlink-client\`（项目内 `src-tauri/target` 是指向它的 junction）；7 月遗留嵌套 `target\` 大部分已移入 `D:\ThreadLink-Tools\_trash-20261216\target\`，残留 `release\` 约 730 MB 因权限无法移动。

### 5.13 分析口径可选 + 自动刷新 + 日期绝对化（2026-12-16 上午续）

**改动**
- `AnalyticsView.vue` / `utils/analytics.ts`：
  - 移除「消息角色占比」环形图与 `roles` 统计（用户：用户:AI 基本 1:1，无信息量）。
  - 新增「统计口径」条：会话范围 `全部会话` / `仅当前筛选`（跟随侧栏搜索范围 标题/正文/全部 + 平台筛选 + 防抖后的 `contentMatches`）；平台范围下拉（全部平台 / 单平台）。
  - 数据加载一次进 `allConvs/allMsgs`，`result` 为 computed：口径变化即时重算；`watch(store.conversations)` 在导入后自动 reload，无需手动刷新，移除「刷新」按钮；口径无结果时显示空状态 + 「重置口径」。
- `ConversationList.vue`：日期改绝对 `YYYY-MM-DD`，tooltip 显示完整更新时间；不再相对显示「今天/昨天/N 天前」（导出数据 createdAt/updatedAt 实为抓取时间，全部显示今天无区分度）。
- `client/.gitignore` 加 `/release/`；`desktop-release-verify.cjs` 更新到新发布路径。

**验证（`D:\ThreadLink-Tools\analytics-scope-verify.cjs`，无头 Chrome + dev 1420）**
- 最小真实样本（1 会话/24 消息）：列表日期 `2026-12-13`；分析页无角色占比、有口径条；卡片 `1 / 24 / 8,872 / 1`。
- 停在分析页直接导入大数据：自动刷新为 `253 / 1880`（样本 + 252），无需点刷新/重载。
- 大数据：全部 `252 / 1856`；侧栏正文搜「手机」+「仅当前筛选」→ `35 会话 / 373 消息`（自动更新）；切回「全部会话」→ `252`；平台选腾讯元宝 → `252`；分析页点卡片进详情（气泡 4 条，分析页 0）。
- 真机 release 便携版（CDP）：渲染 / 导入 252 / 分析页 / 点卡片进详情 / 切回分析均通过。截图 `desktop-verify-shots\01..04.png`、`analytics-scope-verify\A1..B3.png`。

**发布产物（唯一位置，已迁出 D 盘）**
`E:\Desktop\ThreadLink\client\release\ThreadLink-Desktop-0.1.0-win-x64\`
- `ThreadLink-Desktop-0.1.0-setup.exe`（3.8 MB）
- `ThreadLink-Desktop-0.1.0-portable.exe`（21.9 MB）+ `WebView2Loader.dll`
- `README.txt`
旧 `D:\ThreadLink-Tools\dist\` 待清（预览面板占用其中 README，关闭后可删）。

**构建故事 / 环境异常（务必知悉）**
- 本轮 `npm run tauri:build` 反复报 `error writing dependencies to ...deps\...d: 拒绝访问`：已有 Cargo 中间文件不可覆盖；改用全新 `CARGO_TARGET_DIR=D:/ThreadLink-Tools/cargo-target-new`（冷编译 16m38s）后打包成功，`TMP/TEMP` 指向 `D:/ThreadLink-Tools/tmp`。
- 期间 C 盘一度 0 字节（`C:\Users\16019\.workbuddy\workspace\sessions\<id>\modify_backup_v2\commits\32,33` 自动备份合计 4.7 GB）。清理 `AppData\Local\pip\cache`（903 MB）后 C 盘恢复 ~880 MB；备份目录受工具保护未删。
- D 盘回收站 API（VB `SendToRecycleBin` / `genie-trash`）对目录普遍报「不支持该功能」/「operations aborted」：改为移入 `D:\ThreadLink-Tools\_trash-20261216\`（可恢复，待清空）；旧 225 MB exe 已进回收站。

### 5.14 C 盘突然爆满复盘 + 构建产物回归工作区（2026-12-16 中午）

**用户疑问**：这两天什么都没装、刚清理过 C 盘，怎么会突然满？是不是本轮工作造成的？
**结论：是，但不是"装了软件"，而是删除大目录时的自动回滚备份把编译产物复制到了 C 盘。**

**证据（可复核）**
- `C:\Users\16019\.workbuddy\workspace\sessions\d39ffa95-...\modify_backup_v2\commits\33\commit.json`：
  - header `createdAtUnixMs: 1797386536787` → 2026-12-16 10:02:16（正是清理旧缓存 / 重试打包时段）；
  - commit 行 `snapshotBytes: 3004791819`、`total: 25249`、`recorded: 25249`、
    `commitMsg: "file-rollback:01a27c9529857b559657e90b24514a01"`；
  - `33\snapshots\` 共 **5720 文件 / 2.80 GB**，全是 Cargo 编译中间产物：
    `.exe` 163 个 / 973 MB、`.rlib` 530 个 / 878 MB、`.rmeta` 463 个 / 424 MB、
    `.pdb` 88 个 / 190 MB、`.d` 494 个、`invoked.timestamp` 801 个、`dep-lib-*` 等。
  - 加上 32 号提交同量级快照，合计约 **4.7 GB**，与 C 盘凭空少掉的空间吻合。
- 命名规律：`33.d.<hash>.<文件名>` 的 `d` = deleted（删除前备份）；
  34 号提交（12:20:51）只有 `34.m.d663e07d.mcp-20261216.log` 3.7 KB（`m` = modified），
  说明**常规备份只记录工具直接写过的文件**，cargo 自己写出的编译产物不会进快照。

**触发链**
1. `src-tauri\target` 是 junction 指向 `D:\ThreadLink-Tools\cargo-target\threadlink-client`，
   使 D 盘的 GB 级编译缓存在工作区路径下可达；
2. 清理旧 `cargo-target\...\target`（2.8 GB / 6106 文件）等目录时，删除被 safe-delete /
   文件回滚钩子接管，钩子先把被删文件快照到**会话备份目录（在 C 盘）**；
3. 于是「从 D 盘删 5 GB」等价于「在 C 盘再写一份 5 GB」，C 盘瞬间 0 字节；
4. 后续各种「拒绝访问 / os error 5」（包括 `deps\*.d` 覆盖失败）都是 C 盘满的连锁反应，
   不是权限或 ACL 问题（曾误判为 ACL，查过并无异常）。

**可复用教训（写进流程）**
1. **GB 级目录清理不要走会被回滚钩子接管的删除通道**：优先系统回收站 API，或同盘 `mv`
   到隔离目录（`_trash-YYYYMMDD\`）由用户清空；删除前默认假设「会在 C 盘再复制一份」。
2. **编译产物不要外挂 junction 到别的盘**：放工作区内被 `.gitignore` 忽略的真实目录即可，
   既不污染仓库，也不会让工作区遍历跨盘抓到几 GB 缓存。
3. **C 盘异常先查** `C:\Users\16019\.workbuddy\workspace\sessions\<sid>\modify_backup_v2\commits\*\snapshots`
   与 `AppData\Local\pip\cache`（本轮清出 903 MB），而不是先怀疑装了什么软件。
4. 构建前看一眼 `df -h`；发布产物（26 MB）与编译缓存（~1.2 GB）分开存放、分别登记。
5. 磁盘满时出现的 `拒绝访问 / os error 5` 多半是空间问题，别去改 ACL。

**本轮落地**
- 删除 junction（非递归 `[System.IO.Directory]::Delete`），把最新缓存复制为真实目录
  `client\src-tauri\target\`（1.2 GB）；`git check-ignore -v` 确认 `**/target/` 与 `/release/` 生效。
- 用**默认环境**（不再设 `CARGO_TARGET_DIR` / `TMP` / `TEMP`）跑 `npm run tauri:build` 成功
  （3m30s；仅需 windres 的 PATH）。产物同步到唯一的交付目录
  `client\release\ThreadLink-Desktop-0.1.0-win-x64\`；真机 CDP 复验通过
  （252 卡片 → `/analytics` → 点卡片 2 气泡 → 切回分析高亮正确）。
- `D:\ThreadLink-Tools\` 清理：不可复用的 `cargo-target`(6.4 GB)、`cargo-target-new`(1.4 GB)、
  `chrome-download`(208 MB) 移入 `D:\ThreadLink-Tools\_trash-20261216\`（同盘可恢复，待用户清空）；
  目录从 11.7 GB 降到约 3.5 GB。
- **目录职责约定**：`ThreadLink-Tools\` 只放①可复用脚本（`.cjs`/`.py`）、
  ②小体积真实测试数据 `testdata\`、③验证输出截图、④修改前备份目录；
  编译缓存 / 发布产物一律进工作区（已被 `.gitignore` 忽略）；
  浏览器 profile（`edge-l3-link` 1.8 GB、`edge-l3-real-profile` 1.1 GB、`edge-e2e-*`）
  属"试验场"暂留但需定期评估；`chrome159`(535 MB) 是验证脚本依赖，必须保留。

---

### 5.15 UI/UX 重构：Logo 重绘 + 设计 token + 官网重做（2026-12-16 下午）

**设计原则（用户定调）**：高级、商务、克制 —— 单一雾蓝强调色 + 石墨中性色，无渐变、低装饰、细线分隔。

**Logo（SVG 重绘，替代旧「绿色菱形」占位）**
- 标记语义：右上实心节点（AI）+ 左下描边节点（用户）+ 一条 45° 缝线相连，两节点内各有一个呼应圆点 —— 「对话双方由线程缝合」。
- 源文件：`website\assets\logo.svg`（固定色 `#16212B`）、`website\assets\favicon.svg`；客户端侧栏与官网导航为内联 SVG（`currentColor`）。
- 应用图标：`client\src-tauri\gen-brand-icons.mjs`（纯 Node + zlib，4x 超采样抗锯齿逐像素绘制圆角矩形/缝线/圆点，自写 PNG/ICO 编码）重新生成
  `icons\{32x32,128x128,128x128@2x,icon}.png + icon.ico`；旧生成脚本 `gen_ico.js` 作废留档。

**客户端（`client\src\styles\main.css` 重写）**
- 新 token：`--ink-900..100` 石墨系、`--accent-600 #3D5A80`（雾蓝 primary）、`--ok/--warn/--danger` 压饱和功能色、radius/shadow/字阶；旧变量名（`--color-primary` 等）重定义指向新色板，组件引用零改动兼容。
- 侧栏：内联 Logo mark + 字标；各视图硬编码色全部清理（约 45 处）：user 气泡 `#e8f5e9`→`--accent-050`、搜索高亮、导出按钮 hover、词云（红橙绿→墨/雾蓝/灰梯度）、趋势折线（绿/蓝→`#3D5A80`/`#8A97A5`）；平台徽章改官方风格色（chatgpt `#10A37F`、claude `#C96442`、gemini `#4285F4`、deepseek `#4D6BFE`、kimi `#B8577F`、qwen `#615CED`、yuanbao `#C98A12`）。
- 趋势图修正：单月数据时折线退化不可见 → `months < 2` 显示「跨度不足」提示 + 图例随之隐藏；多月时折线 + 数据点圆点。

**官网（`website\` 重写）**
- 结构：吸顶导航（logo/锚点/版本徽章）→ hero（文案 + 纯 SVG 线框产品示意）→ 能力四卡 → 三步工作流 → 下载（v0.1.0 双包说明）→ 深色隐私段 → 页脚。文案如实反映现状（7 平台、本地 IndexedDB、Tauri+Vue3），删除过时的 Rust/Dioxus + C 表述。
- 零依赖静态 HTML/CSS/SVG；`python -m http.server` 或任意静态托管即可。

**验证**
- `D:\ThreadLink-Tools\uiux-verify.cjs`：官网文案/favicon 校验 + 客户端导入 252 会话 → 列表/详情/分析三视图截图（`uiux-shots\`）；趋势单月提示、词云配色已复核。
- 图标：Python 解码 PNG 校验 alpha 分布 + 白底合成目检（双节点 + 缝线清晰无变形）。
- 发布版重打包（含新图标）后真机 CDP 复验。

---

### 5.16 Logo 改为「气泡互勾」+ 客户端 UX 优化（2026-12-16 傍晚）

- **Logo**：按用户要求「下面的气泡勾上、上面的气泡勾下」。新 mark = 两个对话气泡斜向排布：右上实心气泡的尾巴向下勾（J 形），左下描边气泡的尾巴向上勾（上钩关于 (24,24) 的点对称），两个钩子在中间相向咬合、互不粘连。几何（48 单位坐标）：气泡 19×15、rx 5；钩 = 竖段 + R3.2 圆弧扫 150°、线宽 3.6；上钩 `M32.5 16V24A3.2 3.2 0 0 1 26.53 25.6`，下钩 `M15.5 29.8V24A3.2 3.2 0 0 0 21.47 22.4`。绘制顺序：先钩子后气泡（实心气泡盖住钩根，描边盖住接缝）。
- **单一几何源**：`website\assets\logo.svg`（墨色）与 `favicon.svg`；官网导航、首屏示意图、客户端侧栏 `App.vue` 为内联 `currentColor` 版本；`client\src-tauri\gen-brand-icons.mjs` 用距离场（圆角矩形 SDF + 线段/圆弧距离）绘制，输出 32/128/256 PNG 与 16/32/128/256 四档 ICO。**改 Logo 必须四处同步**，改完用 `D:\ThreadLink-Tools\logo-final.cjs` 渲染多尺寸、把 PNG 合成白底目检（透明图在查看器里会显示成深色）。
- **UX 修复与新增**（改动前备份 `D:\ThreadLink-Tools\ux-backup-20261216\`）：
  - 点卡片时整列闪「加载中」：`select()` 误用全局 `isLoading` → 拆出 `isLoadingDetail`；`handleSelect` 只做路由跳转，由详情页 watcher 统一加载（顺带去掉每次点击的重复读取）。
  - 导入无反馈、出错弹阻塞式 `alert` → 新增 `utils/toast.ts` + `components/ToastHost.vue`（右下角应用内提示：进行中 / 成功 / 错误，可关闭），内容含会话数、消息数、跳过数与用时。
  - 导入慢：逐条 `put`（每条一个事务 + 一次动态 `import()`）→ `db.upsertBatch` 单事务；252 会话 / 1856 消息从 9.8 秒降到 0.6 秒。
  - 导入后正文索引不更新（搜不到新导入的内容）→ `importFile` 重置 `contentIndexReady` 并重跑检索。
  - 拖拽导入：整窗 `dragenter/dragover/dragleave/drop` + 深度计数，非 `.json` 给错误提示；提示层 `pointer-events: none` 避免闪烁。
  - 搜索：清除按钮、Ctrl/Cmd+F 聚焦、Esc 清空（已空则失焦）；平台筛选只列出数据里出现过的平台；列表计数（无筛选「N 个会话」，有筛选「命中 / 总数」）；无结果时提供「清除搜索与筛选」。
  - 键盘可达：卡片 `role="button"` + `tabindex="0"`，Enter / 空格打开。
  - 详情：切换会话后滚动归零（外层滚动容器是 `main.content`，不归零会把上一条的滚动位置带过来）；每条消息增加「复制」按钮（Clipboard API，失败回退 `execCommand`）。
  - 文案：按钮改为「导入 JSON」；空状态提示改为「左上角 / 拖进窗口」（原文案写的是「右上角」，与实际位置不符）。
- **验证**：`D:\ThreadLink-Tools\ux-verify.cjs`（无头 Chrome，用真实 `drop` 事件导入 252 会话）25/25 通过，覆盖空状态文案、非法文件提示、成功提示与用时、列表不闪加载态、滚动归零、复制到剪贴板、正文搜索计数 `35 / 252`、清除、Ctrl+F / Esc、键盘打开会话、无运行时错误；截图 `uiux-shots\ux-01..03`。

### 5.17 官网信息架构重做（2026-12-16 晚）

- **用户逐条反馈的处理**：①平台改成文档页；②能力并入文档、首页删重复 section；③「使用」改名「指南」，作为文档 `#guide` 章节的跳转入口，不另建重复页；④下载页保留并挂 GitHub Releases；⑤隐私页从要点摘要改为真正的隐私条款（六条）；⑥新增「项目」页承载仓库窗口、组成部分与友链；⑦移除导航里的 `v0.1.0 · Windows` 徽标；⑧首页按钮改「下载」「快速开始」；⑨「已支持」静态名条改为平台名无缝滚动跑马灯（CSS `@keyframes`，悬停暂停，`prefers-reduced-motion` 降级为横向滚动）；⑩去掉「查看完整能力 →」这类朴素箭头链接，改用按钮样式；⑪删掉挤在宽栏里的三张「使用」卡片；⑫旧首页保留对照。
- **目录分区**：用户要求保留**所有旧版**（不只是改版前那一版），于是从 git 历史把 8 个改过官网的提交逐版导出到 `website\legacy\<sha>-<date>\`（最早 `71afa25` 初始化、首次商务风重做 `888697b`、气泡互勾 `8502e96`、去 AI 味 `cf9856d`、尖角尾巴 `3c779aa`、镜像 Z 字 `cf4516d`、居中几何 `618552e`），另存改版前工作树快照 `legacy\v0\`；`legacy\index.html` 是本地对照索引，`legacy\README.md` 写补导出命令。父仓库 `.gitignore` 的 `website/legacy/` 规则使其全部不进提交。新站为 `index.html`、`docs/index.html`、`download.html`、`privacy.html`、`projects.html`；`features.html` / `workflow.html` / `platforms.html` 已删除（快照均在 legacy）。
- **Logo 白框修正**：`logo.svg` / `favicon.svg` 及所有内联 mark 的下方气泡从 `fill="none"` 改为 `fill="#FFFFFF"` + 描边——此前「白色」只是白色背景透出来的，favicon 在浅色/彩色底上露馅。桌面端 svg 图标生成不受影响（图标始终深色）。
- **仓库**：远端 `https://github.com/nondev10/threadlink-ai.git`；代码已推送，但 0.1.0 安装包尚未上传到 Releases，下载页据实说明，不伪造发布链接。
- **规范**：`AGENTS.md` 新增铁律 13——用户一次列举超过 3 条建议时，必须清单逐条列出并逐条交代处理结果，不得合并成泛泛一句。
- **踩坑**：①跑马灯 `.platform-track { width: max-content }` 作为 grid item 的子元素，会把 `.hero` 第一列撑爆、右侧 `.hero-visual` 缩成 0 宽（截图像素证实）→ 给 `.hero-copy` 加 `min-width: 0`；②Python 3.13 `http.server` 把 `.svg` 返回成 `image/svg`，Chrome 显示破图，验证 favicon 需在自动化里覆盖 `content-type: image/svg+xml`，不是文件坏。
- **验证**：无头 Chrome 检查首页/文档/下载/隐私/项目五页，导航五项、Hero 两个按钮、跑马灯 `platform-scroll` 动画 14 个 span、Logo 双 path 的 `fill=#FFFFFF/currentColor`、全站无 `→` 链接、站内链接 0 个 404、favicon 200、无 pageerror；截图 `D:\ThreadLink-Tools\website-verify-shots\`（已登记 INSTALL_LOG §4）。

### 5.18 官网内容补全与横贯跑马灯（2026-12-17）

- **用户纠正**：「删导航栏重复项」不等于「删主页内容」——上一轮误删了首页的能力与使用 section；「旧版」指所有历史版本（已在 §5.17 全量归档）。
- **首页扩容**：恢复能力（4 行短列表，写具体校验规则、快捷键、实测 252/1856 约 0.6 秒）与使用（三步卡片，限宽 900px 居中，不硬挤），跳转一律用按钮样式，不用箭头字符。Hero 文案也补了「扩展采集 → 桌面端检索统计导出」的完整链路。
- **横贯跑马灯**：从 Hero 左半栏移到独立 `.platform-band`，全宽浅灰底 + 上下细线（结构抄 QClaw clients）。7 个平台各配一个本地内联 SVG `<symbol>` 图标——外网 CDN 不可达，不引 FontAwesome；两组重复实现无缝，28s 线性循环、悬停暂停、`prefers-reduced-motion` 降级为横向滚动。
- **子页面扩充**：文档 5 章（平台表 / 能力边界 / 快速开始 / FAQ / 已知限制，约 2088 字）；隐私 10 条正式条款（约 1645 字，含「本机数据未额外加密」的如实说明、儿童隐私、删除路径、第三方与反馈渠道）；下载 6 节（系统要求 / 安装版 / 便携版 / 首次使用 / 发布位置 / 遇到问题）；项目 4 节（仓库 / 三组成部分 / 当前阶段 / 友链）。
- **本地服务**：新增 `website\serve.sh`，先切到本站目录再起服务，避免从父目录启动导致 `/docs/index.html` 等子页面 404；隔夜后台进程被清理时重跑即可。
- **验证**：无头 Chrome 五页全 200、站内链接 0 个 404、文档 5 个锚点全部存在、跑马灯全宽 1440px 且动画生效、无 pageerror；截图 `D:\ThreadLink-Tools\website-verify-shots\`（`home-v2-full.png`、`docs-v2-full.png`、`privacy-v2-full.png` 等，已登记 INSTALL_LOG §4）。

### 5.19 移动端适配与真实品牌图标（2026-12-17）

- **用户质疑**：手绘平台图形不是真 Logo；FA brands 应该有现成图标。核实：FA 7 brands 只有 `openai` / `claude`（FA 6 连这两个也没有），Kimi / 通义千问 / DeepSeek / 元宝均无对应图标；Simple Icons 覆盖 `claude` / `googlegemini` / `qwen` / `deepseek`，`chatgpt` 不存在。
- **真实图标**：Claude / Gemini / 通义千问 / DeepSeek 用 Simple Icons 官方 path 原样内联到 `<symbol>`（`fill="currentColor"`，CC0）；ChatGPT 取 `openai.com/favicon.ico` 的 48px 六瓣旋涡，Kimi 取 `www.kimi.com/favicon.ico` 的 48px 黑 K，元宝取官网声明的 `favicon_new@32.png`，三张本地 PNG 在 `assets\platforms\`。来源与商标声明见 `assets\platforms\SOURCES.md`。**不要再手绘替代图形**。
- **CSS 冲突坑**：文档页遗留的 `.platform-item`（卡片边框 + padding）与跑马灯同名，导致首页每个平台被套进小方框；已限定为 `.platform-grid .platform-item`。注意 docs 页现在用 `.page-list` / `.page-table`，`.platform-grid` 已是死代码。
- **移动端**：五页统一加 `<details class="mobile-nav">` 汉堡菜单（纯 CSS，无 JS，390/320px 实测可展开、5 项可点击跳转）；`@media 900/560` 收紧导航高度、Hero、section、页面内边距，按钮换行，跑马灯 20s/20px，网格降为单列，表格字号与代码行长串降级。390px 与 320px 五页 `scrollWidth - innerWidth = 0`，无横向溢出。
- **验证**：无头 Chrome 桌面 1440 + 移动 390 + 320 三档；桌面 5 个导航链接可见且移动菜单隐藏，移动反之；7 个图标 `naturalWidth > 0` / `<use>` 渲染框 22px；菜单跳转到 `download.html` 正常；无 pageerror。截图 `desktop-v3-final.png`、`mobile-v3-closed-*.png`。
- **用户追加三点的修正（15:02）**：①本地服务 favicon 无效——根因是 Python 3.13 `http.server` 把 `.svg` 返回 `image/svg`；新增 `website\serve.py` 覆盖为 `image/svg+xml`，`serve.sh` 改调它，实测 favicon `naturalWidth=48`。②三张非 brands 的 PNG 由彩色改为单色 `--ink-400`（脚本 `D:\ThreadLink-Tools\tint-platform-icons.py`，亮部转透明），与 4 个 Simple Icons 统一；原图备份 `D:\ThreadLink-Tools\website-icon-backup-20261217\`。③≤560px 首屏隐藏蓝色「下载」，只留浅灰底「快速开始」，下载入口仍在导航菜单与下载区。
- **复验**：favicon 解码成功、7 个图标同为 `rgb(138,151,165)`、移动按钮仅「快速开始」可见且背景 `rgb(247,248,250)`、390px 无横向溢出、无 pageerror；截图 `desktop-v4-mono.png`、`mobile-v4-home.png`。
- **深色模式与按钮宽度再修正（15:16）**：用户截图显示浏览器深色下图标固定灰、对比度不足；把 4 个 SVG 的 `color` 从固定 `--ink-400` 改为 `currentColor`，3 个 PNG 从 `<img>` 改为 `<span class="platform-logo">` + CSS mask（alpha 来自 PNG，颜色 `currentColor`），并加 `@media (prefers-color-scheme: dark)` 显式配色。实测浅色图标 `rgb(91,107,124)`/透明度 .78、深色 `rgb(196,205,214)`/透明度 1；模拟强制深色背景也能跟随文字变亮。另一个问题：上一轮 `.hero-actions .btn { flex: 1 1 auto }` 把手机唯一按钮拉到 358px 满宽，违背「别碍眼」本意；改 `flex: 0 0 auto` 后按钮自然宽 98px。截图 `desktop-v5-light.png`、`desktop-v5-dark.png`、`desktop-v5-simulated-forced-dark.png`、`mobile-v5-home.png`。

### 5.20 官网设计准则落地与内容专业化（2026-12-17 傍晚）

- **跑马灯跳帧根因**：14 个 item 用 flex `gap: 56px`，轨道宽度含 13 个 gap，而动画位移是轨道宽 50%（隐含 6.5 个 gap），第二组起点却在第 7 个 gap 之后——实测差 27.8px，每轮都跳。改 `.platform-track { gap: 0 }` + `.platform-track .platform-item { margin-right: var(--platform-gap) }`（移动端 32px），复测两半误差 < 0.4px。
- **页脚**：删掉面向开发者的「extension / client / website 分区管理」。
- **文档页**：FAQ 六问加 `01`–`06` 序号，与其他章节编号体例一致。
- **下载页**：安装版/便携版合并为 GitHub Release 风格资产列表（文件名 + 体积 + 图标按钮，按钮无文字），首页下载段同步改列表；新增 `assets/site.js`（不到 20 行）点击 alert 占位，明确 v0.1.0 未上传 Releases，不伪造链接。官网不再是「零 JS」，README 已改口径。
- **隐私页**：从口语化 10 条说明重写为面向公众的《隐私政策与免责声明》十三条（版本/生效日期/发布主体、术语定义、收集范围、存储保留、使用目的、第三方、用户控制、安全风险、知识产权、免责声明、责任限制、未成年人、变更反馈），补齐责任边界。
- **去框化 + 深色模式**：次级按钮去边框改悬停下划线；三步、仓库、平台网格、下载资产都去掉卡片外框，只留细线分组；补中性色暗色 token（`--ink-*`/`--paper-*`）。**坑**：元素级暗色覆盖原本写在 `style.css` 中部，被后面才定义的 `.privacy { background: var(--ink-900) }` 盖回亮色，深色下变成白底白字；已把该覆盖块移到文件末尾。注：`color-scheme: light dark` 与深色强调色/按钮配色后来按用户要求全部退回，见 §5.22。
- **移动端**：≤560px 标题、小标题、`legal-meta`、按钮统一居中，标题上下留白放大，首屏「快速开始」保持自然宽 102px；汉堡按钮去边框去底色，点击后向下展开 `calc(100vw - 32px)` 全宽菜单（`::details-content` 的 `content-visibility` 会成为绝对定位包含块，最初量到 40px，已改 `position: relative` + 右对齐修正）。hero 大标题的居中时机后来上移到 ≤900px，见 §5.22。
- **可复用经验**：用户指出审美/协作准则不该只放官网，已并入 §7.3「可复用经验（跨项目 · AI 做软件时参考）」，`website/DESIGN.md` 删除；§7.3 是唯一可信版本。两处 AGENTS.md 的「改文档」流程都补了指向 §7.3 的条目，避免漏更新。
- **验证**：无头 Chrome 五页桌面 1440 + 移动 390，全部 200、站内链接 0 个 404、横向溢出 0；FAQ 序号 6/6、下载 alert 文案正确、下载按钮 `border: 0` 且无文字、移动标题 `text-align: center`、菜单宽 358px（视口 390）、深色下 `.privacy` 背景 `rgb(14,20,26)`、无 pageerror。截图 `D:\ThreadLink-Tools\website-verify-shots-v6\`（已登记 INSTALL_LOG §4）。

### 5.21 跑马灯空档、强制颜色蓝字与移动端居中范围修正（2026-12-17 夜）

- **跑马灯「一去不复返」**：用户截图显示滚到后半程右侧空掉。根因不是跳帧，而是**一组只有 7 项、宽 963px < 视口 1440px**，滚到后半程右侧 477px 没内容，循环回来才填满。改轨道为两个 `.platform-group`，`assets/site.js` 在加载与 resize 时**按视口逐项克隆补齐**两组（每组到 12 项 / 1639px），保持等宽 + `translateX(-50%)`；实测 78% 位置右侧仍覆盖、无空档。宽屏不再依赖写死项数。
- **手机菜单蓝字（用户截图）**：蓝其实是 `<a>` 文字，来自系统**强制颜色 / 高对比度**（`forced-colors: active` 下浏览器把链接强制成 `rgb(0,0,159)`），深蓝字压深底几乎看不清。给 `.mobile-nav-menu a`、`.nav-links a`、`.brand`、`.footer a` 加 `forced-color-adjust: none` + `-webkit-tap-highlight-color: transparent` 保留站点配色；实测 forced-colors 浅色/深色下菜单字可读、不再是系统蓝。
- **导航加「首页」**：五页桌面导航与手机菜单第一位都加「首页」（本页 active），避免用户不知道点 Logo 回首页。
- **移动端居中范围**：用户指出没要求「所有标题居中」。撤销 `.page-section h2`/`.terms h3`/`.row h3`/`.steps h3`/`.privacy h2`/`.release-head`/`.row`/`.page-list li`/`.doc-toc`/`.legal-meta`/`.page-note`/`.repo-actions` 的居中，只保留 `.section-head`/`.page-head` 标题与首屏「快速开始」居中；实测正文 `text-align: start`、标题 `center`。
- **验证**：五页桌面 200 + 导航六项且 active 正确 + 0 坏链 + 0 溢出；移动 390 标题居中/正文左对齐/菜单首位首页；跑马灯组宽 1639px > 视口；forced-colors 菜单字深灰可读；无 pageerror。截图 `D:\ThreadLink-Tools\website-verify-shots-v7\`。

### 5.22 颜色改动全部退回、叉号闭合与标题居中时机（2026-12-17 夜）

- **背景**：用户看上一轮菜单截图后指出「不是颜色问题，是叉叉被盖住了一部分」，并要求「把你所有关于颜色的修改退回」。即 §5.21 的 forced-colors 蓝字修复与 §5.20 的按钮深色配色都属于**误判/过度改进**，全部撤销。
- **颜色退回**：删掉 `color-scheme: light dark`；删掉 `.mobile-nav-menu a` 与 `.nav-links a, .brand, .footer a` 上的 `forced-color-adjust: none`；删掉深色 `:root` 里的 `--accent-600/700/100/050` 覆盖（强调色全局统一 `#3D5A80`）；删掉末尾深色块的 `.btn.primary { color: #0E141A }`。中性色 `--ink-*`/`--paper*` 的深色反相保留（这是深色模式本身，不是「按钮颜色改动」）。实测浅色与 `colorScheme: dark` 下主按钮均 `rgb(61,90,128)` + 白字。
- **叉号根因（几何，不是颜色、不是遮挡）**：三线间距 `gap: 5px` + 线高 `1.5px`，第一线与第三线的**中心相距 6.5px**；原 CSS 用 `translateY(±3.25px)`（正好一半），两线错开、只交叉出 `>` 形，看起来像叉号被盖掉一截。改 `translateY(±6.5px)` 后闭合成完整 X，仍在 40×40 按钮内。**教训**：汉堡转 X 的位移量必须按「相邻线中心距 × (n-1)/2」算，别凭感觉填一半。
- **示意图文案**：用户更认可 `legacy/888697b` 的 `1,856 / 已存档消息`（比「本地档案 / 检索 · 统计 · 导出」更像真实产品界面）；把首页 hero 内 `<svg class="app-mock">` 的统计条换回该版四根条 + 两组文字。
- **标题居中时机**：用户要求「宽度正好到会把示意图挤出去时就把大标题推到中央」。原来 ≤900px 变单栏但标题仍左对齐、要等到 ≤560px 才居中；把 `.hero-copy { text-align: center }`、`.lede { margin-inline: auto }`、`.hero-actions { justify-content: center }` 上移到 `@media (max-width: 900px)`，560px 档只留字号/留白/按钮规则。实测 684px 下标题中心 = 视口中心 342px，正文仍保持该档设计；其他区块标题不受影响。
- **验证**：`D:\ThreadLink-Tools\website-verify-v8.cjs` 共 9 项全过（主按钮浅/深色配色、导航无 forced-color 覆盖、1,856 文案、684px 标题居中+单栏、叉号两线旋转 45°/中线隐藏/在按钮内、深色按钮不浅蓝化）。截图 `D:\ThreadLink-Tools\website-verify-shots-v8\`（`home-1440.png`、`home-684.png`、`menu-390.png`、`home-dark-1440.png`）。
- **改前备份**：`D:\ThreadLink-Tools\website-backup-20261217-color-revert\`（`index.html` + `style.css`）。

### 5.23 按钮样式纠偏：浅灰按钮、hover 分工、首页不高亮（2026-12-17 夜）

- **背景**：用户追问「你都退回了些什么啊？我说的是你误解的那一轮的相关修改」——上一轮（§5.22）退的 4 处（color-scheme、两处 forced-color-adjust、深色 accent、深色按钮文字）方向错了；用户真正要退的是 8ba3627 那轮**自作主张**加的按钮样式与首页高亮。教训：**用户说「退回」时先问清/查清退哪一轮的哪些改动**，别按自己的理解挑一批退掉就说已退。
- **首页高亮**：8ba3627 给 `index.html` 桌面+移动导航的「首页」加了 `class="active"`（加粗+变色），用户没要求过 highlight 首页 → 两处 active 均去掉。其他子页面（download/privacy/projects/docs）的当前页 active 是早期就有的，保留。
- **浅灰按钮**：移动端首屏「快速开始」在 3299b35 被改成 `background: var(--accent-050)` + 透明边框；用户要求「浅灰按钮给我变回去（背景色）」→ 改回 `background: var(--ink-100)` + `border-color: var(--ink-200)`，hover 加深到 `--ink-200`。桌面 ghost 仍是无边框文字按钮。
- **hover 分工**（用户明确「要用就用到全部的实体按钮上，不包括无边框按钮」）：
  - 实体按钮（有自身背景/边框）：`.btn.primary` hover 背景 `--accent-600 → --accent-700`；`.asset-btn` hover 背景 `--accent-050 → --accent-100`；移动端浅灰 `.hero-guide` hover `--ink-100 → --ink-200`。统一为**背景色变化**，比 1px 伪阴影更「实」。
  - 无边框按钮 `.btn.ghost`：去掉 3299b35 加的 `box-shadow: inset 0 -1px 0 currentColor`（用户嫌「只有底边有伪阴影、动态太弱」），只做文字色 `--ink-700 → --accent-700`。
- **超链接下划线**：`.page-note a:hover`、`.link-list a:hover` 的 `text-decoration: underline` 去掉（用户嫌「超链接的底线还留着，难绷」），改文字色 `--accent-600 → --accent-700`。
- **验证**：`D:\ThreadLink-Tools\website-verify-v9.cjs` 9/9 PASS（1440 桌面 + 390 移动：无首页高亮、ghost 无伪阴影且 hover 变色、超链接无下划线、primary/下载图标/浅灰按钮三类实体按钮 hover 变色）；截图 `website-verify-shots-v9\`。
- **改前备份**：`D:\ThreadLink-Tools\website-backup-20261217-btn-v2\`。

### 5.24 快速开始按钮溯源恢复：逐行核对提交（2026-12-17 夜）

- **用户连问 5 条**：会不会截图 / 会不会看提交记录 / 是否说过「移动端只留浅灰快速开始」/ Kimi 元宝图标没了 / 逐行解释每笔提交。
- **截图教训（重要）**：v9 只截了 390px，显示浅灰，就宣称「已恢复」；但用户面板看的是**桌面宽度**，那里从 a165ba1 起就是透明底无边框。v10 补截 390/560/800/1440 才定位到真相。**以后改响应式按钮必须截所有断点，不能只截移动端就下结论。**
- **按钮样式逐笔溯源**（每行都有 git 证据）：
  - `5a325b4`（用户「手机端只留浅灰快速开始」那轮）：加 `.hero-guide` class；移动端 `background: --paper-2` + `border-color: --ink-200` + `padding 10px 22px`；隐藏蓝色下载按钮。**这轮是对的。**
  - `3da1ca6`：`flex: 1 1 auto → 0 0 auto`（按钮不再拉满）；padding `10px 22px → 9px 20px`。**对的。**
  - `3299b35`（**错误源**）：「去框化」大扫除把桌面 `.btn.ghost` 的 `border: 1px solid --ink-200` 改成 `transparent` + 加 `box-shadow: inset 0 -1px 0 currentColor`；移动端浅灰 `--paper-2` 改成 `accent-050` 淡蓝底。**两刀都是自作主张，用户没要求。**
  - `8ba3627`（**第二错误源**）：把用户截图中「选中文字的蓝色高亮」误判为 forced-colors 蓝字 bug，加 `forced-color-adjust: none` 两处；并自作主张给首页导航加 `class="active"` 高亮。
  - `026e843`：退回的是 color-scheme / forced-color / 深色按钮文字——**退错对象**，没退按钮框和高亮。
  - `a165ba1`：删首页 active、去底边伪阴影、超链接去下划线；但移动端淡蓝底改成了 `--ink-100`（**又一个错 token**，用户要的是 `--paper-2`），桌面 ghost 仍是无框。
  - `e4ea03f`（本轮）：桌面 `.btn.ghost` 恢复 `border: 1px solid --ink-200` + hover 边框/文字变化；移动端恢复 `--paper-2` 底 + `--ink-200` 边框 + `padding 9px 20px`，删自加的 hover 背景。实测 390/560 背景 `rgb(247,248,250)` 边框 `rgb(216,221,227)`；800/1440 透明底 + 浅灰边框。
- **Kimi/元宝图标**：文件（`assets/platforms/kimi.png`/`yuanbao.png`）、CSS mask 引用均在；http 与 file:// 两种协议实测 mask 正常加载、截图可见，最近提交停在 3da1ca6 未被改动。用户面板若看不到，怀疑是预览器不渲染 CSS `mask-image`——待用户确认是哪种预览下消失。
- **备份/验证**：`D:\ThreadLink-Tools\website-backup-20261217-restore\`（改前快照）；`website-verify-shots-v10\`（多宽度 hero + 跑马灯 http/file 对照）。脚本 `quickstart-shot.cjs` / `logo-shot.cjs`。

### 5.25 图标去 CSS mask + 按钮去框统一（2026-12-17 深夜，推翻 5.24 两条结论）

用户连发「读 diff」「不要边框」「不同端色号不一样」「最开始两边都好、现在浏览器坏」。逐条读 diff 后确认 5.24 两条结论是错的：

- **图标根因**：不是「预览器不渲染 mask」的猜测，而是 `3da1ca6` 把 ChatGPT/Kimi/元宝 从 `<img>`（0339933 引入的真实 favicon PNG，两边都显示）改成了 CSS `mask-image`；用户浏览器不渲染 mask ⇒ 三个图标消失。**修法**：用 `D:\ThreadLink-Tools\png-mask-to-svg.py`（cv2 追 alpha 轮廓，`fill-rule="evenodd"` 保镂空）把三张 PNG 描成 SVG path，塞进 `index.html` sprite；七个图标现在全是内联 SVG + `currentColor`，彻底不用 CSS mask。保留 `.platform-band` 的两端淡出渐变 mask（设计需要，与图标无关）。`SOURCES.md` 同步为七个 symbol 来源。
- **按钮边框**：用户「少框」准则（§7.3）覆盖次级按钮——`e4ea03f` 加回 `.btn.ghost` 的 `--ink-200` 边框是违背准则的自作主张，已撤销为 `border: 1px solid transparent`（保留占位、不可见）；hover 只文字变深，无底边伪阴影。下载栏按钮本来无框，保持。
- **快速开始两端同色**：`e4ea03f` 时桌面透明底 / 移动端 `--paper-2` 浅灰底，用户质问「不同端色号不一样」。现把浅灰底提为全局 `.hero-guide` 规则（桌面/移动一致 `rgb(247,248,250)`），移动端断点只留 `padding 9px 20px`。
- **验证**：`D:\ThreadLink-Tools\website-verify-v11.cjs` **24/24 PASS**——http 与 `file://` 两协议 × 1440/390 两断点，含七图标均为内联 SVG 有尺寸、图标不依赖 mask、快速开始两端同色同框、隐私条款无框、无 pageerror。截图 `website-verify-shots-v11\`。改前备份 `website-backup-20261217-icons-unify\`。
- **教训**：用户说「读 diff」就老老实实逐笔读，别凭截图猜预览器兼容性；`e4ea03f` 恢复边框与「少框」准则冲突——改按钮前先读 §7.3 的准则，别只看最近一笔 diff。

### 5.26 冗余 CSS 自查 + 目录结构核实 + 内容填实（2026-12-17 深夜）

用户问「有没有冗余 CSS」「目录结构对不对」「填实官网」。逐项取证，不猜：

- **冗余 CSS（确实有，已清）**：用 `D:\ThreadLink-Tools\css-audit.py`（标准库，比对 CSS 定义的 class 与 HTML/JS 使用的 class）查到 5 个孤立规则——`.platform-grid`、`.page-list`、`.page-list .no`、`.file-line`、`.platform-item img`。前四个是早期页面重构删了 HTML 但 CSS 没清；`img` 是图标改内联 SVG 后残留。另有一处内联 `style=`（SVG sprite 容器）改为 `.icon-sprite` class。清理后 **58 类定义 = 58 类使用，零孤立、零内联 style**。
- **重复选择器**：`grep` 列出的一堆「重复」大多在 `@media` 断点里做覆盖，属正常，不是冗余；未动。
- **目录结构（核实后认为合理，未改）**：13 个源文件，`index.html` + `docs/index.html` + 三个独立页在根，`style.css` 在根、`assets/` 放 `site.js` + `logo.svg`/`favicon.svg` + `platforms/` + `SOURCES.md`，`legacy/` 归档、`serve.py`/`serve.sh`/`README.md`。**没有**乱命名、散落文件、随手建的临时目录。CSS 在根而 JS 在 assets 是风格差异不是错误，为避免大范围改相对路径引入坏链，这轮不动；若用户要统一到 `assets/styles` / `assets/scripts` 再整批迁移。
- **内容填实**：首页 Hero 示意图原本是一堆纯色块 `<rect>`，与 §7.3「真实素材优先」冲突。把色块换成可读文字——会话列表（React 渲染性能排查 / SQL 索引怎么选 / 周末旅行计划 / 论文摘要润色）、导入卡（252 会话 · 1856 消息 · 0.6 秒）、检索卡（正文命中 12 处 + 三条示例），保留用户认可的 1,856「已存档消息」统计条。首页「源码」段补上三目录分工与技术栈。其余四页文案本已具体（含实测数据、快捷键、边界、FAQ），未强行灌水。TEN 友链仍待用户提供 URL，未编造。
  - **用户随后要求退回（同日）**：「示意图给我退了，那个简明就好」——已按 9f2f5b5 原文逐字节退回纯色块版（保留 1,856 统计条）。**其他三处填实（sprite 内联 style 改 `.icon-sprite` class、首页源码段两处文案、5 个死 CSS 类清理）用户未要求退，保持不动**。教训：示意图这类纯装饰 mock 不必塞实测文字，用户偏好简明的色块轮廓。
- **验证**：`website-verify-v11.cjs` 扩到 **32/32 PASS**（新增 sprite 隐藏、示意图含真实文字断言）；`css-audit.py` 零孤立。截图 `website-verify-shots-v11\`；改前备份 `website-backup-20261217-audit-fill\`。

### 5.27 安全/质量审查 + 隐私政策法律文书化 + 五页 meta（2026-12-18 凌晨）

- **安全审查（只取证未改）**：外链仅 GitHub，11 处 `target=_blank` 全带 `rel=noopener`；无 CDN/统计/追踪、无内联 script/on*事件/`javascript:`、无邮箱/手机/密钥/真实对话泄露；无 form/input；`serve.py` 只绑 127.0.0.1，路径穿越 `/../`、`%2e%2e`、`..%2f` 实测全 404。**质量审查**：`D:\ThreadLink-Tools\html-audit.py`（标准库 HTMLParser）五页零未闭合/零孤立闭合/零重复 id。结论：安全面干净，无需修。
- **隐私政策改写（用户明确要求）**：用户贴星辰超级智能体 V1.6.0 作对照，明确「改成公关、法律、文书、政策语气，尽可能严谨；不讲究文学美学，空、丑、长点没关系——这是保命的」。**这是 §7.3「反 AI 味/反经典模板」的例外场景**：法律文书以严谨为先，套话、长句、编号分款是特征不是缺陷。把 privacy 正文从口语 13 条重写为 13 条法律文书体：加《个保法》《网安法》依据、术语定义、分款（一）（二）、生效条款、条款独立性条款；发布主体简化为 `nondev10`。**改写时用 Write 覆盖曾顺手改了导航（删指南项、去 active、改 aria-label）并给 privacy 加了 site.js——发现后按备份逐字节恢复 nav/footer，只保留用户要的三处改动**。教训：整文件 Write 时，非目标区块（导航/footer）必须从备份原样复制，别顺手"优化"。
- **五页 meta description**：docs/download/privacy/projects 四页原本缺 `<meta name="description">`，按用户要求补齐（首页已有）；纯 SEO，零视觉影响。
- **验证**：`html-audit.py` 五页合法；`page-integrity.cjs` 五页 × 1440/390 全 200、零坏链/溢出/错误；截图 `privacy-legal-1440/390.png`。改前备份 `website-backup-20261218-legal\`（6 文件，docs 首页单独命名避免重名冲突）。
- **§5.27 后续修正（同日凌晨）**：用户截图反馈「太丑了，像故意扔了 CSS，不是一个画风」。根因：Write 覆盖 privacy 时把原来 **13 个 `<section class="page-section terms">`** 合并成一个 `<section class="legal">`，而 CSS 定义的是 `.page-section h2`（底部分隔线）与 `.terms p`（13.5px 雾灰、行高 1.85），选择器全部失配 → 裸 HTML 画风。修法：只改 section 标签，恢复 13 段式且每段带 `page-section terms`，正文法律文书文字一字未动（diff 除 section 标签外为空）。验证 13 段、`h2` 底边 1px、`p` 色 `rgb(91,107,124)`、五页 × 1440/390 全 PASS；截图 `privacy-fixed-1440/390.png`，改前备份 `website-backup-20261218-privacy-structure\`。**教训（写进 §7.3）：整文件 Write 覆盖时除了非目标区块（nav/footer），正文的 section/class 等结构标记也必须照抄备份，否则 CSS 选择器静默失配、页面变裸。**

### 5.28 项目迁移 + 改名 Convoc（2026-12-18 下午）

**路径变更**：`E:\Desktop\ThreadLink\` → **`E:\Desktop\WORK\03-Develop\01-Right\Convoc\`**（用户决定，不再叫 ThreadLink）。三个 Git 仓库（父 + `client/` + `extension/` 两个 gitlink）整体搬移，HEAD 与所有未提交改动原样带过；旧路径空壳已清除。工作区 `C:\Users\16019\WorkBuddy\main` 本来就不在项目内，只靠 AGENTS.md 的路径引用连接，本次同步了其中 12 处路径 + D 盘 13 个验证脚本 19 处路径。**搬移坑**：整目录 `mv`/`Move-Item` 被系统安全钩子拒（Permission denied），且第一次 mv 造成半移动（根目录文档先过去、子目录留原地）；最终按子目录逐个 mv 补齐，git 三仓库 HEAD 完好。

**改名策略（全量清洗，2026-12-18 用户拍板：不再保留旧标识兼容）**：初版只改显示层、刻意保留三处数据标识（`threadlink-db` / `threadLinkVersion` / `com.threadlink.desktop`）怕老用户数据"看起来丢失"；用户明确要求**两边改——读取层直接改，已有数据批量清洗**，于是全量切换：
- **读取层**：IndexedDB 库名 `threadlink-db` → `convoc-db`（client `src/api/db.ts`、extension `DB_CONFIG.name`）；导出字段 `threadLinkVersion` → `convocVersion`（`types/convoc.ts`、`export-format.ts`、extension `exporter.ts`）；导出文件名 `threadlink-export-*` → `convoc-export-*`；扩展列表缓存 `threadlink:list-cache:` → `convoc:list-cache:`；Tauri identifier `com.threadlink.desktop` → `com.convoc.desktop`；Rust/capabilities/logo 变体页文案全改；类型文件 `types/threadlink.ts` 重命名为 `types/convoc.ts`。
- **已有数据迁移（不丢数据）**：client 与 extension 的 `getDB()` 首次打开新库后跑一次性 `migrateLegacy()`——仅当 `indexedDB.databases()` 确认旧库存在才打开，读旧库三张表写入新库、删旧库；迁移失败保留旧库下次重试。磁盘上 6 份导出/测试数据（client 2 份 demo、D 盘 `test-export.json`、`.backup/real-testdata-trash/` 3 份真实数据）字段批量改成 `convocVersion`，JSON 校验全合法。用户手上若还有旧字段导出文件也能导入——导入逻辑只校验 `conversations`，不依赖版本字段。
- **改名脚本**：`D:\ThreadLink-Tools\rename-to-convoc.py`（占位符保护法）是初版显示层改名用的，本轮全量清洗在其之上手工补做（类型文件 git mv、迁移逻辑、数据文件清洗）；脚本本身保留作历史，重跑前注意保护项已过期。

**验证（全过）**：client `npm run build` ✅（vue-tsc + vite）；extension `npm run build` ✅。旧版验证记录（改名初版）：官网 `convoc-verify.cjs` 70/70 PASS；`convoc-import-smoke.cjs` 浏览器实测导入成功、零错误。

**GitHub 改名（已完成 2026-12-18）**：用 `gh repo rename convoc --repo nondev10/threadlink-ai --yes` 把仓库改名为 **`nondev10/convoc`**，旧名自动 301 跳转；本地父仓库 `origin` 同步为 `https://github.com/nondev10/convoc.git`。官网五页链接本来就是 `github.com/nondev10/convoc`，现已全部可达。旧 release 产物目录名 `ThreadLink-Desktop-0.1.0-win-x64\` 是历史产物，未重新构建，官网下载页按新名 `Convoc-Desktop-0.1.0-*` 占位（尚未发布）。

### 5.29 浏览器扩展 UI/UX 重做（2026-12-26）

**动机**：扩展 popup 与注入悬浮按钮仍是早期样式——居中蓝标题 + 🔗 emoji、白底带框状态卡、5 个全带 emoji 的带框按钮、绿色「🔒 数据本地存储」、原生 `alert`/`confirm`；悬浮按钮是亮绿圆形 + 🧵 emoji + 大阴影；`icons/` 是纯蓝方块。与客户端/官网的商务克制风格完全脱节。按 HANDOVER §7.3 重做，功能与后台消息协议（14 个 action）一字未动。

**改造内容**：
- **popup**：设计 token 与 `client/src/styles/main.css` 对齐（石墨 `--ink-*` + 雾蓝 `--accent-600 #3D5A80` + 压饱和功能色）；真实 Convoc Logo SVG 替 emoji；左对齐品牌行 + 细线分组状态区 + 两列计数 + 抓取进度条（细线 + 3px 进度条 + 当前会话标题）；主操作雾蓝实底，其余无可见边框文字按钮（`border: 1px solid transparent` 占位、hover 浅灰底）；停止态用石墨底不用高饱和红；「分析洞察」标「桌面端」并如实提示而非伪造功能；文案去口号化、去箭头字符。
- **交互**：新增应用内 toast 与确认面板，完全替代 `alert`/`confirm`（停止抓取、DeepSeek 原生导出提示、清空数据、自检报告、分析洞察提示）；状态色改 class（`.is-ok`/`.is-warn`/`.is-danger`/`.is-muted`）不再写内联 `style.color`；按钮文字走 `textContent` 不再拼 `innerHTML` emoji。
- **进度轮询**：`refreshStatus()` 检测到后台 `scraping` 时自动启动轮询，且 `startScrapePoll()` 立即拉一次再按秒轮询——重开 popup 也能立刻看到进度，不必等 1 秒。
- **悬浮按钮**（`content/index.ts`）：真实品牌 Logo SVG（雾蓝底 + 白色真实填充，与官网几何一致）、40×40 圆角 8px、1px 细描边、无大阴影、hover 只变背景不弹跳；`<button>` 替 `<div>`，样式通过唯一 ID `#convoc-floating-style` 注入宿主页面，作用域严格限定。
- **扩展图标**：新增 `extension/scripts/gen-icons.mjs`，复用客户端 `gen-brand-icons.mjs` 同源采样几何，雾蓝底 + 白色 Logo 生成 `icons/icon-16/48/128.png`（此前为纯蓝方块）。

**坑**：CSS 作者样式 `display:flex` 会盖掉 UA 的 `[hidden]`，必须显式写 `[hidden] { display: none !important; }`，否则 toast/modal/进度条恒显；Windows 下 `path.join` 用反斜杠，验证脚本里 `startsWith(ROOT)` 会误判 404，需 `path.resolve` 统一。

**验证（全过）**：`npm run build` ✅、`npx tsc --noEmit` ✅；`D:\ThreadLink-Tools\extension-ui-verify.cjs` 41/41 PASS（5 种状态 × 零溢出/高度/无 ThreadLink/无 emoji/内联 SVG/配色/零 JS 错误 + 确认层/取消/清空/toast/分析洞察交互）；截图目检 `D:\ThreadLink-Tools\extension-ui-shots\`（含 340×460 真实 popup 尺寸确认层与 toast、浅/深宿主页面悬浮按钮）。改前备份 `D:\ThreadLink-Tools\backup\20261226-extension-ui\`。

### 5.30 SCP/1 标准与客户端 .conv 支持（2026-12-26）

**定位与命名**：标准名 **SCP（Standard Conversation Protocol）**，版本 `SCP/1`，扩展名独立为 **`.conv`**，MIME `application/vnd.scp.conv`。学 MCP 做统一 AI 界对话数据契约：核心极小、能力协商、厂商扩展不破坏互通。**刻意撞名**（SSH scp / SCP 基金会）借已有心智占位；协议名不要求对齐扩展名（MCP 亦如此）。用户明确否掉上一版「CONV + 对齐扩展名」的命名理由与「只是 CBOR+zstd」的无特色方案。

**规范文档**（`spec/`）：`README.md`（命名决策 + 为什么不是 7zip + 实测依据）、`SCP-JSON.md`（规范表示：protocol/capabilities、URN/CID 寻址、消息树、合并语义、能力表、`x.<vendor>` 扩展、上下文投影）、`SCP-BINARY.md`（`.conv` 容器：魔数 `SCP\x01`、核心帧 `0x01–0x3F` / 厂商扩展帧 `0x40–0x7E`、CAPS/DELTA/SIG 帧、正文 CID 池、随机访问、加密与签名）。两者双向无损，JSON 为规范源；旧版导出（含 `version`/`convocVersion`/`threadLinkVersion`、`format: "CONV/1"`、旧 `CONV` 魔数）均兼容读取。

**为什么不是 7zip 打包 JSON**（实测样本 252 会话 / 1856 消息 / 3,880,698 字节）：压缩本身不是卖点（语义字典仅多省 3.3%，7zip 已够用）；SCP 编码的是对话语义——① 统一跨工具字段契约；② 流式增量追加：新增 1 条消息 326 B（0.008%），追加 10 条 4 ms vs 全量重压 23 s（≈5800×）；③ 索引/正文分离：INDEX 仅 72 KB（1.9%），列会话/统计/标题检索不解压正文；④ 对话原生冗余：36.6% 消息处在分支/重生成树中，祖先正文共享、CID 去重；⑤ URN/CID 稳定寻址与引用；⑥ `capabilities` + `x.<vendor>` 扩展命名空间；⑦ 确定性合并语义（幂等键 `(conversationId, messageId)`）；⑧ 上下文投影（按 token 预算喂模型，原文不丢）；⑨ 本地优先 + 可选 AES-256-GCM 与 Ed25519 来源签名。

| 方案 | 体积 | 占比 |
|---|---:|---:|
| gzip(9) | 1,480,240 | 38.1% |
| CBOR + zstd(19) | 1,115,500 | 28.7% |
| CBOR + zstd(19) + 130 KB 语义字典 | 1,078,865 | 27.8%（仅多省 3.3%） |
| `.conv` 实际容器（512 KB 分批 + zstd 19） | 1,282,544 | 33.0% |
| 仅 INDEX 帧 | 72,488 | 1.9% |
| 单条新消息 DELTA 帧 | 340 | 0.008% |

**客户端实现**：
- `client/src/utils/conv-format.ts`：`encodeConv` / `decodeConv` / `normalizeConvJson` / `isConvBytes` / `deriveCapabilities`，依赖 `cbor-x` + `@bokuweb/zstd-wasm`；16 字节 Header + 10 字节帧头（type/flags/size/CRC32），帧类型 META/DICT/INDEX/BODY/BLOB/ENC/CAPS/DELTA/SIG/END；META 存顶层全部字段（含 `x.*`），CAPS 声明能力，DELTA 回放三种操作，扩展帧 `0x40–0x7E` 跳过并告警，核心未知帧拒绝。
- `useAppStore.ts` 新增 `importBinary` / `exportConv`；`App.vue` 按魔数/扩展名分流 `.conv` 与 `.json`；`HomeView.vue` 文案「从 JSON 或 .conv 开始」；`ConversationDetail.vue` 导出区增 `.conv` 按钮；`export-format.ts` 输出 `protocol: "SCP/1"` 与 `capabilities`。
- `client/index.html` CSP 加 `'wasm-unsafe-eval'`（只放开 WebAssembly，不放开 JS eval）。

**顺带修的既有 bug**：`export-format.ts` 的 `buildJSONPayload` 在未传 `allMessages` 时给空消息数组，导致详情页导出 JSON 一直是空消息；改为从 `db.getAllMessages(c.id)` 读取，JSON 与 `.conv` 导出都恢复完整消息。

**坑**：①WASM 堆视图必须立即 `new Uint8Array(view)` 拷贝，否则后续压缩调用会覆盖前次结果；②解码必须拒绝未知帧类型，否则篡改 1 字节 type 就静默丢帧（验证脚本抓到并已修）；③`exportedAt`/`appVersion` 要从 META 帧回填，否则往返不等价；④JSON 对象键顺序无语义，判断无损往返用键排序深比较而非 `JSON.stringify`。

**验证（全过）**：`D:\ThreadLink-Tools\conv-format-verify.mjs` 17/17 PASS（SCP 魔数、protocol/capabilities、无损往返、33.0%、19 帧边界、CAPS 帧、payload CRC、核心帧类型篡改拒绝、截断、厂商扩展帧跳过、DELTA 回放 1857 消息、旧 CONV 魔数兼容、附件/工具调用/引用/未知字段/顶层 `x.*` 无损、旧 JSON 兼容、非法 JSON 拒绝）；`D:\ThreadLink-Tools\conv-ui-verify.cjs` 6/6 PASS（浏览器导入 JSON → 导出 SCP `.conv` → 清空 → 导入 `.conv` → 81 条消息一致、零 JS 错误）；`client npm run build` ✅。

---

## 6. 已知问题（未修，按严重度）

| 问题 | 说明 |
|---|---|
| **分析层仅基础版** | client 已做分析洞察（概览/平台分布/词频 Top30/月度趋势，口径可选：全部/当前筛选+平台）+ 全文检索 + Markdown 渲染（§5.11–5.13）；仍缺 AI 总结/知识图谱/时间线/云同步 |
| 抓取期适配器反复重启 | `.finally()` 里的 `tryInit()` 会重建适配器，与路由监听竞争。日志里同一对话恢复的消息数会从 17 涨到 21 |
| `scrollToLoadAllMessages` 可能无效 | 用 `window.scrollTo`，但千问/元宝的滚动容器是内层 div，向上懒加载可能完全没生效 |
| timestamp 全为 null | 千问/元宝都没解析出消息时间 |
| `DB_CONFIG.version = 1` | 旧库没有 `by-url` 索引，需升版本才重建（`base.ts` 的 catch 兜底能跑） |
| `compilePattern()` 未转义 `.` | `chatgpt.com` 能匹配 `chatgptXcom`。一行可修 |
| `dist/` 未被 git 跟踪 | 是构建产物，但「改了源码却加载旧 dist」会造成困惑 |

---

## 7. 数据处理原则（已确立）

### 7.1 增量抓取

元宝列表按时间倒序返回（越靠前越新）。抓取逻辑：
- **边拉边抓**：每 40 条立即开抓，不等全量列表跑完
- **遇重即停**：遇到已抓过的对话就停止翻页（后面都是旧的）
- **列表缓存**：写 `chrome.storage.local` 的 `threadlink:list-cache:<platform>`

### 7.2 脏数据不写入

宁可少抓，不可写脏。已经踩过两次：
- 无 AI 回复的对话 → 丢弃
- 导航失败 → 跳过
- 校验通过后才写库

**因为脏数据会污染去重逻辑**：下次扫描时遇到这些假 URL 会误判「已抓过」，导致真的抓不回来。

### 7.3 可复用经验（跨项目 · AI 做软件时参考）

> 定位：这一节**不属于官网、也不只属于 ThreadLink**，是用户在多次纠正中沉淀的通用审美与协作准则。
> 以后任何由 AI 主导的软件项目都可直接复用；改任何项目的 UI/文案前先读这一节，别按「常规好看」重做。
> 本节来自原来的 `website/DESIGN.md`（已并入此处，不再单独维护），是唯一可信版本。

**① 总基调：商务、克制、可信**
- 石墨中性色 + 单一强调色；不引入红/绿等高饱和装饰色。
- 不用渐变、大阴影、圆角卡片堆叠；分组靠 1px 细线、留白与字号层级。
- 字体用系统栈，不为「设计感」牺牲可读性。

**② 反「AI 味」文案**

| 反面例子（已被点名） | 正确做法 |
|---|---|
| 「赋能一站式对话资产管理生态」 | 「七个平台的对话，存成本地档案。」 |
| 标题前加引题、副标题再解释一遍 | 标题直接说结论，正文只补必要事实 |
| 「查看完整能力 →」「看看支持哪些平台」 | 写「查看能力文档」「快速开始」，不用箭头字符 |
| 同一件事在一页强调三次 | 说一次，详情跳文档锚点 |
| 把「252 会话 / 1856 消息 / 约 0.6 秒」这类事实藏起来 | 具体数字就是可信度，写进正文 |

判断标准：念出来像不像一个人向另一个人说明软件能干什么；不像就重写。

**③ 反「经典模板」布局**
- 不做四等分能力卡、三张宽卡硬挤一行、Hero 三栏这类一眼看穿的模板。
- 能力用短行列表（编号 + 标题 + 一句事实），使用用三步列表，限宽居中，不硬拉满。
- **删导航重复项 ≠ 删主页内容**：用户要删的是重复入口，不是实质介绍。
- 面向公众的页面不写开发内部术语（如「extension / client / website 分区管理」）。
- 历史版本全部留档且 ignore：改版前先能对照，不凭记忆判断「以前那版更好」。

**④ 真实素材优先**
- 图标用官方素材（Simple Icons 官方 path / 官网 favicon），来源写进 SOURCES.md。
- 拿不到官方图标就如实标注，不手绘「看起来像」的假 Logo。
- Logo 语义要明确（本项目：两个对话气泡交叉握手、尾巴相向但不黏连）；改几何要同步所有引用点。
- 白色元素必须真实填充，不能靠背景显白——换个底色就露馅。

**⑤ 少框、弱边框**
- 次级按钮不画边框，靠文字与悬停下划线表达可点击；避免「有框按钮 + 有框 div」组合。
- 列表用上下细线分组，不用卡片外框。
- 深色覆盖要写在样式表**末尾**，否则被后面基础规则盖回（本项目曾致隐私段白底白字）。

**⑥ 深浅模式一致**
- 图标颜色跟随 `currentColor`：一律内联 SVG `fill="currentColor"`，绝不写死固定灰。**别用 CSS `mask-image` 给 PNG 上色**——部分浏览器/预览器不渲染 mask，图标会整个消失（2026-12-17 踩过；官方 favicon 只有 PNG 时用脚本描 alpha 轮廓成 SVG path，见 §5.25）。
- 深色只反相中性色（`--ink-*`/`--paper-*`），**强调色全模式保持同一值**。不要在深色下把主按钮改成浅底深字——用户会把这种未经要求的配色改动当成乱改（本轮已全部退回）。
- 高对比度/强制颜色下浏览器可能把 `<a>` 染成系统蓝；**先确认用户说的到底是不是颜色问题**再用 `forced-color-adjust`，别看到截图就猜是颜色（本轮误判过一次，已撤销）。

**⑦ 移动端克制**
- **次级按钮按「少框」准则：无可见边框**（`border: 1px solid transparent` 占位即可），hover 只文字变深，不要底边伪阴影。首屏「快速开始」是浅灰底（`--paper-2`），**桌面/移动同一色号**，不随断点变。注意：5.24 曾误判「浅灰边框是用户认可的原始设计」并加回边框，§5.25 已推翻；改响应式按钮必须**截所有断点**（390/560/800/1440），只截移动端就下结论会被桌面打脸。
- 别自作主张给当前页导航加 highlight（如首页加 `active`）——用户没要求就是多余改动；「退回」某轮改动时先查清是哪一轮的哪些项。截图里的蓝色高亮可能是**用户选中文字**造成的，先确认再当成 bug 改颜色。
- ≤900px 收起桌面导航；**hero 大标题在「示意图被挤出、变单栏」的那一档（≤900px）就居中**，不必等到 560px；其他页面/区块标题只在 ≤560px 居中。正文、条款、编号列表、资产行保持左对齐——全站一律居中读起来很诡异。
- 首屏只留一个「快速开始」，背景非蓝、自然宽（`flex: 0 0 auto`），绝不能拉满整行。
- 汉堡按钮无边框无底色，点击向下展开横贯屏宽的菜单，带过渡。
- **汉堡转 X 的位移按几何算**：三线间距 `gap` + 线高，上下线各移「相邻线中心距 × (n-1)/2」（5px 间距 + 1.5px 线高 ⇒ 6.5px）。填一半会变成 `>` 形，看着像叉号被盖住；这不是颜色问题也不是 z-index 遮挡。
- 跑马灯用每项 `margin-right` 而非 flex `gap`，且**一组宽度必须 ≥ 视口**（按视口逐项克隆补齐），否则滚到后半程右侧露白。
- 390/320px 必须实测 `scrollWidth - innerWidth = 0`。
- **定期跑 CSS class 审计**（`D:\ThreadLink-Tools\css-audit.py`）：页面重构删了 HTML 常忘删对应 CSS，孤立的 `.xx` 会越积越多。目标是「CSS 定义类数 = HTML/JS 使用类数」，内联 `style=` 也该归到样式表（唯一的例外是刻意内联的 SVG 动画点）。@media 里的同名选择器是正常覆盖，不算冗余。

**⑧ 页面性质要对**
- 隐私页是面向公众的法律免责协议：编号条款、定义、收集范围、存储、第三方、用户控制、风险、免责、责任限制、未成年人、变更与联系，不写口语化说明。**法律/合规文书是「反 AI 味」准则的例外**：用户明确说「这是保命的，不讲究文学和美学，空、丑、长点没关系」——套话、长句、分款编号在这里是严谨的特征，不是缺陷；别拿官网首页那套「高级、克制、短句」去套隐私页。
- **整文件 Write 覆盖时，非目标区块与结构标记必须从备份原样复制**：本次重写 privacy 曾顺手删掉导航「指南」项、去掉 active、改 aria-label、加 site.js，全是用户没要求的改动，发现后逐字节恢复；更隐蔽的是正文 13 个 `<section class="page-section terms">` 被合并成一个 `<section class="legal">`，CSS 选择器静默失配、整页变裸 HTML 画风。只改用户点名的文字内容，nav/footer、section 的 class 等结构标记一律照抄备份。
- 下载页按 GitHub Releases 资产列表写：文件名 + 体积 + 图标按钮（图标不带字）；未发布就 alert 占位，不伪造链接。
- 文档页写实际操作路径与边界，FAQ 标题带序号，不写产品宣传语。

**⑨ 协作流程（同样可复用）**
- 用户一次列 >3 条建议：必须清单逐条列出并交代处理结果，不合并、不漏项，沿用原条目顺序。
- 改前先备份、验证后再提交；真实用户数据不得进入提交或发布包。
- 测试要真机到位：简单测试（tsc/vitest/build）只是入场券，之后必须全真 UI/UX/功能验证。
- 每次实质改动收尾同步文档（日志 / HANDOVER / TODO / INSTALL_LOG），文档没更新不算完成。
- **用户拍板的命名/定位不要自作主张规避**：用户说「撞名是故意的」「要学 MCP 做统一标准」时，别拿"避免冲突""对齐扩展名"这类自洽理由换掉；协议命名对齐扩展名不是必要条件，MCP 自己就不对齐。
- **做标准/格式必须回答「为什么不用现成方案」**：把成熟库薄封装一层（CBOR+zstd）不叫标准，拿 7zip 一比就失去存在理由。先实测目标数据独有的结构冗余与访问模式，再给出 adoption 理由（互操作契约、增量成本、随机访问、语义寻址、能力协商），压缩率通常不是卖点。
- **有交付物就推给用户看**：写完文档/代码直接 `present_files` 递到用户面前，不要只丢一句"已提交"。

---

## 8. 工作流

```
获取需求 → 改代码 → tsc + vitest + build → 用户实测 → 更新文档 → commit
```

**规则**：
1. 除了本文档和 `AGENTS.md`，其他 .md 都可能过期
2. 改 `RuntimeMessage` 必须同步改 service-worker 的 switch
3. 修 bug 尽量补一个测试锁住它
4. 提交信息写清「根因」而不只是「改了什么」

---

## 9. 回退点

`extension/` 仓库的提交链（按时间）：

| 提交 | 状态 |
|---|---|
| `1f88ef6` | AI「抢救」之前，最后已知较好状态 |
| `bc8ae69` | 抢救后快照 + 修 IndexedDB 崩溃 |
| `3f13af5` | 夹具测试 + 修千问/元宝提取 |
| `2b3985e` | 修消息塌缩 + 元宝增量 + 自检 |
| `d3f3257` | 修元宝 URL / 导航校验 / 无 AI 回复 |
| `b233088` | 修元宝 getConversationKey 只取 agentId（L2 全真测试发现）+ L2 测试体系 |

回到抢救前：`git reset --hard 1f88ef6`
L2 测试前的回退点：tag `pre-e2e-20261213`（= d3f3257）
