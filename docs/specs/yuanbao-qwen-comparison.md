---
title: 腾讯元宝 × 通义千问 — DOM 对比分析
created: 2026-07-10
---

# 腾讯元宝 × 通义千问 — DOM 对比分析

## 概述

对比腾讯元宝和通义千问两个平台的 DOM 结构差异，辅助 ThreadLink 扩展选择器开发。

---

## 通义千问 (www.qianwen.com)

### 对话列表

```
.sider-scrollbar
  ├── [data-react-window-index="0"]  ← 空间/智能体（固定）
  ├── [data-react-window-index="1"]  ← 分组对话框
  ├── [data-react-window-index="2"]  ← "最近对话"标题
  └── [data-react-window-index="3~N"] ← 对话条目（虚拟滚动）
```

| 元素 | 选择器 | 说明 |
|---|---|---|
| 容器 | `.sider-scrollbar` | React Window 虚拟滚动 |
| 组外条目 | `div[data-react-window-index]` + `.text-ellipsis` | 对话标题 |
| 组内条目 | `div[data-session-id]` | 带 session UUID |
| 用户消息 | `.chat-question-wrap > .message-card-wrap.question > .question-text-card` | |
| AI 回复 | `.chat-answers-card-wrap > .answer-common-card > .qk-markdown` | |

### 注意
- AI 回复含 `video_note_list` 搜索结果卡片，需过滤
- 大量 Tailwind 原子类，选择器应以 `data-*` 为主

---

## 腾讯元宝 (yuanbao.tencent.com)

### 对话列表

```
.yb-recent-conv-list                    ← 组外聊天列表
  ├── .yb-recent-conv-list__split       ← "聊天"分隔
  └── .yb-recent-conv-list__item        ← 每条对话
      ├── [data-item-id]                ← 对话 UUID
      ├── [data-item-name]              ← 对话标题
      └── .yb-recent-conv-list__dropdown-trigger

.yb-project-chat-list                   ← 项目内对话列表
  └── .yb-project-chat-item__container
      ├── .yb-project-chat-item-header
      │   ├── .yb-project-chat-item-title   ← 标题
      │   └── .yb-project-chat-item-time    ← 时间
      └── .yb-project-chat-item-content     ← 内容摘要
```

| 元素 | 选择器 | 说明 |
|---|---|---|
| 列表容器 | `.yb-recent-conv-list` | 扁平列表 |
| 对话条目 | `.yb-recent-conv-list__item` | |
| 对话 UUID | `[data-item-id]` | 唯一标识 |
| 对话标题 | `[data-item-name]` | |
| 加载更多 | `.yb-recent-conv-list__load-more` | 分页 |

### 对话内容

| 角色 | 选择器 | 说明 |
|---|---|---|
| 用户 | `.agent-chat__bubble--human > .agent-chat__conv--human__text-wrap--collapsed > .hyc-content-text` | |
| AI | `.agent-chat__bubble--ai > .agent-chat__conv--ai__speech-show > .hyc-component-reasoner` | |
| 思考块 | `.hyc-component-reasoner__think` | 深度思考展开内容 |
| 排序 | `data-conv-idx` | 按序号排序 |
| 说话人 | `data-conv-speaker="human"` | 区分角色 |

---

## 关键差异

| 维度 | 通义千问 | 腾讯元宝 |
|---|---|---|
| 列表布局 | React Window 虚拟滚动 | 普通 DOM 列表 |
| 条目标识 | `data-react-window-index` | `data-item-id` |
| 对话 UUID | `data-session-id`（组内） | `data-item-id`（全局） |
| 角色区分 | 不同 class 名 | `data-conv-speaker` |
| 思考块 | 无 | `.hyc-component-reasoner__think` |
| 加载更多 | 无（无限滚动） | `.yb-recent-conv-list__load-more` |

---

*完整 DOM 样本见原始存档 → [备份](../bak/yuanbao-qwen-comparison.md)*
