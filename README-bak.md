# ThreadLink（线引）工作区

跨平台 AI 对话搜集 → 统一管理 → 分析洞察。

本仓库根目录**不是** Git 仓库；各子项目独立管理。浏览器扩展的完整 Git 历史在 `extension/` 内。

## 工作区结构

| 目录 / 文件                  | 说明                         | Git    |
| ------------------------ | -------------------------- | ------ |
| `extension/`             | Chrome MV3 浏览器扩展（核心产品）     | ✅ 独立仓库 |
| `client/`                | Tauri 2 桌面客户端（MVP 骨架）      | ❌ 未初始化 |
| `website/`               | 官网静态页                      | ❌ 未初始化 |
| `yuanbao-exporter/`      | 腾讯元宝独立导出工具（Python/FastAPI） | ❌ 未初始化 |
| `log/document/`          | 架构、TODO、目录说明等技术文档          | —      |
| `log/memory/`            | 开发日志与长期记忆                  | —      |
| `THREADLINK_HANDOVER.md` | 项目交接技术文档（优先阅读）             | —      |
| `spec_*.txt`             | 平台 DOM / 侧边栏原始规格摘录         | —      |

## 快速开始

### 浏览器扩展

```bash
cd extension
npm install
npm run dev      # Vite HMR
npm run build    # 输出到 extension/dist/
npm run lint     # tsc --noEmit
```

Chrome → `chrome://extensions/` → 开发者模式 → 加载已解压扩展 → 选择 `extension/dist/`。

### 桌面客户端

```bash
cd client
npm install
npm run tauri        # 开发
npm run tauri:build  # 打包
```

需 Node.js + Rust（`rustup`）。

### 官网

浏览器直接打开 `website/index.html`，或：

```bash
cd website
python -m http.server 8000
```

### 元宝导出器

见 `yuanbao-exporter/README.md`（Python 3.8+、Playwright）。

## 技术文档索引

| 文档 | 内容 |
|---|---|
| [THREADLINK_HANDOVER.md](./THREADLINK_HANDOVER.md) | 交接总览：结构、架构、平台、开发指南 |
| [log/document/architecture.md](./log/document/architecture.md) | 架构设计（原则、风险、数据层、同步预留） |
| [log/document/files.md](./log/document/files.md) | 工作区文件 / 目录说明 |
| [log/document/TODO.md](./log/document/TODO.md) | 任务与阶段进度 |
| [log/document/README_SPLIT.md](./log/document/README_SPLIT.md) | 仓库拆分说明 |
| [log/memory/MEMORY.md](./log/memory/MEMORY.md) | 长期记忆（DOM 细节、历史修复） |

## 支持平台（扩展）

| 优先级 | 平台 |
|---|---|
| P0 | ChatGPT、Claude、DeepSeek |
| P1 | Gemini、Kimi、通义千问、腾讯元宝 |

## 技术栈摘要

- **扩展**：TypeScript + Vite 6 + `@crxjs/vite-plugin` + `idb`（IndexedDB），Chrome Manifest V3
- **客户端**：Tauri 2.5 + Rust + Vite
- **官网**：静态 HTML/CSS
- **元宝导出器**：FastAPI + Playwright

## 设计原则（扩展）

1. 本地优先 — 默认 IndexedDB，零遥测  
2. 优雅降级 — 失败不丢已存数据  
3. 幂等写入 — 编辑/重发产生新版本  
4. Content Script 持有状态 — Background 仅协调  
5. 元数据可选 — 分析不依赖 token/model  
