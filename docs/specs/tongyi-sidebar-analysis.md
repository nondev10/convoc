---
title: 通义千问 — 侧边栏 DOM 特征样本
created: 2026-07-10
---

# 通义千问 — 侧边栏 DOM 特征样本

## 概述

记录通义千问（`www.qianwen.com`）PC 端侧边栏的 DOM 结构，供选择器开发参考。

---

## 1. 对话列表

### 组外对话

```
.sider-scrollbar > div[data-react-window-index="0"]   ← 顶部固定区（空间/智能体）
.sider-scrollbar > div[data-react-window-index="1"]   ← 分组对话框
.sider-scrollbar > div[data-react-window-index="2"]   ← "最近对话"标题条
.sider-scrollbar > div[data-react-window-index="3~N"] ← 对话条目（虚拟滚动）
```

**对话条目关键特征：**

| 部分 | 选择器 | 说明 |
|---|---|---|
| 容器 | `div[data-react-window-index]` | 虚拟滚动项 |
| 可拖拽 | `draggable="true"` | 所有条目 |
| 标题 | `.text-ellipsis.text-primary.text-sm.font-400` | 对话标题 |
| 更多按钮 | `button[id^="radix-"]` (group-hover 显示) | Radix 弹出菜单 |
| 组内对话 | `div[data-session-id]` | 含 `data-session-id` 属性 |
| 组内标题 | `.font-semibold` | 加粗样式 |
| 组内时间 | `.text-caption.text-xs` | 日期 + 时间 |
| 组内摘要 | `.text-caption.h-6.truncate.text-xs` | 首条预览 |

### 组内对话（分组内）

- 容器额外属性：`data-session-id="<uuid>"`
- 标题 class 含 `.font-semibold`
- 时间显示为相对日期（如"7月10日 21:18"）
- 组名标识：URL 路径含 `/group/<id>`

---

## 2. 对话内容

### 用户消息

```
.message-select-wrapper-question-* > .message-select-content-* > .chat-question-wrap
  > .message-card-wrap.question > .question-text-card
```

**关键选择器：** `.chat-question-wrap > .message-card-wrap.question > .question-text-card`

### AI 回复

```
.message-select-wrapper-answer-* > .message-select-content-* > .chat-answers-card-wrap
  > .answer-common-card > .markdown-pc-special-class > .qk-markdown
```

**关键选择器：** `.chat-answers-card-wrap > .answer-common-card > .qk-markdown`

### 注意事项

- AI 回复中可能嵌入 `video_note_list` 卡片（搜索结果推荐视频），提取时需过滤
- 思考块：`.hyc-component-reasoner__think`（元宝有，通义暂无）
- 所有 Radix 弹窗 ID 含哈希前缀（`:rXXX:`），不可硬编码
- 大量 class 使用 Tailwind 原子类，选择器应以 `data-*` 属性为主

---

*完整 DOM 样本见原始存档 → [备份](../bak/tongyi-sidebar-analysis.md)*
