# ThreadLink 任务与阶段进度

> 更新日期：2026-12-16

---

## 已完成

| 任务                                    | 状态          |
| ------------------------------------- | ----------- |
| Phase 1 扩展骨架（MV3 + 适配器架构 + IndexedDB） | ✅           |
| P0 平台：ChatGPT / Claude / DeepSeek     | ✅           |
| P1 平台：Gemini / Kimi / 通义千问 / 腾讯元宝     | ✅           |
| History Scraper（多平台历史抓取）              | ✅ 实现，需持续回归  |
| Exporter（JSON / Markdown / CSV）       | ✅ 实现，格式验证待补 |
| 选择器多轮修正（真实 HTML / DOM）                | ✅           |
| StreamCapture 性能优化（500ms 防抖 + 哈希轮询）   | ✅           |
| 仓库拆分为 extension / client / website    | ✅           |
| Tauri 桌面客户端骨架                         | ✅ MVP       |
| 官网静态页                                 | ✅ 基础版       |
| 诊断 ChatGPT/Claude 历史抓取 0/0            | ✅           |
| 诊断 Gemini / Kimi / 通义识别问题             | ✅           |
| Tauri 桌面端白屏修复（`--no-sandbox` 固化 `additionalBrowserArgs`） | ✅ 2026-12-16 |
| 客户端路由重复渲染修复（init 自带 App 嵌套两遍） | ✅ 2026-12-16 |
| 客户端分析洞察页（概览/平台分布/角色环形/词频 Top30/月度趋势，手写 SVG/CSS 零依赖） | ✅ 2026-12-16 |
| 客户端全文检索（标题/正文/全部 + 摘要高亮 + 防抖） | ✅ 2026-12-16 |
| 客户端 Markdown 渲染（零依赖、先转义防 XSS、列表/表格/代码块） | ✅ 2026-12-16 |
| 客户端导入报错改进（BOM/解析失败/缺 conversations/空会话） | ✅ 2026-12-16 |
| 真实大数据验证（元宝 252 会话 / 1856 消息导出 + 端到端） | ✅ 2026-12-16 |
| 客户端视图标签路由化（修复分析页点会话无响应） | ✅ 2026-12-16 |
| 发布版重新构建 + 干净产物目录（现位于 `client\release\ThreadLink-Desktop-0.1.0-win-x64\`，便携+NSIS） | ✅ 2026-12-16 |
| 分析口径可选（全部会话/仅当前筛选 + 平台）+ 数据/口径变化自动刷新 | ✅ 2026-12-16 |
| 分析页移除「消息角色占比」；会话列表日期改绝对日期（YYYY-MM-DD） | ✅ 2026-12-16 |
| 构建产物回归工作区（删 D 盘 junction，`src-tauri\target` + `.gitignore` 忽略）+ C 盘爆满复盘 | ✅ 2026-12-16 |
| UI/UX 重构：品牌 Logo SVG 重绘、客户端设计 token 统一（石墨+雾蓝）、图标重制、官网商务风重做 | ✅ 2026-12-16 |
| `D:\ThreadLink-Tools\` 职责梳理与不可复用产物隔离（待用户清空 `_trash-20261216\`，~8.2 GB） | 🔄 待用户清空 |

---

## 进行中 / 近期

| 任务 | 优先级 | 备注 |
|---|---|---|
| 7 平台最新页面回归验证 | P0 | 选择器变更后未全面回归 |
| History Scraper 稳定性与限流（429 退避） | P0 | `RATE_LIMIT_BACKOFF_BASE` 已定义 |
| 单元 / 集成测试（vitest 已配置） | P0 | 缺测试文件 |
| Markdown / CSV 导出实测 | P1 | 代码已就绪 |
| 客户端 AI 总结 / 知识图谱 / 时间线 | P2 | 分析洞察基础版已完成，深度分析待做 |
| 云端同步（CRDT op-log） | P3 | `operations` store 已预留 |

---

## 规划中

| 任务 | 说明 |
|---|---|
| 知识图谱 / 时间线 | Phase 2 分析能力 |
| 多设备同步 | Phase 2/3 |
| client / website 独立 Git 仓库 | 按需初始化，不自动首 commit |
| 文档与规格归档 | `spec_*.txt` 可逐步结构化入库 |

---

## 组件状态一览

| 组件                  | 状态   | 说明                          |
| ------------------- | ---- | --------------------------- |
| `extension/`        | 活跃开发 | 有 Git 历史，核心产品               |
| `client/`           | 可用（已发布 0.1.0）  | Tauri 2.5 + Vue3：会话/分析（口径可选、自动刷新）/全文检索/Markdown；产物在 `client\release\`、Cargo 缓存在 `src-tauri\target\`（均已被 `.gitignore` 忽略，2026-12-16） |
| `website/`          | 基础可用 | 静态展示                        |
| `yuanbao-exporter/` | 旁路工具 | 元宝批量导出，非扩展内嵌                |
| 技术文档                | 已整理  | 见 `log/document/` + 根目录交接文档 |
