# ThreadLink — 项目交接技术文档

> **ThreadLink（线引）**：跨平台 AI 对话搜集 → 统一管理 → 分析洞察  
> 编写：2026-07-10 | **修订：2026-07-21**（对齐 monorepo 布局与当前源码）

---

## 一、项目概览

| 项目 | 说明 |
|---|---|
| **定位** | Chrome 扩展采集 AI 平台对话 + 本地管理 + 分析洞察 |
| **工作区** | 根目录无 Git；子目录分离 |
| **扩展技术栈** | TypeScript + Vite 6 + @crxjs/vite-plugin + idb |
| **客户端技术栈** | Tauri 2.5 + Rust + Vite（MVP） |
| **旁路工具** | `yuanbao-exporter/`（FastAPI + Playwright） |
| **扩展源码** | `extension/src/` 约 19 个 TS 文件 |
| **Git** | 仅在 `extension/` 下有 `.git` |
| **当前阶段** | 7 平台适配器就绪；History Scraper / Exporter 已实现；分析洞察未做 |

---

## 二、项目结构

```
threadlink/
├── README.md                         ← 工作区入口
├── docs/                             ← 项目文档中心
│   ├── handover.md                   ← 本文档
│   └── specs/                        ← 平台规格 / DOM 分析
│       ├── platform-dom-analysis.md   ← 全平台 DOM 速查
│       ├── tongyi-sidebar-analysis.md ← 通义千问侧边栏
│       ├── tongyi-user-and-group.md  ← 通义用户界面
│       └── yuanbao-qwen-comparison.md← 元宝 vs 通义
├── extension/                        ← Chrome MV3 扩展（核心，有 Git）
│   ├── manifest.json
│   ├── package.json
│   ├── vite.config.ts
│   ├── icons/
│   ├── dist/                         ← 构建产物（Chrome 加载此目录）
│   └── src/
│       ├── shared/
│       │   ├── types.ts              ← 全局类型
│       │   └── constants.ts          ← 平台、选择器、DEBOUNCE 等
│       ├── background/
│       │   └── service-worker.ts     ← Badge / 消息转发
│       ├── content/
│       │   ├── index.ts              ← Content Script 入口
│       │   ├── adapters/             ← 7 平台 + base
│       │   │   ├── base.ts
│       │   │   ├── chatgpt.ts | claude.ts | deepseek.ts
│       │   │   ├── gemini.ts | kimi.ts | qwen.ts | yuanbao.ts
│       │   ├── capture/
│       │   │   ├── selector-chain.ts
│       │   │   ├── stream-capture.ts
│       │   │   └── version-tracker.ts
│       │   └── storage/
│       │       └── db.ts
│       ├── migration/
│       │   ├── history-scraper.ts    ← 历史抓取（体量最大）
│       │   └── exporter.ts           ← JSON / MD / CSV
│       └── popup/
│           ├── index.html | popup.ts | popup.css
├── client/                           ← Tauri 桌面客户端 MVP
│   ├── src/
│   └── src-tauri/
├── website/                          ← 官网
├── yuanbao-exporter/                 ← 元宝独立导出器
├── log/                              ← 工作日志
│   ├── document/                     ← architecture / files / TODO / split
│   └── memory/                       ← MEMORY.md + 日日志
└── bak/                              ← 文档归档备份
```

---

## 三、核心架构设计

### 3.1 五大架构风险与解决方案

| # | 风险 | 策略 | 实现 |
|---|---|---|---|
| 1 | DOM「版本雪崩」 | 语义锚点 + 回退链 + 静默降级 | `selector-chain.ts` |
| 2 | 流式性能风暴 | 防抖 **500ms** + idle + 差分 + 哈希轮询 | `stream-capture.ts` |
| 3 | 元数据不可靠 | core vs optional_enhanced | `types.ts` |
| 4 | 编辑/重发幂等 | 树状消息 + contentHash + 版本 | `version-tracker.ts` |
| 5 | SW 休眠 | 写入在 Content Script | `index.ts` + `db.ts` |

### 3.2 数据流

```
AI 平台 DOM
    ↓ MutationObserver (childList)
    ↓ debounce(500ms)
    ↓ requestIdleCallback
    ↓ extractAllMessages() (适配器)
    ↓ StreamCapture.diffSnapshot
    ↓ VersionTracker.track (contentHash → created/versioned/skipped)
    ↓ IndexedDB.upsert
```

### 3.3 消息版本模型

```typescript
interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  parentMessageId: string | null;
  version: number;
  isLatest: boolean;
  previousVersionId: string | null;
  content: string;
  contentHash: string;               // SHA-256
  capturedAt: string;
  platformTimestamp: string | null;
  metadata: MessageMetadata;         // core + optional_enhanced
}
```

---

## 四、7 个平台适配器速查

| 平台 | 域名 | 优先级 | 容器 / 要点 | 状态 |
|---|---|---|---|---|
| ChatGPT | chatgpt.com / chat.openai.com | P0 | `main#main` → `#thread`；`data-message-author-role` | ✅ 已验证 |
| Claude | claude.ai | P0 | `[role="main"]` / `#main-content`；助手 `data-is-streaming` | ✅ 已验证 |
| DeepSeek | chat.deepseek.com | P0 | 虚拟列表 + hash class；提示官方原生导出 | ✅ 已验证 |
| Gemini | gemini.google.com | P1 | `<user-query>` / `<model-response>`；SPA 时序 | ⚠️ 需重试容器 |
| Kimi | www.kimi.com 等 | P1 | `.chat-content-list` + user/assistant item | ✅ 已验证 |
| 通义千问 | www.qianwen.com 等 | P1 | `.message-list-content-container`；历史可模拟点击 | ✅ 已验证 |
| 腾讯元宝 | yuanbao.tencent.com | P1 | `data-conv-speaker`；列表可走 API | ⚠️ 持续修正 |

详细 DOM 见 `docs/specs/platform-dom-analysis.md`。

---

## 五、已完成修复与已知问题

### 5.1 已修复（摘要）

1. IndexedDB 不索引 boolean → `by-conversation` + JS 过滤 `isLatest`  
2. 同 URL 重复对话 → 去重 + 版本追踪恢复  
3. 首页误触发选择器健康检查  
4. DeepSeek 侧边栏无稳定 class → document 级回退  
5. AI 思考块丢失 → 传入完整 `.ds-message`  
6. 浮动按钮 / Popup 打开链路  
7. 全平台选择器按真实 HTML 修正（多轮）  
8. manifest 补全 Kimi / Qwen / 元宝域名  
9. StreamCapture：去掉 `characterData`，500ms 防抖 + 哈希轮询  
10. History Scraper 多平台增强（滚动、API、模拟点击等，见后续 commit）  

### 5.2 已知问题 / 未完成

- **分析洞察**（Phase 2）：词频 / 词云 / 知识图谱 / 时间线未实现  
- **云端同步**：仅预留 `operations` store  
- **导出格式**：代码就绪，Markdown/CSV 实测不足  
- **历史抓取 429 退避**：常量已定义，检测未完善  
- **原生导入模块**：`deepseek-import` / `platform-import` 已从工作区移除（WIP 或废弃路径）；DeepSeek 引导官方导出  
- **Client**：Tauri MVP，功能极简  
- **测试**：vitest 已配置，测试文件缺失  

---

## 六、开发指南

### 6.1 浏览器扩展

```bash
cd extension
npm install
npm run dev          # Vite HMR
npm run build        # → dist/
npm run lint         # tsc --noEmit
npm test             # vitest（需补测试）
```

加载：Chrome → 开发者模式 → 加载已解压扩展 → **`extension/dist/`**。

### 6.2 桌面客户端

```bash
cd client
npm install
npm run tauri        # 开发
npm run tauri:build  # 安装包
```

### 6.3 官网

打开 `website/index.html` 或静态服务器。

### 6.4 元宝导出器

见 `yuanbao-exporter/README.md`。

### 6.5 添加新平台适配器

1. `types.ts` → `PlatformId`  
2. `constants.ts` → `PLATFORMS` + `PLATFORM_SELECTORS`  
3. `adapters/xxx.ts` 继承 `BasePlatformAdapter`  
4. `content/index.ts` 注册  
5. `manifest.json` → `host_permissions` + `content_scripts.matches`  
6. `history-scraper.ts` → 列表 / 消息检测选择器  
7. `popup.ts` → `PLATFORM_NAMES`  

---

## 七、核心逻辑速查

### 7.1 模块依赖

```
content/index.ts
  ├── adapters/
  ├── storage/db.ts
  ├── capture/*
  └── migration/*          (history-scraper, exporter)

background/service-worker.ts
  └── popup ↔ content 消息转发

popup/
  └── chrome.runtime.sendMessage → background → content
```

### 7.2 历史抓取通信

```
Popup「抓取历史」
  → start_history_scrape
  → background forwardToActiveTab
  → HistoryScraper.scrape()
  → badge_update / get_scrape_status
```

### 7.3 关键文件（行号随版本变化，以模块为准）

| 功能 | 文件 |
|---|---|
| 适配器基类 | `adapters/base.ts` |
| 选择器回退链 | `capture/selector-chain.ts` |
| 流式差分捕获 | `capture/stream-capture.ts` |
| 版本追踪 | `capture/version-tracker.ts` |
| IndexedDB | `storage/db.ts` |
| Content 入口 | `content/index.ts` |
| 历史抓取 | `migration/history-scraper.ts` |
| 导出 | `migration/exporter.ts` |

---

## 八、平台 DOM 结构（摘要）

### ChatGPT
```
main#main → #thread → [role="presentation"].composer-parent
  → [data-testid="conversation-turn-N"]
    → [data-message-author-role="user|assistant"]
      → .markdown
```

### Claude
```
#main-content[role="main"]
  → [role="article"]
    → 用户: [data-testid="user-message"]
    → AI: [data-is-streaming]
```

### DeepSeek
```
.ds-scroll-area → .ds-virtual-list → [data-virtual-list-item-key]
  → .ds-message
    → 用户 / AI / 思考块（见 [platform-dom-analysis.md](../specs/platform-dom-analysis.md)）
```

### 通义千问 (www.qianwen.com)
```
.message-list-content-container
  → .chat-question-wrap (用户)
  → .chat-answers-card-wrap (AI → .qk-markdown)
```

更完整的 DOM 结构与修复历史见 `docs/specs/` 目录。

---

## 九、TODO 优先级

| 优先级 | 任务 |
|---|---|
| P0 | 7 平台最新页面回归 |
| P0 | vitest 测试补齐 |
| P0 | History Scraper 限流 / 稳定性 |
| P1 | 词频 / 词云（分析洞察） |
| P1 | 导出格式实测 |
| P2 | Tauri 客户端增强 |
| P3 | 云端同步 |

---

## 十、文档索引

| 文档 | 路径 |
|---|---|
| 工作区 README | `../README.md` |
| 项目交接 | `handover.md`（本文档） |
| 全平台 DOM 速查 | `specs/platform-dom-analysis.md` |
| 通义千问侧边栏 | `specs/tongyi-sidebar-analysis.md` |
| 通义用户界面 | `specs/tongyi-user-and-group.md` |
| 元宝 vs 通义对比 | `specs/yuanbao-qwen-comparison.md` |
| 架构设计 | `../log/document/architecture.md` |
| 文件说明 | `../log/document/files.md` |
| 任务进度 | `../log/document/TODO.md` |
| 拆分说明 | `../log/document/README_SPLIT.md` |
| 长期记忆 | `../log/memory/MEMORY.md` |
