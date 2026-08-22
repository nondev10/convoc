# ThreadLink 扩展 — 代码运行原理全解

> 版本: v0.1.0 | 最后校验: 2026-07-24
> 
> 本文逐模块、逐函数级地解释代码**如何工作**。

---

## 目录

1. [整体架构与数据流](#1-整体架构与数据流)
2. [Content Script 入口 (`index.ts`)](#2-content-script-入口)
3. [平台检测](#3-平台检测)
4. [适配器体系 (`adapters/`)](#4-适配器体系)
   - 4.1 基类 `base.ts`
   - 4.2 ChatGPT / Claude / DeepSeek
   - 4.3 Gemini / Kimi / Qwen / Yuanbao
5. [选择器回退链 (`selector-chain.ts`)](#5-选择器回退链)
6. [流式捕获引擎 (`stream-capture.ts`)](#6-流式捕获引擎)
7. [版本追踪器 (`version-tracker.ts`)](#7-版本追踪器)
8. [IndexedDB 存储层 (`db.ts`)](#8-indexeddb-存储层)
9. [历史抓取器 (`history-scraper.ts`)](#9-历史抓取器)
10. [数据导出 (`exporter.ts`)](#10-数据导出)
11. [导入系统 (`deepseek-import.ts`, `platform-import.ts`)](#11-导入系统)
12. [Background Service Worker](#12-background-service-worker)
13. [Popup UI](#13-popup-ui)
14. [平台配置 (`constants.ts`)](#14-平台配置)

---

## 1. 整体架构与数据流

```
用户打开 AI 平台页面 (Chrome)
    │
    ├─ Chrome Manifest MV3 自动注入 Content Script → src/content/index.ts
    │
    │  ┌─ 1. detectPlatform() 根据 URL 匹配平台 ID
    │  │   (chatgpt | claude | deepseek | gemini | kimi | qwen | yuanbao)
    │  │
    │  ├─ 2. new <PlatformAdapter>() 创建对应适配器实例
    │  │   adapter.startCapture() → 注册健康检查 + 创建对话记录 + 启动流式捕获
    │  │
    │  ├─ 3. MutationObserver(childList only) 监听 DOM 新增元素
    │  │
    │  ├─ 4. 内容轮询 (每500ms) → hash(target.children[last]) → 变化则调度
    │  │
    │  ├─ 5. scheduleExtraction() → debounce(500ms) → requestIdleCallback → performDiffSnapshot()
    │  │   extractAllMessages() → 通过 DOM 选择器提取所有 user/assistant 消息
    │  │   diff against lastSnapshot → added/updated
    │  │   handleDiff(diff) → VersionTracker.track() → upsertMessage() → IndexedDB
    │  │
    │  ├─ 6. 浮动按钮 (可选) → chrome.runtime.sendMessage({action: 'open_popup'})
    │  │   Background SW → chrome.action.openPopup()
    │  │
    │  └─ 7. 历史抓取 → start_history_scrape → scan sidebar → nav to conv → extract msgs
    │
    └─ Popup → sendMessage → Background → forwardToActiveTab(tab.id, msg)
        → Content Script onMessage listener → handleMessage(msg) → sendResponse()
```

**关键设计原则：**
- **Service Worker 不碰数据** — BW SW 只做转发和 badge 更新。SW 会被 Chrome 休眠，Content Script 依附标签页不会。
- **DOM 变更驱动** — 所有采集基于 MutationObserver 观察 `childList`，而非定时全量扫描（性能考虑）。
- **差分快照** — 每次提取后与上次快照 diff，只写有变化的条目（幂等性）。
- **SHA-256 内容哈希** — 同一条消息即使被重复提取，hash 相同则跳过写入。

---

## 2. Content Script 入口 (`src/content/index.ts`)

### 全局状态

```typescript
let currentAdapter: BasePlatformAdapter | null = null;  // 当前活跃的适配器
let historyScraper: HistoryScraper | null = null;        // 正在进行的抓取器
let detectedPlatform: PlatformId | null = null;          // 检测到的平台
let initAttempted = false;                                // 是否已经尝试过初始化
let initError: string | null = null;                     // 初始化失败原因
let isScraping = false;                                   // 防止适配器与抓取器冲突
```

### ★ 始终在线的消息监听器

```typescript
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleMessage(message).then(sendResponse).catch(err => sendResponse({ success: false, error: err.message }));
  return true; // 异步响应
});
```

**这个监听器从加载到卸载始终存在**，不受平台检测是否成功影响。因此 Popup 随时可以向 Content Script 发消息（get_status、start_history_scrape、export_data 等），Background SW 只是透传这些消息。

### 消息路由 (`handleMessage`)

| action | 逻辑 |
|---|---|
| `get_status` | 返回 `{ active, degraded, platform, scraping, initError, isHomepage }` |
| `get_conversation_count` | 调用 `getConversationCount()` / `getMessageCount()` 查 DB |
| `start_history_scrape` | 停止适配器实时捕获 → new HistoryScraper(adapter) → scrape(platform, cb) → 完成后重启适配器 |
| `stop_history_scrape` | historyScraper.stop() → 设置 isScraping=false |
| `get_scrape_status` | 返回 `{ active, progress }` |
| `export_data` | 调用 `exportData({ format })` |
| `import_data` | 根据 format 调用 `importDeepSeekExport` / `importPlatformExport` |
| `clear_data` | 清空所有 store |
| `reinit` | 触发 `tryInit()` 重新检测和启动 |
| `open_popup` | 透传给 Background SW |
| `badge_update` | 透传给 Background SW |

### 主初始化 (`tryInit`)

```
tryInit():
  1. detectPlatform() → 如果 null, log and return
  2. 从 adapterRegistry[platform] 拿到适配器类
  3. new AdapterClass()
  4. adapter.startCapture()
     - getConversationKey() === 'new-chat'? 仅等待, 不启动捕获
     - 注册 SelectorHealthMonitor (userMessage / assistantMessage / conversationContainer)
     - ensureConversation() → 创建或复用对话记录
     - getConversationContainer() → 创建 StreamCapture(container, ...)
     - 如果容器不存在, 延迟 1.5s 重试 (最多5次)
  5. setupRouteWatcher() → 监听 pushState/replaceState/popstate
  6. injectFloatingButton(platform)
  7. chrome.runtime.sendMessage(badge_update, color=#4caf50)
```

如果 `tryInit()` 抛出异常，不崩溃 — initError 设置，currentAdapter 保留僵尸引用供诊断。

### SPA 路由监听 (`setupRouteWatcher`)

覆盖 `history.pushState` / `history.replaceState`，在 `popstate` 事件上加监听：

```
onUrlChange():
  if URL 不变 → 跳过
  if isScraping → 跳过 (由抓取器自行管理导航)
  if newPlatform != detectedPlatform → tryInit() (平台切换, 需要重建适配器)
  else if adapter.detectConversationChange() → adapter.onConversationChanged()
```

`onConversationChanged()` 会：停止旧 StreamCapture → 销毁旧 HealthMonitor → 重置 VersionTracker → 确保新对话记录 → 启动新 StreamCapture。

### 浮动按钮 (`injectFloatingButton`)

创建固定在右下角的绿色🧵圆形按钮，支持 hover 放大动画。点击时发送 `open_popup` 消息给 Background SW，由 SW 调用 `chrome.action.openPopup()`（只有 background 能调这个 API）。

每个平台适配器的适配器初始化成功后都会注入（或重新注入）一个浮动按钮。如果已有旧按钮先移除再重建。

### 启动序列 (`boot`)

```
boot():
  1. tryInit() → 立即尝试一次
  2. if !detectedPlatform: setTimeout(1500ms, tryInit()) → 延迟重试 (SPA 框架可能还没渲染)
```

---

## 3. 平台检测

### 预编译正则缓存 (`PLATFORM_URL_REGEX_CACHE`)

```
chatgpt   → ^https?://chat\.openai\.com/.*$  ^https?://chatgpt\.com/.*$
claude    → ^https?://claude\.ai/.*$
deepseek  → ^https?://chat\.deepseek\.com/.*$
gemini    → ^https?://gemini\.google\.com/.*$
kimi      → ^https?://kimi\.moonshot\.cn/.*$  ^https?://www\.kimi\.com/.*$  ^https?://kimi\.com/.*$
qwen      → ^https?://tongyi\.aliyun\.com/.*$  ^https?://qwen\.ai/.*$  ...
yuanbao   → ^https?://yuanbao\.tencent\.com/.*$
```

每次匹配时用 `regex.test(href)` — 预先编译避免了每次调用都 `new RegExp()`。

### `detectPlatform()`

遍历所有平台的预编译正则缓存，找到第一个匹配的就返回对应的 PlatformId。

---

## 4. 适配器体系

### 4.1 基类 `BasePlatformAdapter`

**构造参数：**

```typescript
constructor(platform: PlatformId, options: { selectors: PlatformSelectors, healthCheckInterval?: number }) {
  this.platform = platform;
  this.selectors = options.selectors;
  this.healthMonitor = new SelectorHealthMonitor();
  this.versionTracker = new VersionTracker();
}
```

**抽象方法（子类必须实现）：**
- `extractContent(el, role)` → 从 DOM 元素提取文本内容
- `extractTimestamp(el)` → 提取平台原始时间戳
- `detectConversationChange()` → 检测当前对话是否已切换
- `getConversationKey()` → 获取当前页面对话的唯一标识

#### `startCapture()` 流程

```
startCapture():
  1. if getConversationKey() === 'new-chat': console.log + return (不启动捕获, 等待用户进入实际对话)

  2. 注册选择器健康检查 (30s 周期):
     - userMessage 选择器 → 降级回调: handleSelectorDegradation
     - assistantMessage 选择器 → 降级回调: handleSelectorDegradation
     - conversationContainer 选择器 → 降级回调: handleSelectorDegradation (60s 周期)

  3. ensureConversation() → 创建或复用对话记录 (见下)

  4. getConversationContainer() → resolveSelectorChain(conversationContainer)
     如果 null → scheduleContainerRetry() (1.5s 后重试, 最多5次)

  5. startStreamCapture(container):
     streamCapture = new StreamCapture(
       container,
       extractAllMessages,           // 每N秒从DOM提取所有消息
       handleDiff,                   // 差分结果回调
       msg => `${msg.role}-${msg.index}`,  // key 用于 diff
       msg => msg.content.slice(0, 500)     // 快速 hash 比对流式输出变化
     )
     streamCapture.start()
```

#### `ensureConversation()` — 对话去重

```
ensureConversation():
  1. if currentConversationId already set → return
  2. extractTitle() + window.location.href
  3. normalizeUrl(url) → 去除 utm_ 等跟踪参数

  4. try O(1) lookup via IndexedDB by-url index:
     db.get('conversations', normalizedUrl) → match?
  5. catch/miss → fallback: getAllConversations().find(c => normalizeUrl(c.url) === normalizedUrl)

  6. if match found:
     - 复用已有对话 ID (this.currentConversationId = match.id)
     - 恢复版本追踪: getLatestMessages(match.id) → versionTracker.restore(existingMsgs)
     - return
  7. else:
     - 创建新 Conversation 对象 (generateConversationId())
     - upsertConversation(conversation)
     - this.currentConversationId = conversation.id
```

#### `handleDiff(diff)` — 核心数据写入路径

```
handleDiff({ added, updated, current }):
  1. for each raw in added + updated:
     a. contentHash = await computeContentHash(raw.content)   // SHA-256
     b. 获取 parentMessageId:
        allLatest = versionTracker.getAllLatest().sort(a, b => a.metadata.messageIndex - b.metadata.messageIndex)
        parentMessageId = raw.index > 0 ? allLatest[raw.index - 1]?.id ?? null : null
     c. trackResult = versionTracker.track({ id, conversationId, role, parentMessageId, content, contentHash, capturedAt, metadata })
     d. switch trackResult.action:
        - 'created' or 'versioned':
          upsertMessage(result.message)
          if versioned: markAsNotLatest(result.previousVersion.id)
        - 'skipped': hash 相同 → 内容未变 → 跳过 (幂等)

  2. if any added/updated:
     - conv = getConversation(currentConversationId)
     - conv.updatedAt = now; conv.messageCount = versionTracker.getAllLatest().length
     - upsertConversation(conv)
```

#### `handleSelectorDegradation(selectorKey)`

关键改进：只有当消息选择器和容器选择器**同时**降级才算真正的降级模式。如果只有消息选择器暂时失效但容器正常 → 认为是正常等待状态（页面刚加载、消息还没渲染）。

#### `scanCurrentDOM()` — 公开方法

供 HistoryScraper 直接调用：`return this.extractAllMessages()`。不走 StreamCapture 状态机，独立于实时捕获。

### 4.2 各平台适配器实现

#### ChatGPT (`chatgpt.ts`)

| 方法 | 实现 |
|---|---|
| `extractContent` | 查找 `.markdown, [class*="markdown"], article` → `extractTextWithFormatting()` 处理 pre/code/a/li/p/hN |
| `extractTimestamp` | 查找 `<time datetime="...">` |
| `getConversationKey` | path match `/c/([a-f0-9-]+)` → 返回 UUID; 否则 `'new-chat'` |

**注意:** `extractTextWithFormatting` 递归遍历 DOM 子树，将 pre 转为 ```code```, li 转为 `- item`, a 转为 `[text](href)` 等。这是为了保留消息中的 Markdown 格式。

#### Claude (`claude.ts`)

| 方法 | 实现 |
|---|---|
| `extractContent` | 先 clone 节点 → 移除 `.sr-only` → 找 `.prose, [class*="font-claude-response"]` → `extractClaudeText()` |
| `extractTimestamp` | null (Claude DOM 不暴露时间戳) |
| `getConversationKey` | `/^\/chat\/([a-zA-Z0-9_-]+)(?:\/|$)/` → `chat-{id}`; `/^\/project\/.../` → `project-{id}`; else `'new-chat'` |

`extractClaudeText` 比 ChatGPT 更细致：处理 `<pre>` 里的代码块（提取 language）、`<code>`（行内反引号）、`<table>`（输出 `[Table]`）。

#### DeepSeek (`deepseek.ts`)

**覆盖 `extractAllMessages()` 实现性能优化**：

```
extractAllMessages():
  // 策略1: 精确提取 (快速)
  dsMessages = document.querySelectorAll('.ds-message')
  if dsMessages.length > 0:
    if dsMessages.length == lastDsMessageCount:
      // 增量: 只重新提取最后一条消息, 其余复用缓存
      lastMsg = extractSingleMessage(dsMessages[lastIndex], lastIndex)
      result = cached[:lastIndex] + lastMsg
    else:
      // 全量: extractFromDsMessages(dsMessages)
  
  // 策略2: heuristic 兜底 (如果 .ds-message 找不到)
  else:
    container = getConversationContainer()
    return extractFromContainer(container)
  
  // 策略3: 全部失败 → []
```

`.ds-message` 提取逻辑：
1. 检查 `.ds-assistant-message-main-content` → AI 回复
2. 检查 `[class*="fbb7"]` → 用户消息气泡 (CSS Modules hash class)
3. `classifyByContent(node)` → 通过文本特征判断角色 (含中文/英文 AI 特征词)

`extractAssistantContent(container)`:
- 先找 `.ds-markdown:not(.ds-assistant-message-main-content)` 作为思考块
- 再找 `.ds-assistant-message-main-content` 作为正文
- 合并为 `[Thinking]\n...\n\n---\n正文`

#### Gemini (`gemini.ts`)

使用 Web Components 作为消息元素：
- 用户消息: `<user-query>`
- AI 回复: `<model-response>`
- AI 全文: `<message-content>` (strategy 2 fallback)

`isInsideNested(el)` 检查父元素是否也是 Web Component，避免嵌套元素被重复提取。

#### Kimi (`kimi.ts`)

AI: `.chat-content-item-assistant` → `.segment-assistant` → `.markdown-container > .markdown`
User: `.chat-content-item-user` / `.segment-container:has(.user-content)` → `.user-content`

`extractKimiText` 支持 quote block (`>`), ordered list, table, strong/em, h1-h3, hr 等丰富格式。

对话列表条目: `div[data-react-window-index]` — 虚拟滚动项, class 含 `cursor-pointer`。标题在 `.text-ellipsis` 里。

#### Qwen (`qwen.ts`)

用户: `.chat-question-wrap > .question-text-card`
AI: `.chat-answers-card-wrap > .answer-common-card > .markdown-pc-special-class > .qk-markdown`

`extractAllMessages()`:
```
// 策略1: 精确
questionWraps = doc.querySelectorAll('.chat-question-wrap')
answerWraps = doc.querySelectorAll('.chat-answers-card-wrap')
if both empty → 策略2 (chat-round fallback)
else → merge + sort by DOM order → extractContent

// 策略2: chat-round fallback (每轮 .chat-round 包含 user→AI)
rounds = doc.querySelectorAll('.chat-round')
for round in rounds:
  userEl = round.querySelector('.chat-question-wrap') → content = '.question-text-card textContent'
  aiEl = round.querySelector('.chat-answers-card-wrap') → content = '.qk-markdown' via extractQwenText
```

`getConversationKey()` 多路尝试：
1. pathname match `/chat/{id}` or `/qianwen/{id}`
2. query params: `sessionId`, `chatId`, `id`
3. hash routing: `#/chat/{id}`
4. Fallback: url-{pathname}{search} after removing utm params

**千问对话页面的 AI 回复可能嵌入 `video_note_list` 卡片（搜索结果推荐视频），提取时需过滤。**

#### Yuanbao (`yuanbao.ts`)

用户: `.agent-chat__bubble--human`
AI: `.agent-chat__bubble--ai`

角色区分: `[data-conv-speaker="human"]` → user; 其他 → assistant
排序: `data-conv-idx` 数值顺序

`extractContent` 中 AI 消息按优先级查找:
`.hyc-common-markdown` → `.hyc-content-md` → `.agent-chat__speech-card__text` → `[class*="markdown-body"]` → `[class*="msg-content"]` → `.agent-chat__bubble__content`

用户消息:
`.hyc-content-text` → `.agent-chat__conv--human__text-wrap--collapsed` → `[class*="human"] [class*="text"]` → `.agent-chat__bubble__content`

**注意**: 元宝 AI 消息的 `extractContent` 还会移除 `[class*="think"]`, `[class*="reason"]`, `[class*="search-result"]` 等非正文内容块。

---

## 5. 选择器回退链 (`selector-chain.ts`)

### `resolveSelectorChain(options)`

按优先级依次尝试：
1. `semantic` 类型 — `root.querySelectorAll(entry.selector)` (aria-label, role, data-testid)
2. `class` 类型 — `root.querySelectorAll(entry.selector)` (class 前缀/包含匹配)
3. `fallback` 类型 — 遍历所有元素 `root.querySelectorAll('*')`, 对每个元素执行 `entry.matcher(el)`

**第一个返回非空结果的条目即返回。全部未命中时触发 `onDegraded(entries)` 回调。**

### `SelectorHealthMonitor`

每个适配器在 `startCapture()` 时注册 3 个健康检查 (30s 周期, 容器为 60s):

```
register('userMessage', selectors.userMessage, 30000, onDegrade, onRecover)
register('assistantMessage', selectors.assistantMessage, 30000, onDegrade, onRecover)
register('conversationContainer', selectors.conversationContainer, 60000, onDegrade, () => {})
```

每次检查调用 `resolveSelectorChain({ entries })`：
- 降级且未标记 → `degradedSet.add(key)` → 调用 `onDegraded()`
- 恢复且已标记 → `degradedSet.delete(key)` → 调用 `onRecover()`

**重要**: 消息选择器降级但容器正常 → 不算真降级（只是等待消息加载）。只有容器也降级才算真降级。

---

## 6. 流式捕获引擎 (`stream-capture.ts`)

### 核心机制

```
StreamCapture(
  target: Element,               // 对话容器
  extractFn: () => RawMessage[], // 提取所有消息
  onDiff: (result) => void,      // 差分结果回调
  keyFn: (item) => string,       // 差分 key: "{role}-{index}"
  hashFn: (item) => string       // 快速比对 hash: content.slice(0,500)
)
```

### `start()`

1. **MutationObserver** — 仅观察 `childList` + `subtree`。**不观察 `characterData`**（避免流式输出时每个字符都触发记录）。
2. **内容轮询** — `startContentPolling()` 每 500ms 检查 `target.children[i].textContent` 的前200+后200字符作为 quickHash。如果最后一个孩子变化 → `scheduleExtraction()`。
3. **首次全量快照** — `scheduleExtraction()` → debounce 500ms → `runInIdleFrame()` → `performDiffSnapshot()`

### `performDiffSnapshot()`

```
current = extractFn()
previousMap = Map<key, {item, hash}> for lastSnapshot

for item in current:
  key = keyFn(item), hash = hashFn(item)
  prev = previousMap.get(key)
  if not prev: added.push(item)          // 新增
  else if prev.hash != hash: updated.push(item)  // 内容变化
  // hash 相同 → skipped (幂等)

if added || updated:
  onDiff({ added, updated, current })

lastSnapshot = current
```

### keyFn 和 hashFn 的具体值

在 `base.ts` 中：
- **keyFn**: `(msg) => "${msg.role}-${msg.index}"` — 用角色+DOM位置组合作为唯一标识
- **hashFn**: `(msg) => msg.content.slice(0, 500)` — 取前500字符做快速比对

**为什么只取500字符？** 流式输出的最后一段通常短于500字符，取前段足够检测变化且速度快。对于超长消息，截断可能造成假阳性（内容变了但截断部分没变），但这不影响正确性——最多触发一次额外写入，被 SHA-256 完整比对在 VersionTracker 层过滤掉。

### 防抖

所有触发路径 (MutationObserver + 轮询) 都走 `scheduleExtraction()`:

```
debounceTimer = setTimeout(() => runInIdleFrame(), 500ms)
runInIdleFrame():
  if isCapturing return  // 防止并发
  if 'requestIdleCallback' in window:
    requestIdleCallback(run, { timeout: 3000ms })
  else:
    Promise.resolve().then(run)
```

---

## 7. 版本追踪器 (`version-tracker.ts`)

### `VersionTrackResult`

```typescript
interface VersionTrackResult {
  message: Message;
  action: 'created' | 'versioned' | 'skipped';
  previousVersion?: Message;
}
```

### `track(input)`

维护一个 `latestByParent: Map<string, Message>` — key 是 `parentMessageId ?? '__root__'`, value 是该位置最新版本的 Message。

```
parentKey = input.parentMessageId ?? '__root__'
existing = latestByParent.get(parentKey)

if not existing:
  message = { ...input, version: 1, isLatest: true, previousVersionId: null }
  latestByParent.set(parentKey, message)
  return { message, action: 'created' }

if existing.contentHash === input.contentHash:
  return { message: existing, action: 'skipped' }

// 内容变化 → 版本化
newMessage = { ...input, version: existing.version + 1, isLatest: true, previousVersionId: existing.id }
oldVersion = { ...existing, isLatest: false }
latestByParent.set(parentKey, newMessage)
return { message: newMessage, action: 'versioned', previousVersion: oldVersion }
```

### `restore(messages: Message[])`

从 IndexedDB 加载已有消息时恢复追踪状态：

```
sorted = messages.sort(a, b => a.version - b.version)
for msg in sorted:
  parentKey = msg.parentMessageId ?? '__root__'
  existing = latestByParent.get(parentKey)
  if not existing or msg.isLatest or msg.version > existing.version:
    latestByParent.set(parentKey, msg)
```

这样版本大的优先覆盖，isLatest=true 的优先覆盖。

---

## 8. IndexedDB 存储层 (`db.ts`)

### Schema

```typescript
interface ThreadLinkDB extends DBSchema {
  conversations: {
    key: string;              // Conversation.id
    value: Conversation;
    indexes: {
      'by-platform': string;       // Conversation.platform
      'by-updatedAt': string;      // Conversation.updatedAt
      'by-url': string;            // Conversation.url (normalized)
    }
  };
  messages: {
    key: string;              // Message.id
    value: Message;
    indexes: {
      'by-conversation': string;        // Message.conversationId
      'by-parent': string;             // Message.parentMessageId
      'by-conversation-latest': [string, number]; // [conversationId, isLatest]
    }
  };
  operations: {
    key: string;              // auto-increment number
    value: { id, type, timestamp, payload, clientId, clientSeq, synced }
    indexes: { 'by-synced': number }
  }
}
```

### 关键查询模式

- **获取所有对话** → `getAllFromIndex('conversations', 'by-updatedAt')` → `.reverse()` (倒序 = 最近更新的先)
- **获取对话所有最新消息** → `getAllFromIndex('messages', 'by-conversation', conversationId)` → JS 过滤 `isLatest === true` → 按 `metadata.messageIndex` 排序
- **按 URL 查重** → `get('conversations', normalizedUrl)` (O(1))

### DB 单例恢复

```
let dbInstance: IDBPDatabase<ThreadLinkDB> | null = null;

async function getDB():
  if dbInstance && !(dbInstance as any).closed: return dbInstance
  dbInstance = await openDB<ThreadLinkDB>('threadlink-db', 1, {
    upgrade(db):
      if no conversations store:
        createStore('conversations', keyPath='id')
        createIndex('by-platform', 'platform')
        createIndex('by-updatedAt', 'updatedAt')
        createIndex('by-url', 'url')
      if no messages store:
        createStore('messages', keyPath='id')
        createIndex('by-conversation', 'conversationId')
        createIndex('by-parent', 'parentMessageId')
        createIndex('by-conversation-latest', ['conversationId', 'isLatest'])
      if no operations store:
        createStore('operations', keyPath='id', autoIncrement=true)
        createIndex('by-synced', 'synced')
  })
  return dbInstance
```

### 批量写入

`bulkUpsertMessages` 用 single transaction 遍历 put 而不是 `Promise.all` 并发 put（后者会导致 IndexedDB 事务冲突）。

---

## 9. 历史抓取器 (`history-scraper.ts`)

### 总流程

```
HistoryScraper.scrape(platform, onProgress):
  1. navigateToListPage(platform) → 前置导航 (Gemini: 展开侧边栏; Yuanbao: 在聊天页)
  2. scanConversationList(selectors, platform) → 发现对话列表 (滚动加载 + 去重)
  3. if platform === 'yuanbao':
     fetchYuanbaoConversations() → 尝试 API 获取
     if length === 0: scanConversationList(selectors, platform) → 回退到 DOM 扫描
  4. if platform === 'qwen': 将所有 item.url = `click:${title}` (模拟点击导航)
  5. existingUrls = Set of already-stored conversation URLs
  6. for each conversation item:
     if !isClickNav: check existingUrls.has(fullUrl) → skip
     scrapeOneConversation(item, platform, fullUrl):
       navigateToConversation(item.url, platform, title)
       waitForMessages(platform, timeout)  // Qwen: 15s, others: 8s
       scrollToLoadAllMessages(platform)   // Yuanbao/Qwen: 向上滚动加载更多
       messages = extractMessagesFromDOM(platform)
       tracker = new VersionTracker()
       for msg in messages:
         result = tracker.track(...)
         if result.action !== 'skipped': upsertMessage(result.message)
       conv.messageCount = tracker.getAllLatest().length
       upsertConversation(conv)
```

### `navigateToListPage(platform)`

Gemini: 如果侧边栏没有 `<a href="/app/">` 链接 → 找 expand/menu button → click → wait 1.5s

### `scanConversationList` — 核心发现逻辑

```
searchRoot = document.querySelector(selectors.listContainer) ?? (document.querySelectorAll(selectors.link).length > 0 ? document : retry)

// Phase A: link 选择器路径
for el in searchRoot.querySelectorAll(selectors.link):
  link = extractLinkFromElement(el)  // 取 <a>.href 或 data-*/dt-cid/jslog 属性
  resolvedUrl = resolveUrlForPlatform(link, platform)
  title = extractItemTitle(el)
  items.set(resolvedUrl, { id: resolvedUrl, title, url: resolvedUrl })

// Phase B: item 选择器补充 (无URL的元素)
for el in searchRoot.querySelectorAll(selectors.item):
  if link exists && items.has(resolvedLink): continue  // 已在 Phase A 处理过
  title = extractItemTitle(el)
  if !title: continue
  items.set(`click:${title}`, { id: `click:${title}`, title, url: `click:${title}` })

// 滚动加载更多 → delay(600ms) → 循环直到连续3次无新条目或达到最大重试次数
```

### `resolveUrlForPlatform`

| 平台 | 转换逻辑 |
|---|---|
| Gemini | `url=/app/XXX` from jslog → extract URL |
| Qwen group | `/group/{groupId}/chat/{sessionId}` or `/chat/{id}` |
| Yuanbao | UUID → `/chat/{uuid}` |
| Others | 原样返回 |

### `navigateToConversation(url, platform, title)` — 5 层策略链

1. **策略1: `<a>` 标签点击** — `querySelector(`a[href="${escapedUrl}"]`)` → click()
2. **策略2: click:协议** — `findAndClickByTitle(title)` → click matching element
3. **策略3: 非A元素属性匹配** — `[data-session-id="${url}]` etc → click()
4. **策略4: 通过标题文本匹配并点击** — `findAndClickByTitle(title)`
5. **策略5: pushState SPA 导航** — `history.pushState({}, '', pathname + search)` + popstate
6. **策略6: 直接 location.href 跳转** — 最后手段

**findAndClickByTitle 针对各平台的路径：**
- Gemini: `.conversation-container .gds-body-l` 文本匹配 → click
- Qwen grouped: `[data-session-id]` → find child `<a>` → click or click container
- Qwen ungrouped: `[data-react-window-index][draggable="true"]` → `.text-ellipsis` 文本匹配 → **直接 click item div** (容器自身有 `cursor-pointer`)
- Yuanbao 组外: `.yb-recent-conv-list__item-name[data-item-name]` → find closest `.yb-recent-conv-list__item` → click
- Yuanbao 组内: `.yb-project-chat-item` → `.yb-project-chat-item-title` 文本匹配 → click item
- Kimi: `.next-sidebar-history-item__title` → find closest `a` → click
- Generic fallback: `[role="option"], [class*="chat-item"], [class*="session-item"]` → text match → click

### `scrapeOneConversation` 消息提取 — 双路径

**路径1: 适配器 scanCurrentDOM()** (优先)
```
rawMessages = adapter.scanCurrentDOM()  // 调用具体适配器的 extractAllMessages()
if rawMessages.length > 0:
  for raw in rawMessages:
    id = generateMessageId()
    if raw.role === 'user':
      parentMessageId = lastAssistantId   // user 引用最近的 assistant
    else:  // assistant
      parentMessageId = id                 // assistant 以自身为锚点
      lastAssistantId = id
    results.push({ id, role, parentMessageId, content, simpleHash(content), index })
  if results.length > 0: return results
```

**路径2: 内置 fallback** (无适配器时)
```
selector = platformSelectors[platform]  // hard-coded user/assistant CSS selectors per platform
for sel in selector.user:
  if matches > 0: use first matching sel → break
for sel in selector.assistant:
  if matches > 0: use first matching sel → break

merge userEls + aiEls, sort by DOM order, filter nested (contains())

for filteredEl:
  content = cloned.textContent.trim() minus UI干扰元素 (button, copy, feedback)
  parentMessageId = role === 'user' ? lastAssistantId : self-id
```

**parentMessageId 语义:**
- assistant 消息的 parentMessageId = **自身的 id** (供后续 user 引用时指向它)
- user 消息的 parentMessageId = **最近的 assistant 的 id** (回答该回复)
- 第一条消息是 assistant (首轮 prompt 的 response) → parent = self-id
- 如果第一轮是 user → parent = null (无上一轮)

**注意**: 第一条实际消息通常是 user 消息。所以流程应该是：
- user[msg0]: parent = null
- assistant[msg1]: parent = msg1.id (self-anchor)
- user[msg2]: parent = assistant[msg1].id ✓
- assistant[msg3]: parent = msg3.id (self-anchor)

这与代码行为一致。

### `fetchYuanbaoConversations` — 元宝 API 路径

```
POST https://yuanbao.tencent.com/api/user/agent/conversation/list
Body: { agentId: "naQivTmsDa", offset, limit: 40, filterGoodQuestion: true }
Response: { conversations: [{ id, title, sessionTitle }], pagination: { totalResults } }

pagination 直到 totalResults:
  - 拼 URL: `/chat/${conv.id}`
  - title: conv.sessionTitle || conv.title || 'Untitled'
```

### `scrollToLoadAllMessages`

对 `['yuanbao', 'qwen']` 执行：反复滚动到顶部 → 等待新消息渲染 → 统计消息数 → 连续3次不变 → 停止。

---

## 10. 数据导出 (`exporter.ts`)

### 导出入口

```
exportData({ format: 'json'|'markdown'|'csv' }):
  1. getAllConversations() → 所有对话
  2. switch format:
     json → buildJSONPayload(convs) → JSON.stringify → Blob download
     markdown → exportMarkdown(convs) → Markdown text → Blob download
     csv → exportCSV(convs) → CSV with BOM → Blob download
```

### JSON 格式

```json
{
  "exportedAt": "2026-...",
  "version": "1.0",
  "threadLinkVersion": "0.1.0",
  "conversations": [
    {
      "conversation": { /* full Conversation object */ },
      "messages": [ /* Message[] */ ]
    }
  ]
}
```

每条对话包含完整的 Conversation 元数据 + 所有消息（默认仅最新消息，`includeHistory=true` 则含所有版本）。

### Markdown 格式

```markdown
# ThreadLink Export
> 导出时间: ...
> 对话数量: N

---

## <对话标题>
> 平台: xxx | URL: ... | 消息: N

### 👤 User
用户消息内容

---

### 🤖 Assistant
AI 回复内容

---

...
```

### CSV 格式

```
conversationId,platform,title,url,messageRole,messageIndex,version,content,capturedAt
```
BOM `﻿` 开头兼容 Excel 中文乱码。

---

## 11. 导入系统

### DeepSeek 原生导入 (`deepseek-import.ts`)

解析 DeepSeek 官方"一键导出"的 `conversations.json`：

```typescript
// DeepSeek 导出结构:
// { conversations: [{
//   id, title, inserted_at, updated_at,
//   mapping: {
//     "root": { id, parent: null, children: ["1"], message: null },
//     "1": { id, parent: "root", children: ["2"], message: { model, fragments: [...] } },
//     ...
//   }
// }] }

// fragments 类型:
// REQUEST → 用户消息
// RESPONSE → AI 回复正文
// THINK → AI 深度思考
// FILE → 附件
// SEARCH → 搜索结果 (暂不处理)
```

**遍历算法**：从 `mapping['root']` 开始 DFS walkNode(nodeId, parentMessageId):

```
walkNode(nodeId, parentMessageId):
  visited.add(nodeId)
  node = mapping[nodeId]
  msg = node.message
  if msg?.fragments:
    extractMessageData(fragments) → { role, content, thinkContent }
    if role && content:
      fullContent = thinkContent ? `[Thinking]\n${think}\n\n---\n${content}` : content
      message = { id: genId(), conversationId, role, parentMessageId, version: 1, ... }
      upsertMessage(message)
      currentMessageId = message.id
  
  children = node.children || []
  branchCount += children.length - 1  (if > 1)
  
  if captureBranches:
    for childId in children: walkNode(childId, currentMessageId)
  else:
    if children.length > 0: walkNode(children[0], currentMessageId)  // 只走主路径
```

**角色判定逻辑**：
- fragments 含 REQUEST → user
- fragments 含 RESPONSE 或 THINK → assistant
- 无 REQUEST 且无 RESPONSE/THINK → null (跳过, 如纯 FILE 节点)

### ChatGPT/Claude 导入 (`platform-import.ts`)

#### ChatGPT

与 DeepSeek 类似 — mapping 树遍历, 但数据结构不同:
- `message.author.role` = `"user"` / `"assistant"` (而非 fragments)
- `message.content.parts = ["text1", "text2"]`
- 只走第一个 child (无分支支持)

#### Claude

flat array — `chat_messages` 线性数组:
```
prevId = null
for msg in chat_messages:
  text = parts.filter(p => typeof p === 'string').join('\n')
  m = { id: genId(), parentMessageId: prevId, ... }  // 线性链式
  prevId = m.id
```

**注意**: Claude 导入用线性链（每条消息 parent = 上一条）。与 DeepSeek/ChatGPT 的树状遍历不同。这是因为 Claude 的 chat_messages 本身就是线性排列的。

---

## 12. Background Service Worker

### 消息路由表

| action | handler |
|---|---|
| `badge_update` | chrome.action.setBadgeText/setBadgeBackgroundColor |
| `get_status` | forwardToActiveTab |
| `get_conversation_count` | forwardToActiveTab |
| `start_history_scrape` | forwardToActiveTab |
| `stop_history_scrape` | forwardToActiveTab |
| `get_scrape_status` | forwardToActiveTab |
| `export_data` | forwardToActiveTab |
| `import_data` | forwardToActiveTab |
| `clear_data` | forwardToActiveTab |
| `reinit` | forwardToActiveTab |
| `open_popup` | chrome.action.openPopup() → sendResponse |

### `forwardToActiveTab`

```
[tab] = await chrome.tabs.query({ active: true, currentWindow: true })
if !tab.id: sendResponse(error)
chrome.tabs.sendMessage(tab.id, message, callback => sendResponse(response))
```

**关键**: background SW 只做转发，不执行任何业务逻辑。所有数据操作都在 Content Script 中完成。

### `chrome.runtime.onInstalled`

- `install` → 打开欢迎 popup
- `update` → log 版本信息

---

## 13. Popup UI

### 生命周期

```
init():
  refreshStatus() → 显示平台名、捕获状态、对话/消息计数
  setupActions() → 绑定按钮事件
```

### 状态刷新

每打开 popup 调用 `refreshStatus()`:
1. `sendToBackground({ action: 'get_status' })` → 填充平台名称和捕获状态
2. `sendToBackground({ action: 'get_conversation_count' })` → 填充计数

### 按钮交互

- **抓取历史**: toggle — 第一次点开始抓取, 第二次点停止。DeepSeek 平台会弹出确认框提示先试原生导出
- **导出数据**: 硬编码 `format: 'json'`
- **分析洞察**: alert("开发中")
- **清空数据**: confirm → `clear_data`

### 抓取进度轮询

```
startScrapePoll():
  setInterval(1000ms):
    get_scrape_status → update button text with progress
    if !active → clearScrapePoll() → refreshStatus()
```

---

## 14. 平台配置 (`constants.ts`)

### 平台常量

```typescript
const CAPTURE_CONFIG = {
  DEBOUNCE_DELAY: 500,              // ms — MutationObserver 防抖
  IDLE_CALLBACK_TIMEOUT: 3000,      // ms — requestIdleCallback 最长等待
  HISTORY_SCRAPE_INTERVAL: 800,     // ms — 每次抓取对话之间的限流间隔
  RATE_LIMIT_BACKOFF_BASE: 2000,    // ms — 限流退避基数
  BADGE_MAX_LENGTH: 4,              // 角标最多显示字符数
};

const DB_CONFIG = {
  name: 'threadlink-db',
  version: 1,
  stores: {
    conversations: 'conversations',
    messages: 'messages',
    operations: 'operations',
  }
};
```

### PLATFORM_SELECTORS

每个平台的选择器是一个**有序数组**（优先级从高到低）：

```
[
  { type: 'semantic', selector: '[data-message-author-role="user"]', description: '...' },
  { type: 'class', selector: '[class*="user-message"]', description: '...' },
  { type: 'fallback', matcher: (el) => {...}, description: '...' },
]
```

`resolveSelectorChain` 按顺序尝试，第一个命中即返回。

### DOM 结构与对应适配器

| 平台 | 用户消息 DOM | AI 消息 DOM | 容器 DOM |
|---|---|---|---|
| ChatGPT | `[data-message-author-role="user"] > .markdown` | `[data-message-author-role="assistant"] > .markdown` | `main#main` / `#thread` |
| Claude | `[data-testid="user-message"] > .prose` | `[data-is-streaming] > .prose` | `[role="main"]` / `#main-content` |
| DeepSeek | `.ds-message > .fbb737a4` | `.ds-message > .ds-assistant-message-main-content` | `.ds-scroll-area` / `.ds-virtual-list` |
| Gemini | `<user-query> > .query-text` | `<model-response> > .markdown` | `.conversation-container` |
| Kimi | `.chat-content-item-user > .segment-content-box > .user-content` | `.chat-content-item-assistant > .markdown-container > .markdown` | `.chat-content-list` |
| Qwen | `.chat-question-wrap > .question-text-card` | `.chat-answers-card-wrap > .qk-markdown` | `.message-list-content-container` |
| Yuanbao | `.agent-chat__bubble--human > .hyc-content-text` | `.agent-chat__bubble--ai > .hyc-common-markdown-style` | `.agent-chat__list__content` |

---

## 附录：常见错误场景与应对

1. **平台页面未完全渲染就注入** → boot() 延迟 1.5s 重试；适配器 startCapture 中容器不存在时 1.5s 内最多重试 5 次
2. **CSS Modules class hash 变化** (DeepSeek) → 选择器链 fallback + adapt 中的 `[class*="fbb7"]` 模糊前缀匹配 + classifyByContent heuristic
3. **SPA 路由切换导致对话上下文丢失** → history.pushState/replaceState 拦截 + popstate 监听 + detectConversationChange()
4. **流式输出每字符触发 MutationRecord** → characterData 观察已关闭，改由独立 500ms 轮询检测文本变化
5. **重复数据写入** → SHA-256 contentHash + VersionTracker 幂等控制
6. **Service Worker 休眠导致数据丢失** → 数据写入下沉到 Content Script（不会被休眠）
7. **同一 URL 但带跟踪参数的重复对话** → normalizeUrl 去除 utm_* 参数后以 URL 做索引查重
