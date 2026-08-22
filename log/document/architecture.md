# ThreadLink — 架构设计文档

> **ThreadLink（线引）**：跨平台 AI 对话搜集 → 统一管理 → 分析洞察  
> 文档版本：v1.1 | 更新日期：2026-07-21

---

## 一、设计原则

1. **本地优先** — 数据默认存 IndexedDB，零遥测，零上传
2. **优雅降级** — 任何环节失败都不丢失已存数据，静默降级而非崩溃
3. **幂等写入** — 编辑/重发/分支产生新版本，永不覆盖历史
4. **Content Script 持有状态** — 数据写入在 Content Script 完成，Background 仅做协调
5. **元数据可选** — 核心功能不依赖 token/model 等不可靠字段

---

## 二、工作区与产品边界

```
threadlink/                          ← 工作区根（无 .git）
├── extension/                       ← Chrome MV3 扩展（核心，有独立 Git）
├── client/                          ← Tauri 2 桌面客户端（MVP）
├── website/                         ← 官网静态页
├── yuanbao-exporter/                ← 元宝独立导出工具（Python）
├── log/document/                    ← 技术文档（含本文）
├── log/memory/                      ← 开发记忆与日日志
└── THREADLINK_HANDOVER.md           ← 交接技术文档
```

| 组件 | 职责 | 技术栈 |
|---|---|---|
| **extension** | 实时采集、历史抓取、本地存储、导出 | TS + Vite 6 + CRXJS + idb |
| **client** | 导入扩展 JSON、浏览会话（骨架） | Tauri 2.5 + Rust + Vite |
| **website** | 产品介绍与路线展示 | 静态 HTML/CSS |
| **yuanbao-exporter** | 元宝扫码登录 + 批量导出（旁路工具） | FastAPI + Playwright |

---

## 三、扩展整体架构

```
┌─────────────────────────────────────────────────────────────────┐
│                       Browser Extension (MV3)                     │
│                                                                   │
│  ┌─────────────────────┐  ┌──────────────────────────────────┐  │
│  │  Background SW       │  │       Content Scripts             │  │
│  │  (轻量协调，可休眠)   │  │       (常驻页面，持有状态)         │  │
│  │                      │  │                                   │  │
│  │  • 跨标签页通信       │  │  ┌─────────────────────────────┐ │  │
│  │  • Badge 角标更新     │  │  │   Platform Adapter Layer     │ │  │
│  │  • 云端同步调度       │  │  │   (7 平台适配器)              │ │  │
│  │  • 定时任务触发       │  │  │   ┌─────────────────────┐   │ │  │
│  │  ✗ 不负责数据写入     │  │  │   │ Selector Fallback    │   │ │  │
│  └─────────────────────┘  │  │   │   Chain (语义锚点)    │   │ │  │
│           ▲                │  │   └─────────────────────┘   │ │  │
│           │ chrome.runtime │  │   ┌─────────────────────┐   │ │  │
│           │ .sendMessage   │  │   │ Stream Capture       │   │ │  │
│           ▼                │  │   │  (防抖 500ms + 差分) │   │ │  │
│  ┌─────────────────────┐  │  │   │  requestIdleCallback │   │ │  │
│  │  IndexedDB           │◄─┤  │   └─────────────────────┘   │ │  │
│  │  (Content Script     │  │  │   ┌─────────────────────┐   │ │  │
│  │   直接写入)          │  │  │   │ Version Tracker      │   │ │  │
│  └─────────────────────┘  │  │   │  (编辑/重发/分支)     │   │ │  │
│                            │  │   └─────────────────────┘   │ │  │
│                            │  └─────────────────────────────┘ │  │
│                            │                                   │  │
│                            │  ┌─────────────────────────────┐ │  │
│                            │  │   IndexedDB Writer           │ │  │
│                            │  │   (Content Script 内直接操作) │ │  │
│                            │  └─────────────────────────────┘ │  │
│                            └──────────────────────────────────┘  │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │              Backup & Migration Layer                        │ │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │ │
│  │  │ History      │  │ Export       │  │ 平台原生导入      │  │ │
│  │  │ Scraper      │  │ JSON/MD/CSV  │  │ (按需演进)        │  │ │
│  │  │ (滚动全量)    │  │              │  │                  │  │ │
│  │  └──────────────┘  └──────────────┘  └──────────────────┘  │ │
│  └─────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
         │ (Phase 2, 可选)
         ▼
┌───────────────────────┐
│   Cloud Sync Layer     │
│   • CRDT 增量同步      │
│   • last_updated_at    │
│   • 操作日志 (op-log)  │
│   ✗ 不全量同步         │
└───────────────────────┘
```

### 数据流（实时采集）

```
AI 平台 DOM
  → MutationObserver (childList)
  → debounce(500ms)
  → requestIdleCallback
  → Adapter.extractAllMessages()
  → StreamCapture.diffSnapshot
  → VersionTracker.track (contentHash)
  → IndexedDB upsert
```

---

## 四、五大风险应对方案

### 风险 1：DOM 变更的「版本雪崩」

**策略：语义锚点 + 选择器回退链 + 静默降级**

```typescript
const USER_MESSAGE_SELECTORS: SelectorEntry[] = [
  // Layer 1: 语义锚点（最稳定）
  { type: 'semantic', selector: '[data-message-author-role="user"]' },
  // Layer 2: 结构化 class（较稳定）
  { type: 'class', selector: '[class*="user-message"]' },
  // Layer 3: 兜底启发式
  { type: 'fallback', matcher: (el) => heuristicUserMessageMatch(el) },
];
```

1. 按层级依次尝试，命中即返回  
2. 全部失败 → `onSelectorDegraded`  
3. 静默降级：停实时捕获，保留已存数据，Badge 警告  
4. 选择器失效仅记本地日志  

### 风险 2：MutationObserver 流式输出性能风暴

**策略：防抖 + 差分快照 + requestIdleCallback + 内容哈希轮询**

- `DEBOUNCE_DELAY = 500ms`（见 `shared/constants.ts`）
- 去掉高频 `characterData` 监听，改用轮询检测内容哈希
- 差分：只处理新增 / 变更消息，不全量重写
- IndexedDB 使用 `put`（upsert）保证幂等

### 风险 3：Token / 元数据不可靠

**策略：core vs optional_enhanced**

- 分析功能**仅依赖 core**（`messageIndex`、`capturedAt` 等）
- `model` / `tokens` / `finishReason` 为可选增强字段
- 所有分析代码对 `null` 做防御

### 风险 4：编辑 / 重发幂等性

**策略：树状消息 + contentHash + 版本追踪**

- `parentMessageId` 构建对话树  
- `contentHash = SHA-256(content)` 检测变更  
- hash 不变 → skip；变化 → 新 version，旧版 `isLatest = false`  

### 风险 5：Service Worker 被 Suspended

**策略：写入下沉到 Content Script**

| 职责 | Background | Content Script |
|---|---|---|
| DOM 观察 & 解析 | ✗ | ✓ |
| IndexedDB 写入 | ✗ | ✓ |
| Badge / 跨标签通信 | ✓ | — |
| 云端同步调度（预留） | ✓ | — |
| Popup 交互转发 | ✓ | 执行业务 |

---

## 五、Backup & Migration Layer

### 5.1 History Scraper

1. 检测侧边栏 / 历史列表入口  
2. 模拟滚动加载直到无新内容  
3. 逐个打开对话抓取消息（部分平台支持 API / 模拟点击）  
4. Badge 进度；支持停止；断点续抓按平台演进  
5. 限流：对话间隔 + 退避策略（429 检测仍待完善）  

### 5.2 Export

| 格式 | 用途 |
|---|---|
| JSON | 完整结构化备份（含版本树） |
| Markdown | 人类可读 |
| CSV | 扁平分析表 |

### 5.3 Import

历史上曾提供 DeepSeek / 通用平台导入模块；当前以 History Scraper + 导出为主路径，原生导入能力按需恢复。DeepSeek 在 Popup 中会提示优先使用官方原生导出。

---

## 六、云端同步（Phase 2 预留）

**原则：增量同步，不全量推**

同步单元为 Operation（`CREATE_CONVERSATION` / `APPEND_MESSAGE` / `EDIT_MESSAGE` / `UPDATE_TAGS` / soft `DELETE`）。

冲突：last-write-wins + 操作日志回放；消息多版本并行不冲突；删除 soft delete + 恢复窗口。

IndexedDB 已预留 `operations` store。

---

## 七、扩展源码结构

```
extension/
├── manifest.json
├── package.json
├── tsconfig.json
├── vite.config.ts
├── icons/
├── src/
│   ├── background/
│   │   └── service-worker.ts
│   ├── content/
│   │   ├── index.ts                 # Content Script 入口
│   │   ├── adapters/
│   │   │   ├── base.ts
│   │   │   ├── chatgpt.ts
│   │   │   ├── claude.ts
│   │   │   ├── deepseek.ts
│   │   │   ├── gemini.ts
│   │   │   ├── kimi.ts
│   │   │   ├── qwen.ts
│   │   │   └── yuanbao.ts
│   │   ├── capture/
│   │   │   ├── selector-chain.ts
│   │   │   ├── stream-capture.ts
│   │   │   └── version-tracker.ts
│   │   └── storage/
│   │       └── db.ts
│   ├── migration/
│   │   ├── history-scraper.ts
│   │   └── exporter.ts
│   ├── popup/
│   │   ├── index.html
│   │   ├── popup.ts
│   │   └── popup.css
│   └── shared/
│       ├── types.ts
│       └── constants.ts
└── dist/                            # 构建产物（加载扩展用此目录）
```

---

## 八、Phase 1 支持平台

| 平台 | 主域名 | 优先级 | 备注 |
|---|---|---|---|
| ChatGPT | chatgpt.com / chat.openai.com | P0 | 语义锚点较稳定 |
| Claude | claude.ai | P0 | `role=main`，助手用 `data-is-streaming` |
| DeepSeek | chat.deepseek.com | P0 | CSS Modules hash class，需语义 + 结构兜底 |
| Gemini | gemini.google.com | P1 | Angular 自定义元素，SPA 时序敏感 |
| Kimi | www.kimi.com / kimi.moonshot.cn | P1 | Vue，`data-v-*` |
| 通义千问 | www.qianwen.com 等 | P1 | 多域名；模拟点击打开历史 |
| 腾讯元宝 | yuanbao.tencent.com | P1 | 列表可走 API；另有独立 `yuanbao-exporter` |

---

## 九、相关文档

- 交接总览：[THREADLINK_HANDOVER.md](../../THREADLINK_HANDOVER.md)
- 目录说明：[files.md](./files.md)
- 任务列表：[TODO.md](./TODO.md)
- 长期记忆：[../memory/MEMORY.md](../memory/MEMORY.md)
