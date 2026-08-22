# 长期记忆

## 项目：ThreadLink（线引）— AI 对话管理应用

**启动日期**：2026-07-09

**核心定位**：跨平台搜集 AI 对话 → 统一管理 → 分析洞察（词频/词云/知识图谱/时间线）

**技术路线**：
- Chrome Manifest V3 浏览器插件（自主开发）
- 技术栈：TypeScript + Vite 6 + @crxjs/vite-plugin 2.7.1 + idb
- 项目路径：`e:\Desktop\workspace\threadlink\`
- DOM Scraping（语义锚点优先）+ MutationObserver 防抖差分采集
- IndexedDB 本地存储（Content Script 直接写入），隐私优先，零遥测
- 平台适配器架构，Phase 1 覆盖 ChatGPT/Claude/DeepSeek（P0）+ Gemini/Kimi/通义千问（P1）

**差异化**：现有竞品（Chat Memo、Savelore、AI Toolbox 等）均停留在"存储/导出"阶段，本项目核心壁垒在于"分析 + 洞察提取"。

**五大架构风险及解决方案**（用户提出，已全部实现）：
1. DOM 版本雪崩 → 语义锚点 + 选择器回退链 + 静默降级
2. 流式输出性能风暴 → 防抖(300ms) + requestIdleCallback + 差分快照
3. 元数据不可靠 → core vs optional_enhanced 分级
4. 编辑/重发幂等性 → 树状消息结构 + contentHash + 版本追踪
5. Service Worker 休眠 → 数据写入下沉到 Content Script

**当前阶段**：P0 平台 3/3 完成 (ChatGPT/Claude/DeepSeek)，P1 平台 4/4 完成 (Gemini/Kimi/通义千问/腾讯元宝)。History Scraper + Exporter 已实现；原生导入模块已从工作区移除（DeepSeek 引导官方导出）。工作区 monorepo：`extension/`（有 Git）、`client/`（Tauri MVP）、`website/`、`yuanbao-exporter/`。技术文档已于 2026-07-21 整理对齐。全平台选择器曾按用户提供的实际 HTML 多轮修正，需持续回归。

**DeepSeek 实际 DOM 结构（2026-07-09 从用户保存的 HTML 确认）**：
- 容器：`div.ds-virtual-list-visible-items` → `div.ds-virtual-list-items` → `div.ds-virtual-list.ds-scroll-area`
- 消息包装：`div[data-virtual-list-item-key]`
- 用户消息：`.ds-message` 含 `d29f3d7d` 类，内容在 `div.fbb737a4`（纯文本）
- AI 消息：`.ds-message` 不含 `d29f3d7d`，内容在 `div._74c0879` → `div.ds-markdown.ds-assistant-message-main-content`
- 思考内容：`div.ds-markdown`（不含 `ds-assistant-message-main-content`）与正文同级
- 侧边栏链接：`a[href*="/chat/s/"]`，无 `sidebar`/`ds-sidebar` 类标识

**DeepSeek 原生导出格式（2026-07-09 从用户提供的 zip 确认）**：
- `conversations.json`: 数组，每项含 `{id, title, inserted_at, updated_at, mapping}`
- `mapping`: 树状结构（节点 `{id, parent, children, message}`），支持分支
- `message.fragments`: 类型化数组 — `REQUEST`(用户) / `RESPONSE`(AI回复) / `THINK`(思考) / `FILE`(附件) / `SEARCH`(搜索)
- 角色判定: fragments 含 `REQUEST` → user; 含 `RESPONSE`/`THINK` → assistant
- 934 对话中 376 个有分支

**Kimi 实际 DOM 结构（2026-07-09 从用户保存的 HTML 确认）**：
- 域名: `www.kimi.com`（非 `kimi.moonshot.cn`）
- 容器: `.chat-content-list`
- 用户: `.chat-content-item.chat-content-item-user` → `.segment.segment-user` → `.user-content`
- AI: `.chat-content-item.chat-content-item-assistant` → `.segment.segment-assistant` → `.markdown-container` → `.markdown`
- Vue.js 框架，`data-v-*` 属性

**通义千问实际 DOM 结构（2026-07-09 从用户保存的 HTML 确认）**：
- 容器: `.message-list-content-container`
- 用户: `.chat-question-wrap` → `.message-card-wrap.question` → `.question-text-card`
- AI: `.chat-answers-card-wrap` → `.answer-common-card` → `.qk-markdown.qk-markdown-react`
- Markdown 段落: `.qk-md-paragraph` → `.qk-md-text`

**腾讯元宝 DOM 结构（2026-07-09 从 yb-export-tool 源码分析）**：
- 容器: `.agent-chat__list__content`
- 消息项: `.agent-chat__list__item` + `data-conv-speaker="human"` (用户) / 其他 (AI)
- 排序: `data-conv-idx`

**第三轮修复的 5 个关键 bug**：
1. **IndexedDB boolean 索引问题**：`isLatest` 为 boolean，IndexedDB 无法索引 → `getLatestMessages` 改为 `by-conversation` 索引 + JS 过滤
2. **重复对话创建**：`ensureConversation` 未检查同 URL 已有对话 → 添加 URL 去重 + 版本追踪器恢复
3. **首页降级模式误报**：首页启动了选择器健康检查，无消息时误判降级 → 首页跳过健康检查
4. **历史抓取选择器不匹配**：DeepSeek 侧边栏无稳定 class → 添加 document 级回退搜索
5. **AI 回复思考内容丢失**：`extractAssistantContent` 传入范围太小 → 改为传入整个 `.ds-message` 节点

**第四轮修复 — 全平台选择器修正（2026-07-10 从用户提供的各平台 HTML 确认）**：
1. **ChatGPT 容器方向反转**：`[role="presentation"] main` 表示 main 在 presentation 内部，实际相反 → 改为 `main#main` / `#thread`
2. **Claude 助手选择器不存在**：`[data-testid="assistant-message"]` 在实际 DOM 中不存在 → 改为 `[data-is-streaming]`；容器 `main` 匹配 `<main>` 标签，实际是 `<div role="main">` → 改为 `[role="main"]` / `#main-content`
3. **通义千问 URL 错误**：实际域名为 `www.qianwen.com`（非 `qwen.ai` 或 `tongyi.aliyun.com`）→ manifest + constants 已添加
4. **Gemini/Yuanbao 容器时序问题**：SPA 框架渲染慢，容器未及时出现 → base.ts 添加容器重试机制（最多 5 次，间隔 1.5s）
5. **元宝内容提取过宽**：思考/搜索/citation UI 混入正文 → 移除 `[class*="think/reason/search/citation"]` 等元素
6. **Claude sr-only 混入**：`<h2 class="sr-only">Claude responded: ...</h2>` 混入文本 → extractContent 移除 sr-only 元素
7. **导入按钮全局显示**：应仅在 DeepSeek 页面显示 → popup.ts 根据 platform === 'deepseek' 切换显示

**ChatGPT 实际 DOM 结构（2026-07-10 从用户保存的 HTML 确认）**：
- 容器：`<main id="main">` → `<div id="thread">` → `<div role="presentation" class="composer-parent">`
- 消息回合：`[data-testid="conversation-turn-N"]` + `data-turn="user|assistant"`
- 消息元素：`[data-message-author-role="user|assistant"]` + `data-message-id`
- 内容在 `.markdown` 容器内

**Claude 实际 DOM 结构（2026-07-10 从用户保存的 HTML 确认）**：
- 容器：`<div id="main-content" role="main">`（非 `<main>` 标签）
- 用户消息：`<div data-testid="user-message" class="font-large !font-user-message">` → `<p class="whitespace-pre-wrap">`
- AI 消息：`<div data-is-streaming="false" class="group relative pb-[var(--msg-assistant-pb)]">`（无 data-testid="assistant-message"）
- 每条消息包裹在 `<div role="article" aria-label="Message N of M">` 内
- sr-only 标签：`<h2 class="sr-only">You said: ...</h2>` / `<h2 class="sr-only">Claude responded: ...</h2>`

**Gemini 实际 DOM 结构（2026-07-10 从用户保存的 HTML 确认）**：
- Angular 框架，`_ngcontent-ng-*` 属性
- 容器：`<main class="chat-app">` → `.chat-history` → `<infinite-scroller data-test-id="chat-history-container">`
- 消息包裹：`<div class="conversation-container">`
- 用户消息：`<user-query>` 自定义元素
- AI 回复：`<model-response>` 自定义元素
- 各 12 个匹配（body 内）

**通义千问实际 URL（2026-07-10 从用户保存的 HTML 确认）**：
- 域名：`www.qianwen.com`（canonical: https://www.qianwen.com/）
- API 域名：`api.qianwen.com`, `chat-side.qianwen.com`, `chat2-api.qianwen.com`
