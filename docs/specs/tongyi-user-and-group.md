---
title: 通义千问 — 用户界面与分组 DOM 分析
created: 2026-07-10
---

# 通义千问 — 用户界面与分组 DOM 分析

## 背景笔记

> 用户反馈：用户名被识别为分组了。
> 建议采用分段获取策略；停止获取功能仍不灵敏。

### 用户头像 DOM

```html
<div class="ml-6 mr-4 flex min-w-0 items-center gap-3 cursor-pointer pt-3" type="button"
     id="radix-:r7m:" aria-haspopup="menu" aria-expanded="false" data-state="closed">
  <img class="size-7 rounded-full" src="https://qianwen.alicdn.com/upload/..."/>
  <div class="font-600 text-primary min-w-0 flex-1 truncate text-sm"
       data-spm-anchor-id="5176.28103460.0.i1....">名不见经传</div>
</div>
```

**关键特征：**
- 容器使用 `Radix` 弹出菜单组件（`aria-haspopup="menu"`）
- 用户名为 `<div class="font-600 ... truncate text-sm">`，非特殊 class 名
- ID 含 Radix 哈希前缀（`:r7m:`），每次渲染可能变化

### 分组对话框 DOM

```html
<div class="pb-4 pl-3 pr-1.5 mobile:pr-3 " data-slot="pop-modal-anchor">
  <div class="flex h-6 items-center justify-between">
    <div class="ml-3 mr-4 flex items-center text-xs font-normal text-disabled">
      对话分组
    </div>
  </div>
  <div class="flex flex-col gap-0.5">
    <!-- 新分组按钮 -->
    <div class="hover:bg-option text-secondary group flex h-9 w-full cursor-pointer ...">
      <span data-role="icon" data-icon-type="qwpcicon-add1"></span>
      <div class="truncate text-sm font-normal text-primary ">新分组</div>
    </div>
    <!-- 已有分组 -->
    <div class="flex h-9 w-full cursor-pointer items-center gap-2 ... group hover:bg-option">
      <span data-role="icon" data-icon-type="qwpcicon-inspiration"></span>
      <div class="truncate text-sm font-normal text-primary  ">技术（已有组组名）</div>
      <button id="radix-:rvs:" aria-haspopup="menu"><span data-icon-type="qwpcicon-more"></span></button>
    </div>
  </div>
</div>
```

**关键特征：**
- 分组容器使用 `data-slot="pop-modal-anchor"` 标识
- 分组内条目 class 以 `.hover:bg-option` 开头
- 通过 `data-role="icon"` + `data-icon-type` 区分操作类型
- 新增会话列表也有类似结构但 **不含** `dialog` / `popover` 相关属性

### 误判原因

通义的"用户"区域没有明确的 `role="dialog"` 或 `id="user"` 之类的语义标识；其 HTML 结构与分组对话框高度相似（都是 `<div class="... flex ... cursor-pointer">`）。需依靠 **上下文位置** 判断：
- 用户头像位于侧边栏底部（footer），靠近 `tongyiDI-view-container`
- 分组列表位于 `sider-scrollbar` 内、分类标题下方

---

*完整 DOM 样本见原始存档 → [备份](../bak/tongyi-user-and-group.md)*
