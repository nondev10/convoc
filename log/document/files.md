# ThreadLink 工作区文件说明

> 更新日期：2026-07-21  
> 根目录无 `.git`；扩展历史在 `extension/.git`。

---

## 根目录

| 路径 | 说明 |
|---|---|
| `README.md` | 工作区总览与快速开始 |
| `THREADLINK_HANDOVER.md` | 项目交接技术文档（优先阅读） |
| `spec_all.txt` | 多平台规格 / DOM 摘录汇总 |
| `spec_tongyi_sidebar.txt` | 通义千问侧边栏规格摘录 |
| `spec_yuanbao&tongyi.txt` | 元宝与通义相关规格摘录 |

---

## extension/ — 浏览器扩展（核心）

| 路径 | 说明 |
|---|---|
| `manifest.json` | Chrome MV3 清单（权限、content_scripts） |
| `package.json` / `package-lock.json` | npm 依赖与脚本 |
| `tsconfig.json` | TypeScript 配置 |
| `vite.config.ts` | Vite + CRXJS 构建 |
| `icons/` | 扩展图标 16/48/128 |
| `src/` | 全部 TypeScript 源码 |
| `src/background/service-worker.ts` | Background：通信转发、Badge |
| `src/content/index.ts` | Content Script 入口、适配器注册 |
| `src/content/adapters/` | 7 平台适配器 + `base.ts` |
| `src/content/capture/` | 选择器链、流式捕获、版本追踪 |
| `src/content/storage/db.ts` | IndexedDB（idb） |
| `src/migration/history-scraper.ts` | 历史对话抓取 |
| `src/migration/exporter.ts` | JSON / Markdown / CSV 导出 |
| `src/popup/` | 扩展弹窗 UI |
| `src/shared/types.ts` | 全局类型 |
| `src/shared/constants.ts` | 平台、选择器、采集参数 |
| `dist/` | **构建产物**（Chrome 加载此目录） |
| `node_modules/` | 依赖（勿提交业务逻辑） |
| `scripts/` | 迁移 / 辅助脚本 |
| `README.md` | 扩展说明 |
| `README_SPLIT.md` | 拆分说明副本 |

---

## client/ — 桌面客户端（Tauri MVP）

| 路径 | 说明 |
|---|---|
| `package.json` | 前端依赖；`tauri` / `tauri:build` 脚本 |
| `vite.config.js` | Vite 配置 |
| `src/` | 前端：`index.html`、`main.js`、`style.css` |
| `src-tauri/` | Rust 后端 |
| `src-tauri/Cargo.toml` | Tauri 2.5 依赖 |
| `src-tauri/tauri.conf.json` | 应用配置 |
| `src-tauri/src/main.rs` | 入口 |
| `README.md` | 客户端说明 |

---

## website/ — 官网

| 路径 | 说明 |
|---|---|
| `index.html` | 主页 |
| `style.css` | 样式 |
| `README.md` | 运行说明 |

---

## yuanbao-exporter/ — 元宝独立导出工具

| 路径 | 说明 |
|---|---|
| `backend/main.py` | FastAPI 入口 |
| `backend/exporter.py` | Playwright 导出逻辑 |
| `backend/requirements.txt` | Python 依赖 |
| `frontend/` | Web UI（html/css/js） |
| `README.md` | 安装与使用 |

---

## log/ — 文档与记忆

| 路径 | 说明 |
|---|---|
| `document/architecture.md` | 架构设计 |
| `document/files.md` | 本文件 |
| `document/TODO.md` | 任务进度 |
| `document/README_SPLIT.md` | 仓库拆分说明 |
| `memory/MEMORY.md` | 长期记忆（DOM、修复史） |
| `memory/2026-07-09.md` 等 | 按日工作日志 |

---

## 构建与加载约定

1. 扩展开发：在 `extension/` 下 `npm run build`，Chrome 加载 `extension/dist/`。  
2. 不要把 `node_modules/`、`dist/` 当作源码编辑目标。  
3. `client/`、`website/`、`yuanbao-exporter/` 目前无独立 Git 历史；需要时再分别 `git init`。  
