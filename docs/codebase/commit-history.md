# ThreadLink 扩展 — 提交历史详解

> 时间范围: 2026-07-09 ~ 2026-07-13
> 作者: nondev10 (@131510050+nondev10@users.noreply.github.com) / autopilot
> 总计: 15 次提交, 约 4,600 → ~10,000 行代码增长

---

## Commit 1 — `208a638` (Thu Jul 9, 18:34) feat: ThreadLink 项目初始化

**内容**: 从零开始搭建整个 Chrome MV3 扩展项目骨架。

**新增文件 (22 个):**
- `.gitignore`, `README.md`, `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`
- `manifest.json` — MV3 清单, 配置了 background SW、content_scripts、popup action、权限列表
- `icons/` — 三个尺寸的应用图标
- `src/background/service-worker.ts` — 初始仅实现了 badge_update 和 open_popup 两个消息处理
- `src/content/index.ts` — Content Script 入口: detectPlatform() + adapterRegistry + startCapture() + floatingButton + routeWatcher
- `src/content/adapters/base.ts` — 抽象基类, 包含选择器健康监控、版本追踪、diff snapshot 等核心逻辑
- `src/content/adapters/chatgpt.ts` — 第一个平台适配器的具体实现
- `src/content/capture/selector-chain.ts` — 选择器回退链 + SelectorHealthMonitor
- `src/content/capture/stream-capture.ts` — MutationObserver + 防抖 + 差分快照的流式捕获引擎
- `src/content/capture/version-tracker.ts` — SHA-256 内容哈希 + 版本追踪
- `src/content/storage/db.ts` — IndexedDB 封装, conversations/messages/operations 三个 store
- `src/popup/` — popup HTML/CSS/TS, 含平台状态显示、抓取/导出按钮

**说明**: 这是项目的起点，只包含了 ChatGPT 一个平台适配器和基础架构。其他平台和功能都是后续迭代添加的。

**影响行数**: ~1350 行代码

---

## Commit 2 — `847ad9f` (Thu Jul 9, 18:38) feat: Phase 1 多平台适配 + 历史抓取 + 导出

**内容**: 距离初始化仅过了 4 分钟——紧急扩展了 4 个新模块。

**新增文件:**
- `src/content/adapters/claude.ts` — Claude 适配器, 使用 data-testid 属性 + prose 内容提取
- `src/content/adapters/deepseek.ts` — DeepSeek 适配器, CSS Modules hash class 匹配
- `src/migration/exporter.ts` — JSON/Markdown/CSV 三种格式的数据导出
- `src/migration/history-scraper.ts` — 历史抓取器骨架 (469 行): scan sidebar list → navigate to conversation → extract messages

**修改文件:**
- `src/content/index.ts` — 注册 ClaudeAdapter 和 DeepSeekAdapter 到 adapterRegistry; 添加 history_scraper/import_data/export_data/clear_data 消息处理

**说明**: 这是最大的增量提交。一次性添加了 7 个关键能力：Claude 采集、DeepSeek 采集、历史抓取、数据导出（3 种格式）、以及 index.ts 中对应的消息路由。

**影响行数**: +1067 -16

---

## Commit 3 — `6b5083e` (Thu Jul 9, 19:10) fix: DeepSeek 平台适配器测试修复 (4 bugs)

**内容**: 第一次修复 DeepSeek 的真实 DOM 分析结果。

**修改的文件及变更:**

1. **`base.ts` (+55)**: 
   - 增加了 getConversationContainer() 方法
   - 增强了 handleDiff() 中 parentMessageId 的计算逻辑
   - 改进了 extractAllMessages() 中消息排序和去重
   - 在构造函数后增加了 isDegraded getter

2. **`deepseek.ts` (+/-)**:
   - 覆盖了 `extractAllMessages()` 实现性能优化 (增量缓存机制)
   - 增加了 extractFromDsMessages() (精确提取 .ds-message)
   - 增加了 extractFromContainer() (heuristic 兜底)
   - 增加了 classifyByContent() (通过文本特征判断角色)
   - 修复了 extractAssistantContent() 中的思考块提取逻辑

3. **`selector-chain.ts` (+/-)**: fallback matcher 中增加了对深度子元素遍历支持

4. **`service-worker.ts` (+9)**: 新增了 `get_conversation_count` 消息转发

5. **`constants.ts` (+/-)**: 
   - 新增了 DeepSeek 选择器配置 (userMessage, assistantMessage, conversationContainer, conversationTitle)
   - 修复了 DeepSeek URL pattern 的正则匹配

6. **`index.ts` (+/-)**: 
   - 调整了 detectPlatform() 中对 deepseek 的处理

**4 个 bug:** (基于对实际 DOM 的观察)
- Bug 1: 用户消息选择器只匹配了单个 class 名, 没覆盖 CSS Modules hash class 变化
- Bug 2: AI 回复提取逻辑没有区分思考块和正文内容
- Bug 3: 容器检测逻辑过于简单, 没有回退策略
- Bug 4: extractAllMessages 中消息提取的 DOM 顺序不正确

**影响行数**: +194 -44

---

## Commit 4 — `cb4f32a` (Thu Jul 9, 19:32) fix: 第二轮 DeepSeek 测试修复 — 架构重构 (6 项修复)

**内容**: 第一轮修复后发现更多问题，进行了架构级的重构。

**修改的文件:**

1. **`deepseek.ts`**: 大幅重构了 `extractAllMessages()` —— 从简单的线性遍历改为三层策略：
   - 策略 1: `.ds-message` 精确提取 (快速, 带增量缓存)
   - 策略 2: heuristic 容器内遍历 (当 `.ds-message` 数量未变时跳过)
   - 策略 3: 失败 → [] 

2. **`base.ts`**: 增强了 `handleSelectorDegradation()` 中对容器的独立检查逻辑，避免误报降级。

3. **`constants.ts`**: 大幅更新了 DeepSeek 选择器配置, 增加了多个 fallback matcher 和更细致的 class 匹配。

4. **`index.ts`**: 重构了消息监听器 (从简单的开关改为始终在线), 增加了历史抓取相关消息处理。

5. **`service-worker.ts`**: 增加了更多消息转发和 popup 打开逻辑。

6. **`history-scraper.ts`**: 初步扩展了历史抓取支持的平台。

7. **`popup.ts`**: 增加了历史抓取进度轮询和状态显示。

8. **`types.ts`**: 增加了 `import_data` action 的定义。

**6 项修复:**
- Fix 1: DeepSeek CSS hash class 不稳定的根本解决 (多层 fallback + class prefix matching)
- Fix 2: Adapter 初始化流程中的竞态条件修复
- Fix 3: History Scraper 对 DeepSeek 侧边栏的支持
- Fix 4: 消息去重逻辑的完善
- Fix 5: 健康检查触发时的竞态防护
- Fix 6: 浮动按钮生命周期管理

**影响行数**: +566 -188

---

## Commit 5 — `d85f1af` (Thu Jul 9, 21:11) fix(deepseek): 5 critical bugs from real DOM analysis

**内容**: 基于更深入的实际 DOM 分析修正 DeepSeek 的关键 bug。

**修改的文件:**

1. **`deepseek.ts`**: 
   - 修正了 `extractFromDsMessages` 中的嵌套元素过滤逻辑
   - 修正了 `classifyByContent` 中的启发式规则
   - 改进了 `extractAssistantContent` 中思考块的定位选择器

2. **`base.ts`**:
   - 修正了 `ensureConversation` 中对重复对话的去重逻辑 (现在用 URL 做 O(n) 查找而非直接创建新对话)
   - 增强了对错误情况的容错处理

3. **`service-worker.ts`**:
   - 增加了 `export_data` 的消息转发支持

4. **`index.ts`**: 
   - 增加了历史抓取的完整消息路由支持

5. **`db.ts`**:
   - 修正了 IndexedDB 查询中的类型安全问题 (boolean 索引 → JS 过滤)

6. **`history-scraper.ts`**:
   - 大规模重构消息提取逻辑
   - 增加了适配器优先路径和内置 fallback 双路径

7. **`popup.ts`**:
   - 增加了导出和清空的 UI

8. **`types.ts`**:
   - 新增了 `import_data` action 定义

**5 个 critical bug:**
- Bug 1: DeepSeek 消息提取在虚拟列表中位置计算错误
- Bug 2: ensureConversation 创建了大量重复对话 (URL 不完全相同时)
- Background SW 缺少 export_data 转发
- 5. IndexedDB 中 boolean 值不能作为索引键值

**影响行数**: +245 -66

---

## Commit 6 — `844e0af` (Thu Jul 9, 22:37) fix: 浮动按钮打开 popup + P1平台适配器(Gemini/Kimi/Qwen)

**内容**: 一口气添加了 3 个新平台 (Gemini, Kimi, Qwen), 并修复了浮动按钮与 popup 的通信链路。

**新增适配器:**

1. **`gemini.ts`** (271 行):
   - 使用 Web Components (`<user-query>`, `<model-response>`) 作为消息锚点
   - `isInsideNested(el)` 防止嵌套 Web Component 被重复提取
   - 选择器链: user → query-text / assistant → markdown-main-panel
   - `getConversationKey()` 匹配 `/app/{id}` 路径

2. **`kimi.ts`** (325 行):
   - Vue.js 框架, 大量 `data-v-*` 属性
   - DOM 结构: `.chat-page.chat → .chat-content-container → .chat-content-list`
   - 用户: `.segment-user > .user-content`; AI: `.segment-assistant > .markdown`
   - `extractKimiText()` 支持 blockquote, ordered list, table, strong/em, hr
   - `getConversationKey()`: pathname `/chat/{id}`, params `chat|id`, hash routing

3. **`qwen.ts`** (257 行):
   - DOM: `.qwen-root → .chat-container-wrapper → .chat-room-outer-wrap → .message-list-content-container`
   - 用户: `.chat-question-wrap → .question-text-card`; AI: `.chat-answers-card-wrap → .qk-markdown`
   - 策略 2 fallback: `.chat-round` 轮次提取
   - `extractQwenText()` 支持 pre/code/a/li/table/tr/td/th/bold/italic/hr/table
   - `getConversationKey()` 多路尝试 (pathname, sessionId, chatId, hash)

**修改:**

- **`service-worker.ts`**: 新增了 `export_data` 和 `clear_data` 的 forwardToActiveTab 转发
- **`constants.ts`**: 添加了 Gemini/Kimi/Qwen 的选择器配置和用户消息/AI 回复/DOM 容器选择器
- **`index.ts`**: 注册了 3 个新适配器, 增加了 export/import/clear 消息路由

**说明**: 这次提交让 ThreadLink 支持的平台从 3 个扩展到 6 个 (ChatGPT/Claude/DeepSeek + Gemini/Kimi/Qwen)。

**影响行数**: +967 -10

---

## Commit 7 — `edbecbb` (Thu Jul 9, 23:30) feat: P1平台修复(Kimi/Qwen/元宝) + StreamCapture性能优化 + DeepSeek原生导入

**内容**: 这是第一次引入腾讯元宝适配器, 对已有的 P1 平台 (Kimi/Qwen) 进行了重大重构, 优化了 StreamCapture 的性能, 并首次实现了 DeepSeek 原生导出 JSON 导入。

**关键改动:**

1. **新增 `src/migration/deepseek-import.ts`** (281 行):
   - 解析 DeepSeek 官方"一键导出"的 `conversations.json`
   - 遍历 mapping 树: root → children 递归
   - fragment 类型化: REQUEST=user, RESPONSE/THINK=assistant
   - 分支支持: captureBranches=true 时导入所有分支, false 只走主路径
   - THINK 内容合并为 `[Thinking]\n...\n\n---\n正文`

2. **StreamCapture 性能优化** (`stream-capture.ts` +57):
   - `characterData: true` 已移除 (每次字符变更都触发 MutationRecord → 性能灾难)
   - 改为独立的 `startContentPolling()` — 每 500ms 单独轮询最后一个子元素的 textContent
   - `DEBOUNCE_DELAY` 从 300ms 提升到 500ms

3. **Yuanbao 适配器** (yuanbao.ts, 233 行):
   - 使用 `data-conv-speaker="human"` 区分角色
   - bubble class: `.agent-chat__bubble--human` / `.agent-chat__bubble--ai`
   - `extractFromSpeakerAttr()`: 按 `data-conv-idx` 数值排序
   - `extractContent()`: AI 按优先级查 `.hyc-common-markdown` / `.hyc-content-md` / `.agent-chat__speech-card__text`; 用户查 `.hyc-content-text`
   - `extractYuanbaoText()`: 处理 pre/code/blockquote/a/li/ul/ol/p/br/hN/hr/strong/em

4. **Kimi 适配器重构** (-231/+237): 简化了选择器逻辑, 将策略1/策略2提取合并
5. **Qwen 适配器重构** (+/- 200+): 增强了 chat-round fallback 路径

6. **Index.ts 增强**:
   - 新增了 `start_history_scrape` 的完整处理 (stop adapter → scrape → restart adapter)
   - 新增了 `export_data` 消息处理

7. **Popup 增强**:
   - 增加了 `btnExport` 和 `btnClear` 按钮的事件绑定
   - 增加了抓取进度轮询 `startScrapePoll()`

**影响行数**: +1037 -305

---

## Commit 8 — `74351b5` (Fri Jul 10, 01:19) fix: 修复全平台选择器+容器重试+Qwen URL+导入按钮

**内容**: 第一轮 P1 平台上线后发现的选择器问题全面修正, 以及增加了 Qwen URL key 规范化。

**修改:**

1. **`constants.ts`**: 修正了 Gemini/Kimi/Qwen/Yuanbao 的选择器配置, 根据实际 DOM 验证结果调整
2. **`base.ts`** (+66): 大幅增加选择器健康检查和降级恢复逻辑
   - 每个选择器组注册了 onDegraded/onRecovery 回调
   - 容器不存在时增加延迟重试 (scheduleContainerRetry)
   - isDegraded getter 公开给外部
3. **`yuanbao.ts`** (+24): 改进了消息提取的 fallback 路径和角色判断
4. **`claude.ts`** (+10): 增强了 AI 消息的内容提取逻辑
5. **`popup.ts`** (+9): 增加了 import_data 按钮
6. **`manifest.json`** (+4): 补充了 Qwen 和 Yuanbao 的 URL matches

**说明**: 这个 commit 是对上一个 commit 中快速添加的 P1 平台的快速修正。

**影响行数**: +116 -23

---

## Commit 9 — `f33d934` (Fri Jul 10, 02:11) fix: 全平台历史抓取修复+Claude内容提取+标题去重+Qwen检测+URL规范化

**内容**: 对历史抓取器进行了大规模的修复 (424 行变更), 以及各平台适配器的内容提取优化。

**核心改动:**

1. **`history-scraper.ts` (+424/-146)**: 大规模重构
   - `navigateToListPage(platform)` 增加了 Gemini 搜索页面等待逻辑
   - `scanConversationList()` 大幅改进: 支持非 `<a>` 元素的对话条目、多轮滚动加载、虚拟列表 lazy loading
   - `navigateToConversation()` 增加 5 层策略链: `<a>` 点击 → click:协议 → 非A元素匹配 → pushState → location.href
   - `findAndClickByTitle()` 支持多个平台: Gemini `.conversation-container .gds-body-l`, Kimi `.next-sidebar-history-item__title`, 通用回退
   - `extractItemTitle()` 增加了 Gemini/title/name/aria-label/textContent fallback 的完整提取
   - `scrapeOneConversation()` 增加了 `extractMessagesFromDOM()` (适配器优先路径) 和 `extractMessagesFallback()` (内置回退)
   - `scrollToLoadAllMessages()` 新增: 向上滚动加载历史消息 (元宝/千问)
   - `waitForSearchPage()` 新增: 等待 Gemini 搜索页面渲染完成

2. **`claude.ts`**: 
   - `extractContent()` 改进: 增加 `.prose, [class*="prose"], .whitespace-pre-wrap, [class*="font-claude-message"], [class*="font-claude-response"]` 等多重选择器
   - 增加了 sr-only 标签清理逻辑

3. **`base.ts`** (+56): 
   - `deduplicateTitle()`: 处理重复标题 (如 "Your first chat with ClaudeYour first chat with Claude")
   - `normalizeUrl()`: 去除 utm_* 跟踪参数避免同 URL 被识别为不同对话
   - `handleSelectorDegradation()`: 只有容器也降级才算真降级

4. **`qwen.ts`**: 
   - `getConversationKey()`: 增加了 `.chat-round` 回退检测和 URL 规范化

5. **`gemini.ts`** (+2): 增加了一个额外的 fallback 选择器

6. **`index.ts`** (+3): 增加了 `badge_update` 的透传处理

**说明**: 这是历史上最重的单次修复提交, 涉及 6 个文件。主要解决了历史抓取在多个平台上无法正确扫描、导航和提取的问题。

**影响行数**: +366 -146

---

## Commit 10 — `4ee625f` (Fri Jul 10, 12:18) chore: add migration README and helper scripts

**内容**: 纯粹的文档和工具脚本添加, 不影响任何功能逻辑。

**新增:**
- `README_SPLIT.md` — 项目拆分说明文档 (19 行)
- `scripts/move_to_extension.ps1` — PowerShell 辅助脚本 (24 行)

**说明**: 这是一个轻量级的维护性提交, 用于改善开发体验。

---

## Commit 11 — `9c6b6a0` (Sat Jul 11, 18:03) fix: 5平台历史抓取修复 + Kimi/Gemini选择器 + Popup停止/清空按钮

**内容**: 继续打磨历史抓取, 并增强了 Kimi 和 Gemini 适配器的选择器精度。

**修改:**

1. **`history-scraper.ts`** (+525/-92): 最大改动
   - `extractLinkFromElement()`: 增加了 `extractLinkFromElement` 方法支持 `<a>` href, `data-item-id`(元宝), `dt-cid` (元宝), `data-session-id` (千问), `data-id`, `jslog` (Gemini)
   - `resolveUrlForPlatform()`: 增加了 Gemini jslog URL 提取和 Qwen session ID URL 拼接
   - `navigateToConversation()`: 完整的 5 层策略链
   - `findAndClickByTitle()`: 支持 Gemini/Kimi/Qwen/Yuanbao 多平台标题匹配
   - `scanConversationList()`: 新增 link 选择器和 item 选择器的分离处理
   - `fetchYuanbaoConversations()`: 新增通过 API 获取元宝对话列表

2. **`kimi.ts`** (+80/-): 增强了对话切换检测和标题提取逻辑

3. **`base.ts`** (+31/-): 改进了 `onConversationChanged()` 和容器重试逻辑

4. **`popup/index.html`** (+6): 增加了停止/清空按钮的 HTML
5. **`popup/popup.css`** (+22): 新增按钮样式 (primary, danger-outline)
6. **`popup/popup.ts`** (+38): 增加了停止抓取和清空数据按钮的事件处理

7. **`db.ts`** (+18): 改进了 IndexedDB 操作的安全性
8. **`manifest.json`** (+/-2): 更新内容脚本匹配规则
9. **`constants.ts`** (+/-13): 更新选择器配置
10. **`types.ts`** (+1): 新增 runtime action 类型定义
11. **`service-worker.ts`** (+4): 新增消息转发

**说明**: 这个 commit 是历史抓取器的重大功能迭代。特别是增加了元宝 API 路径和完整的导航策略链。

**影响行数**: +658 -92

---

## Commit 12 — `93606e3` (Sat Jul 11, 18:12) fix: UI重构 + 元宝/千问修复 + 长对话滚动加载

**内容**: UI 重构 + 两个 P1 平台的选择器修正 + 长对话滚动加载改进。

**修改:**

1. **`popup/index.html`** (+/-13): 重构了 popup 布局 — 增加了 status-section (平台/状态/对话/消息计数) + actions-section (历史/导出/分析/清空) + footer
2. **`popup/popup.css`** (+29): 新增完整的 popup 样式 (container, status-row, btn variants)
3. **`popup/popup.ts`** (+/-209): 与 HTML 重构同步, 增加了 `refreshStatus()`, `setupActions()`, `startScrapePoll()` 等功能
4. **`yuanbao.ts`** (+53/-): 修正了消息提取的选择器和内容清理逻辑
5. **`history-scraper.ts`** (+327/-): 增加长对话向上滚动加载历史消息的能力 (用于处理分页/懒加载的对话)
6. **`index.ts`** (+1): 一个小修复

**说明**: 这是 UI 的一次较大改动, 将 popup 从一个简单的状态指示器变成一个真正的功能面板。

**影响行数**: +421 -211

---

## Commit 13 — `ff94ad4` (Sat Jul 11, 18:53) fix: Gemini/千问/元宝 选择器修正

**内容**: 第三次针对 Gemini/千问/元宝 的选择器修正, 进一步对齐实际 DOM 结构。

**修改:**

1. **`yuanbao.ts`** (+80/-): 进一步改善了 `extractAllMessages` 和 `extractContent` 的 DOM 匹配逻辑
2. **`constants.ts`** (+/-9): 更新选择器配置
3. **`history-scraper.ts`** (+/-): 修正了平台特定的选择器和 URL 解析逻辑

**说明**: 这三个平台的 DOM 结构变动频繁, 需要持续调整选择器以匹配实际的 DOM 变化。

**影响行数**: +113 -92

---

## Commit 14 — `1dae9b4` (Sun Jul 12, 20:55) fix: 元宝API对话列表 + 千问超时延长 + DeepSeek确认框

**内容**: 三个功能性改进: 元宝 API 对话列表、千问历史抓取超时延长、DeepSeek 抓取前确认框。

**修改:**

1. **`history-scraper.ts`** (+85):
   - 元宝 API 对话列表获取逻辑增强: POST `/api/user/agent/conversation/list`
   - 千问导航等待超时从 8s 延长到 15s (千问消息懒加载较慢)
   - `fetchYuanbaoConversations()`: 支持 pagination (offset + limit) 批量获取

2. **`popup/popup.ts`** (+10):
   - DeepSeek 平台点击抓取历史时弹出确认框: "是否仍要使用抓取方式?"

**说明**: 这些改进显著提升了元宝和千问的历史抓取成功率和用户体验。

**影响行数**: +93 -2

---

## Commit 15 — `1f88ef6` (Mon Jul 13, 00:50) feat: Qwen模拟点击 + 元宝API列表 + ChatGPT/Claude导入

**内容**: 最后一次功能提交: 千问改为纯模拟点击导航模式 + 元宝 API 增强 + 首次实现 ChatGPT/Claude 原生导出导入。

**新增:**

1. **`platform-import.ts`** (248 行, 全新文件):
   - 支持 ChatGPT 导出导入: 解析 `mapping` 树, 递归 walkNode
   - 支持 Claude 导出导入: 解析 `chat_messages` 线性数组
   - 角色判定: ChatGPT `author.role` → user/assistant; Claude `role` → user/assistant

**修改:**

2. **`index.ts`** (+/-50):
   - 增强了 `import_data` 消息处理, 支持 `deepseek-json`, `chatgpt-json`, `claude-json` 三种导入格式
   - 增加了导入进度反馈和错误处理

3. **`history-scraper.ts`** (+49/-):
   - 千问全部改为 `click:title` 协议 (因为千问侧边栏条目没有稳定的 href)
   - 增强了 `getScrollSelectors` 对千问的支持

4. **`popup/index.html`** (+19), **`popup.css`** (+40), **`popup/popup.ts`** (+55):
   - 增加了导入功能 UI: 导入按钮、文件选择、进度提示
5. **`types.ts`** (+/-2):
   - 调整 `RuntimeMessage` 中 `import_data` 的类型定义

**说明**: 这是项目的最后一个功能提交。之后又有一系列修复（我们在当前工作区的改动）。

**影响行数**: +429 -34

---

## 总结

### 开发节奏

```
Thu Jul 9:  Day 0 — 初始化 (18:34) → Phase 1 多平台 (18:38) → DeepSeek v1 (19:10) → DeepSeek v2 (19:32) → DeepSeek v3 (21:11) → P1 平台 (22:37) → P1 修复/StreamCap优/DsImport (23:30)     ≈ 5 小时, 7 commits
Fri Jul 10: QwenURL 修复 (01:19) → 全平台修复 (02:11) → chore (12:18)                      ≈ 2 小时, 3 commits
Sat Jul 11: 5平台抓取修复 (18:03) → UI重构+滚动加载 (18:12) → 选择器修正 (18:53)            ≈ 1 小时, 3 commits
Sun Jul 12:  元宝API+千问超时 (20:55)                                                        ≈ 1 commit
Mon Jul 13:  Qwen点击+导入功能 (00:50)                                                      ≈ 1 commit

总时长: 4 天, 15 commits
```

### 核心演进路线

1. **Day 0 (Jul 9)**: 单平台 (ChatGPT) → 3平台 + 基础架构 → DeepSeek 适配 → Gemini/Kimi/Qwen → 元宝
2. **Day 1 (Jul 10)**: DeepSeek 原生导入 → 全平台历史抓取框架 → 容器重试机制
3. **Day 2 (Jul 11)**: 弹窗 UI 重构 → 5 层导航策略链 → 长对话滚动加载 → 选择器持续修正
4. **Day 3-4 (Jul 12-13)**: 元宝 API 路径 → DeepSeek 确认框 → ChatGPT/Claude 导入

### 关键转折点

- **Commit 4 (`cb4f32a`)**: DeepSeek 适配器的架构从"简单选择器"演变为"三层策略 (精确→heuristic→fallback)"
- **Commit 7 (`edbecbb`)**: StreamCapture 从 characterData MutationObserver 改为独立轮询——彻底解决流式性能风暴
- **Commit 9 (`f33d934`)**: 历史抓取器 424 行大规模重构——确立了 scanner→nav→extract 三段式架构
- **Commit 15 (`1f88ef6`)**: 首次实现原生导出 JSON 导入 (DeepSeek/ChatGPT/Claude)
