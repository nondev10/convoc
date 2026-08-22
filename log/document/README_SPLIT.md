# 仓库拆分说明

> 更新日期：2026-07-21

本工作区已重组：原浏览器扩展项目（含完整 Git 历史）位于 `extension/`。  
**工作区根目录不是 Git 仓库**；扩展相关操作请在 `extension/` 内进行。

## 当前布局

| 路径 | 内容 | Git |
|---|---|---|
| `extension/` | 原扩展仓库（含 `.git` 与历史） | 独立 |
| `client/` | Tauri 桌面客户端 | 未初始化 |
| `website/` | 官网静态页 | 未初始化 |
| `yuanbao-exporter/` | 元宝独立导出工具 | 未初始化 |
| `log/` | 技术文档与开发记忆 | — |
| 根目录其它文件 | README、交接文档、规格摘录 | — |

## 开发约定

1. 扩展：`cd extension` 后执行 `git status` / `npm run build` 等。  
2. `client/`、`website/`、`yuanbao-exporter/` 默认不提交到扩展仓库。  
3. 若需为 client / website 单独建库：可 `git init`，且按约定可不创建首 commit，直至明确要求。  
4. 扩展远程推送、分支重命名等需单独说明后再操作。  

## 副本位置

`extension/README_SPLIT.md` 为历史拆分说明副本；**以本文件与根目录 `README.md` 为准**。
