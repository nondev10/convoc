# SCP/1 JSON 标准（规范表示）

本文件定义 SCP 逻辑模型与 JSON 交换格式，版本 `SCP/1`。它是 `.conv` 二进制格式的**唯一规范源**：任何 `.conv` 解码后必须能无损还原为本文定义的 JSON 结构，反之亦然。

## 1. 顶层结构

```json
{
  "protocol": "SCP/1",
  "capabilities": ["core", "branches", "citations", "tool_calls", "attachments"],
  "exportedAt": "2026-12-18T06:00:00.000Z",
  "appVersion": "0.1.0",
  "conversations": [
    {
      "conversation": { "id": "...", "platform": "yuanbao", "...": "..." },
      "messages": [ { "id": "...", "content": "...", "...": "..." } ]
    }
  ]
}
```

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `protocol` | string | 是（新写出） | 固定 `SCP/1`。主版本变更表示破坏性变更；读取器遇到不支持的主版本必须报错，不得截断或猜测。 |
| `capabilities` | string[] | 否 | 写出端声明本档案实际用到的可选能力，见 §7。缺席视为仅 `core`。 |
| `exportedAt` | string | 是 | RFC 3339 UTC 时间戳，带 `Z`。 |
| `appVersion` | string | 否 | 写出端应用版本，仅供诊断，不参与语义。 |
| `conversations` | array | 是 | 会话数组，可为空数组。 |
| `x.<vendor>` | any | 否 | 厂商扩展命名空间，见 §8。 |

**历史兼容**：Convoc 0.1.0 与 ThreadLink 导出使用 `version: "1.0"` 与 `convocVersion` / `threadLinkVersion`，或 `format: "CONV/1"`，均缺少 `protocol`。读取器必须把缺少 `protocol` 且含 `conversations` 的对象视为 `SCP/1`；新写出文件应包含 `protocol` 与 `capabilities`，可同时保留 `version` / `convocVersion` 供旧端读取。

## 2. 会话对象 `conversation`

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 会话 ID，不透明字符串；建议 ≤128 字符，仅含 `[A-Za-z0-9_-]`。 |
| `platform` | string | 是 | 来源平台。已知值见 §9.4；未知值按字符串透传，不得丢弃。 |
| `title` | string | 是 | 会话标题，可为空字符串。 |
| `url` | string | 是 | 原始对话 URL，可为 `""`。 |
| `createdAt` | string | 是 | RFC 3339 UTC。 |
| `updatedAt` | string | 是 | RFC 3339 UTC。 |
| `messageCount` | number | 是 | 消息数缓存值（非负整数）。与 `messages.length` 不一致时以 `messages` 为准。 |
| `tags` | string[] | 是 | 用户标签，可为 `[]`。 |
| `analysis` | object \| null | 是 | 分析结果；未分析为 `null`。结构见 §2.1。 |
| `urn` | string | 否 | 稳定会话寻址，格式 `urn:scp:<platform>:<id>`。缺省时由读取器按规则推导。 |

### 2.1 分析结果 `analysis`

```json
{
  "analyzedAt": "2026-12-18T06:00:00.000Z",
  "wordFrequency": [{ "word": "部署", "count": 12, "role": "all" }],
  "keywords": ["部署", "回滚"],
  "summary": null,
  "knowledgeGraph": { "nodes": [], "edges": [] },
  "timeline": []
}
```

`analyzedAt` 必需；其余字段可选，缺席等同于未计算。分析结果属于派生数据，可安全重建，不参与消息完整性校验。

## 3. 消息对象 `message`

消息构成**有向树**，不是线性列表。编辑、重新生成、分支通过 `parentMessageId` 与 `previousVersionId` 表达，禁止复制祖先上下文。这一结构是 SCP 区别于"线性聊天记录导出"的核心。

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 消息 ID，会话内唯一；建议全局唯一（UUIDv7 / ULID）。 |
| `conversationId` | string | 是 | 所属会话 ID，必须等于外层 `conversation.id`。 |
| `role` | string | 是 | `user` \| `assistant` \| `system` \| `tool`（`tool` 为扩展预留）。 |
| `parentMessageId` | string \| null | 是 | 父消息 ID；`null` 表示对话起始消息。 |
| `version` | number | 是 | 同一位置的版本号，从 1 起递增。 |
| `isLatest` | boolean | 是 | 是否为当前活跃版本。UI 默认只展示 `isLatest === true`。 |
| `previousVersionId` | string \| null | 是 | 上一版本的消息 ID；`null` 表示无历史版本。 |
| `content` | string | 是 | 消息正文，可为 `""`。纯文本或 Markdown 原样保存，不做转义。 |
| `contentHash` | string | 是 | 正文 SHA-256 小写十六进制，算法见 §5.2；同时充当正文 CID。 |
| `urn` | string | 否 | 稳定消息寻址，格式 `urn:scp:<platform>:<conversationId>/m/<id>`。 |
| `capturedAt` | string | 是 | 本地捕获时间，RFC 3339 UTC。 |
| `platformTimestamp` | string \| null | 是 | 平台原始时间；不可得时为 `null`。 |
| `metadata` | object | 是 | 元数据，见 §4。 |
| `attachments` | Attachment[] | 否 | 多模态附件，见 §9.1。 |
| `toolCalls` | ToolCall[] | 否 | 工具调用记录，见 §9.2。 |
| `citations` | Citation[] | 否 | 引用来源，见 §9.3。 |

### 3.1 稳定寻址与内容寻址

- **URN**（统一资源名）：定位一条"逻辑消息"或"某个会话"，与它在哪个文件里无关。跨档案引用、复盘、审计使用 URN。
- **CID**（内容寻址）：`sha256:<contentHash>` 定位一段正文，`Attachment.sha256` 定位一个附件。同一正文在版本树中出现多个版本时，物理层只需存一份。
- 消息 URN 与 CID 正交：编辑产生新 URN（新 `id`），若正文未变则 CID 相同；复制同一条消息到另一档案则 URN 相同、CID 也相同。

## 4. 元数据分级 `metadata`

沿用「可靠 / 不可靠」分级，分析代码必须对增强层做 null 防御。

| 字段 | 类型 | 必需 | 层级 | 说明 |
|---|---|---|---|---|
| `messageIndex` | number | 是 | core | 对话内序号，非负整数。 |
| `capturedAt` | string | 是 | core | 与消息顶层 `capturedAt` 一致。 |
| `model` | string \| null | 否 | enhanced | 模型标识；抓不到为 `null` 或缺席。 |
| `tokens` | `{ prompt?: number \| null; completion?: number \| null } \| null` | 否 | enhanced | Token 用量；不可得为 `null`。 |
| `finishReason` | string \| null | 否 | enhanced | 生成结束原因，如 `stop` / `length`。 |

## 5. 规范化规则

1. **换行**：`contentHash` 计算前把 `content` 中的 `\r\n` 与 `\r` 统一为 `\n`（LF）；`content` 本身原样保存，不改写。
2. **哈希**：`contentHash = lowercase_hex(SHA-256(UTF8(normalizeEOL(content))))`。空正文为 `SHA-256("")` = `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`。
3. **时间**：所有时间字段使用 RFC 3339 UTC（`YYYY-MM-DDTHH:mm:ss[.sss]Z`）。读入非 UTC 偏移时转换为 UTC 后再处理；无法解析时保留原字符串并标记校验警告，不静默丢弃。
4. **字段顺序**：JSON 对象字段顺序无语义，消费者不得依赖键顺序；`.conv` 编码与解码可重排字段，但所有字段与值必须完整保留。判断无损往返时按键排序后做深比较。
5. **未知字段**：读取器必须保留未知字段（往返转换时不丢），或显式记录忽略；不得因未知字段报错。此规则保障前向兼容。
6. **字符串编码**：UTF-8；不合法代理对按 U+FFFD 替换并警告。

## 6. 时间与幂等：合并语义

SCP 档案被设计为可持续追加的日志，而非一次性快照：

1. **追加（append）**：新会话用新 `conversation.id`，新消息用新 `message.id`、`parentMessageId` 指向已有消息；直接追加到档案末尾，不重写旧帧。
2. **幂等键**：`(conversationId, messageId)`。同一键重复出现时以**最后一次**为准（后写覆盖）；URN 相同但 CID 不同的消息视为编辑/重生成的新版本，必须分配新 `id` 并通过 `previousVersionId` 链接，不得原地覆盖历史版本。
3. **版本活跃位**：把旧版 `isLatest` 改为 `false` 通过追加骨架补丁表达，不修改旧帧。
4. **并发合并**：两个档案合并时按上述规则顺序回放各自帧流；`capturedAt` 仅用于展示与排序提示，不作为冲突裁决依据（避免设备时钟漂移导致数据丢失）。实现方可在 `x.<vendor>` 中定义额外冲突策略，但不得改变核心幂等键。

## 7. 能力声明 `capabilities`

采用与 MCP 一致的能力协商思路：核心（`core`）永远必需，其余能力由写出端显式声明，读取器据此决定处理策略。

| 能力名 | 含义 | 不支持时的处理 |
|---|---|---|
| `core` | 会话、消息、树关系、正文与哈希 | 必须支持，否则拒绝 |
| `branches` | 多版本 / 分支（`version`、`previousVersionId`、`isLatest=false`） | 仅展示 `isLatest=true` 分支，提示降级 |
| `attachments` | 多模态附件与 BLOB | 保留字段但不显示附件内容，提示降级 |
| `tool_calls` | 工具调用记录 | 保留字段，不渲染工具面板 |
| `citations` | 引用来源 | 保留字段，不渲染引用列表 |
| `streaming` | 含 DELTA 增量帧，可流式追加 | 完整回放帧流即可读取 |
| `analysis` | 派生分析结果 | 忽略分析，不影响正文 |
| `urn` | 携带显式 URN | 按 §3.1 规则推导 |
| `encryption` | 含 ENC 加密帧 | 无口令时明确报错，不得输出残缺数据 |
| `signature` | 含 SIG 来源签名帧 | 跳过验签并显式提示"未验证来源" |

写出端只列实际用到的能力；读取器遇到自己不认识的能力名应忽略该声明（不报错），但遇到不支持的**必需**能力（如 `encryption` 且无法解密）必须明确拒绝。

## 8. 扩展字段命名空间

- 任何厂商/项目自定义字段必须使用 `x.<vendor>.<name>` 形式，例如 `x.convoc.analysisScore`、`x.mytool.cursor`。
- 顶层、会话、消息、附件、工具调用、引用各层均可携带 `x.*`。
- 读取器在 JSON ↔ `.conv` 往返转换时必须原样保留所有 `x.*`（包括自己不认识的），不得因扩展字段报错或丢弃。
- 新增标准字段走主版本内兼容演进（提高文档修订号或 `appVersion`），不占用 `x.*` 命名空间。

## 9. 扩展实体与平台枚举

### 9.1 `Attachment`

```json
{
  "id": "att-01",
  "kind": "image",
  "mimeType": "image/png",
  "name": "chart.png",
  "size": 20480,
  "sha256": "<小写十六进制>",
  "uri": "blob:<sha256>",
  "dataUrl": null
}
```

`id`、`kind`、`sha256` 必需；`kind` 取 `image` \| `audio` \| `file` \| `video`。`uri` 指向 `.conv` 的 BLOB 帧（见二进制标准 §4.5），`dataUrl` 仅用于 JSON 独立携带小附件；两者同时存在时以 `uri` 优先。

### 9.2 `ToolCall`

```json
{
  "id": "tc-01",
  "name": "web_search",
  "arguments": { "query": "..." },
  "result": null,
  "status": "ok",
  "startedAt": "2026-12-18T06:00:00.000Z",
  "finishedAt": "2026-12-18T06:00:02.000Z"
}
```

`id`、`name`、`arguments`、`status` 必需；`status` 取 `pending` \| `ok` \| `error` \| `cancelled`。`arguments` 与 `result` 为任意 JSON 值。

### 9.3 `Citation`

```json
{
  "id": "cit-01",
  "title": "示例文档",
  "url": "https://example.com/doc",
  "snippet": "引用片段",
  "index": 1
}
```

`id`、`title`、`index` 必需；`url`、`snippet` 可选。引用可额外携带 `targetUrn` 指向本档案或外部档案中的某条消息，实现"对话内互引"。

### 9.4 已知 `platform` 值

`chatgpt`、`claude`、`gemini`、`deepseek`、`kimi`、`qwen`、`yuanbao`。新增平台不需要改标准主版本。

## 10. 上下文投影（面向 AI 消费）

SCP 档案是完整事实源；喂给模型时允许生成**投影视图**，原文不丢失：

| 参数 | 语义 |
|---|---|
| `branch` | 默认仅 `isLatest === true` 的主分支；也可指定祖先路径回溯分支谱系 |
| `tokenBudget` | 按 token 上限从新到旧裁剪，保证不切断单条消息 |
| `since` / `until` | 按 `capturedAt` 时间窗裁剪 |
| `include` | 可选包含 `toolCalls`、`citations`、`attachments` 元数据、`analysis` |
| `format` | 纯文本 / Markdown / SCP 子集 JSON |

投影结果不是合法完整档案，不得回写覆盖原文件；需要持久化时按 §6 追加新消息。

## 11. 版本化与校验

- `protocol` 主版本递增只用于破坏性变更；新增可选字段、能力、扩展实体属于兼容演进。
- 读取器校验顺序：① 顶层结构 → ② 每条会话 `conversation.id` 与 `messages[].conversationId` 一致 → ③ `message.id` 会话内唯一 → ④ `parentMessageId` / `previousVersionId` 引用存在或为 `null` → ⑤ `contentHash` 比对。
- 校验失败分为 `error`（结构非法，拒绝导入）与 `warning`（哈希不符、未知平台、时间格式异常，提示但允许导入并保留原始数据）。
- 无损导出通道：SCP/1 JSON 与 `.conv` 互转不丢任何标准字段与 `x.*` 扩展字段。
