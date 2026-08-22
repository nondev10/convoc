---
title: 全平台 DOM 特征样本（DeepSeek / 通义千问 / 腾讯元宝 / Kimi / ChatGPT / Claude / Gemini）
created: 2026-07-10
---

# 全平台 DOM 特征样本

## 概述

汇总 ThreadLink 支持的 7 个 AI 平台的对话页 DOM 结构，供选择器开发和维护参考。

---

## 速查表

| # | 平台 | 用户消息 | AI 回复 | 思考块 | 对话列表容器 | 排序方式 |
|---|---|---|---|---|---|---|
| 1 | **DeepSeek** | `.ds-message > .fbb737a4` | `.ds-assistant-message-main-content` | `.ds-reference-container + .ds-markdown`（兄弟节点） | `.ds-scroll-area` | 虚拟滚动索引 |
| 2 | **通义千问** | `.chat-question-wrap > .question-text-card` | `.qk-markdown` | 无 | `.sider-scrollbar` | `data-react-window-index` |
| 3 | **腾讯元宝** | `.agent-chat__bubble--human > .hyc-content-text` | `.hyc-common-markdown-style` | `.hyc-component-reasoner__think` | `.yb-recent-conv-list` | `data-conv-idx` |
| 4 | **Kimi** | `.segment-user > .user-content` | `.segment-assistant > .markdown` | 无 | `.next-sidebar-history-list__items` | — |
| 5 | **ChatGPT** | `[data-message-author-role="user"]` | `[data-message-author-role="assistant"]` | `[data-test-id="thinking-block"]` | `#thread > ol li` | `data-author` |
| 6 | **Claude** | `[data-testid="user-message"] > p` | `[data-is-streaming]` 或 `.message-response` | `.prose-pre`（包裹在回复中） | `.css-8v9e09` | — |
| 7 | **Gemini** | `<user-query>` (Web Component) | `<model-response>` (Web Component) | `.llm-thinking` | `.search-window-container` | — |

---

## 1. DeepSeek (chat.deepseek.com)

### 对话列表

```
.ds-scroll-area
  └── .ds-virtual-list
      └── [data-virtual-list-item-key]  ← 每条对话
          ├── .ds-message  ← 用户/AI/思考块（同容器，靠内部结构区分）
          └── .ds-flex  ← 操作按钮区（编辑、复制等）
```

**关键选择器：**
- 对话列表：`.ds-scroll-area > div._3098d02`
- 日期分组标题：`.ds-typography`
- 对话条目：`a._546d736[href^="/a/chat/s/"]`
- 用户消息：`.ds-message > .fbb737a4`
- AI 回复：`.ds-assistant-message-main-content`
- 思考块：`.ds-message` 的兄弟 `.ds-markdown`（不在主内容区内）

### 注意事项
- class 名使用 hash 编码（如 `_77cdc67`），每次可能变化
- 优先使用 `data-*` 属性和稳定的语义 class

---

## 2. 通义千问 (www.qianwen.com)

详见 → [tongyi-sidebar-analysis.md](./tongyi-sidebar-analysis.md)
         [yuanbao-qwen-comparison.md](./yuanbao-qwen-comparison.md)

---

## 3. 腾讯元宝 (yuanbao.tencent.com)

详见 → [yuanbao-qwen-comparison.md](./yuanbao-qwen-comparison.md)

---

## 4. Kimi (www.kimi.com)

### 对话列表

```
.next-sidebar-section__content > .next-sidebar-collapse
  └── .next-sidebar-history-list
      └── ul.next-sidebar-history-list__items
          └── li.next-sidebar-history-item
              └── a.next-sidebar-history-item__link > span.next-sidebar-history-item__title
```

**关键选择器：**
- 列表容器：`section[aria-labelledby*="history-section-title"]`
- 条目链接：`a[class*="next-sidebar-history-item__link"]`
- 条目标题：`span.next-sidebar-history-item__title`
- 当前选中：`.is-active`

### 对话内容

| 角色 | 选择器 |
|---|---|
| 用户 | `.segment-content-box > .user-content` |
| AI | `.segment-assistant > .segment-content-box > .markdown-container > .markdown` |

### 注意事项
- Vue.js 框架，大量 `data-v-*` 属性
- class 名含业务前缀 `next-*`
- Kimi 的侧边栏在移动端有不同布局

---

## 5. ChatGPT (chatgpt.com)

### 对话列表

```
ol.css-1wocskz > li.css-ky7f1k
  └── [data-author="user"] or [data-author="assistant"]
      ├── [class*="conversation-turn-"]
      │   ├── [data-message-author-role="user"]
      │   └── [data-message-author-role="assistant"]
      │       └── .markdown > p:first-child
```

**关键选择器：**
- 列表容器：`ol.css-1wocskz`
- 条目（按对话轮次分组）：`[data-author="user"]`
- 单条消息：`li[role="article"]`
- 用户消息：`[data-message-author-role="user"]`
- AI 消息：`[data-message-author-role="assistant"]`
- AI 思考块：`[data-test-id="thinking-block"]`
- Markdown 正文：`.markdown > p`

### 注意事项
- 旧版 UI 使用 `div[data-testid="conversation-turn-N"]`
- 思考块可能单独渲染为 `.css-1xvnn88`
- 图片消息用 `<img src>` 而非文本

---

## 6. Claude (claude.ai)

### 对话列表

```
ul.css-8v9e09 > li
  └── [data-is-streaming] or [data-test-id="message-response"]
```

**关键选择器：**
- 列表容器：`ul.css-8v9e09`
- 用户消息：`[data-testid="user-message"] > p`
- AI 回复：`.message-response`
- 流式消息标记：`[data-is-streaming]`
- AI 思考块：`.prose-pre`（包裹在回复中）

### 注意事项
- 新版 UI（2025）使用 CSS Modules class 名，可能变化
- 文件附件通过 `.image-inline` 内联显示
- 代码块有独立的 `pre > code` 结构

---

## 7. Gemini (gemini.google.com)

### 对话列表（/search 页面）

```
.search-window-container
  └── .recent-conversations-container
      └── .conversation-container (ng-star-inserted)
          ├── .title.gds-body-l          ← 对话标题
          └── .date.gds-body-m           ← 时间
```

**关键选择器：**
- 列表容器：`div[role="listbox"][aria-labelledby*="conversations-heading"]`
- 对话条目：`[jslog*="generic_click"]`
- 标题：`.title.gds-body-l`
- 时间：`.date.gds-body-m`

### 对话内容

| 角色 | 选择器 | 说明 |
|---|---|---|
| 用户 | `user-query > .query-text-line` | Angular Web Component |
| AI | `model-response > response-container > .presented-response-container` | |
| Markdown | `.markdown.markdown-main-panel > *` | 嵌套在 `message-content` 内 |
| 思考块 | `.llm-thinking .prosemirror-editable-wrapper` | Gemini Advanced 特有 |

### 注意事项
- 基于 Angular，大量 `_ngcontent-ng-*` 属性
- `gds-body-l` 是 Google Design System 的 Typography class
- Web Components: `<user-query>`, `<model-response>`, `<message-content>`
- Dark Research 面板有额外 DOM 结构

---

*完整原始 DOM 样本见 → [备份](../bak/platform-dom-analysis.md)*
