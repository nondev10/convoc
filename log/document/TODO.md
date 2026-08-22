# ThreadLink 任务与阶段进度

> 更新日期：2026-07-21

---

## 已完成

| 任务 | 状态 |
|---|---|
| Phase 1 扩展骨架（MV3 + 适配器架构 + IndexedDB） | ✅ |
| P0 平台：ChatGPT / Claude / DeepSeek | ✅ |
| P1 平台：Gemini / Kimi / 通义千问 / 腾讯元宝 | ✅ |
| History Scraper（多平台历史抓取） | ✅ 实现，需持续回归 |
| Exporter（JSON / Markdown / CSV） | ✅ 实现，格式验证待补 |
| 选择器多轮修正（真实 HTML / DOM） | ✅ |
| StreamCapture 性能优化（500ms 防抖 + 哈希轮询） | ✅ |
| 仓库拆分为 extension / client / website | ✅ |
| Tauri 桌面客户端骨架 | ✅ MVP |
| 官网静态页 | ✅ 基础版 |
| 诊断 ChatGPT/Claude 历史抓取 0/0 | ✅ |
| 诊断 Gemini / Kimi / 通义识别问题 | ✅ |

---

## 进行中 / 近期

| 任务 | 优先级 | 备注 |
|---|---|---|
| 7 平台最新页面回归验证 | P0 | 选择器变更后未全面回归 |
| History Scraper 稳定性与限流（429 退避） | P0 | `RATE_LIMIT_BACKOFF_BASE` 已定义 |
| 单元 / 集成测试（vitest 已配置） | P0 | 缺测试文件 |
| Markdown / CSV 导出实测 | P1 | 代码已就绪 |
| 分析洞察：词频 / 词云 | P1 | Phase 2 差异化核心 |
| 客户端功能增强（导入浏览完善） | P2 | 现为 MVP 骨架 |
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

| 组件 | 状态 | 说明 |
|---|---|---|
| `extension/` | 活跃开发 | 有 Git 历史，核心产品 |
| `client/` | MVP | Tauri 2.5 骨架，功能极简 |
| `website/` | 基础可用 | 静态展示 |
| `yuanbao-exporter/` | 旁路工具 | 元宝批量导出，非扩展内嵌 |
| 技术文档 | 已整理 | 见 `log/document/` + 根目录交接文档 |
