# CONV/1 JSON 标准

本文件定义 CONV 逻辑模型与 JSON 交换格式，版本 `CONV/1`。它是 `.conv` 二进制格式的规范源：任何 `.conv` 解码后必须能无损还原为本文定义的 JSON 结构，反之亦然。

## 1. 顶层结构

```json
{
  "format": "CONV/1",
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
| `format` | string | 是 | 固定 `CONV/1`。主版本变更表示破坏性变更；读取器遇到不支持的主版本必须报错，不得截断或猜测。 |
| `exportedAt` | string | 是 | RFC 3339 UTC 时间戳，带 `Z`。 |
| `appVersion` | string | 否 | 写出端应用版本，仅供诊断，不参与语义。 |
| `conversations` | array | 是 | 会话数组，可为空数组。 |

**旧版兼容**：Convoc 0.1.0 及 ThreadLink 历史导出使用 `version: "1.0"` 与 `convocVersion` / `threadLinkVersion` 且缺少 `format`。读取器必须把缺少 `format` 且含 `conversations` 的对象视为 `CONV/1`。新写出文件应包含 `format`，可同时保留 `version` 与 `convocVersion` 供旧端读取。

## 2. 会话对象 `conversation`

| 字段 | 类型 | 必需 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 会话 ID，不透明字符串；建议 ≤128 字符，仅含 `[A-Za-z0-9_-]`。 |
| `platform` | string | 是 | 来源平台。已知值见 §6；未知值按字符串透传，不得丢弃。 |
| `title` | string | 是 | 会话标题，可为空字符串。 |
| `url` | string | 是 | 原始对话 URL，可为 `""`。 |
| `createdAt` | string | 是 | RFC 3339 UTC。 |
| `updatedAt` | string | 是 | RFC 3339 UTC。 |
| `messageCount` | number | 是 | 消息数缓存值（非负整数）。与 `messages.length` 不一致时以 `messages` 为准。 |
| `tags` | string[] | 是 | 用户标签，可为 `[]`。 |
| `analysis` | object \| null | 是 | 分析结果；未分析为 `null`。结构见 §2.1。 |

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

消息构成**有向树**，不是线性列表。编辑、重新生成、分支通过 `parentMessageId` 与 `previousVersionId` 表达，禁止复制祖先上下文。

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
| `contentHash` | string | 是 | 正文 SHA-256 小写十六进制，算法见 §5。 |
| `capturedAt` | string | 是 | 本地捕获时间，RFC 3339 UTC。 |
| `platformTimestamp` | string \| null | 是 | 平台原始时间；不可得时为 `null`。 |
| `metadata` | object | 是 | 元数据，见 §4。 |
| `attachments` | Attachment[] | 否 | 多模态附件，见 §6.1。 |
| `toolCalls` | ToolCall[] | 否 | 工具调用记录，见 §6.2。 |
| `citations` | Citation[] | 否 | 引用来源，见 §6.3。 |

## 4. 元数据分级 `metadata`

沿用现有「可靠 / 不可靠」分级，分析代码必须对增强层做 null 防御。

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

## 6. 扩展实体与平台枚举

### 6.1 `Attachment`

```json
{
  "id": "att-01",
  "kind": "image",
  "mimeType": "image/png",
  "name": "chart.png",
  "size": 20480,
  "sha256": "<小写十六进制>",
  "uri": "blob:att-01",
  "dataUrl": null
}
```

`id`、`kind`、`sha256` 必需；`kind` 取 `image` \| `audio` \| `file` \| `video`。`uri` 指向 `.conv` 的 BLOB 帧（见二进制标准 §4），`dataUrl` 仅用于 JSON 独立携带小附件；两者同时存在时以 `uri` 优先。

### 6.2 `ToolCall`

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

### 6.3 `Citation`

```json
{
  "id": "cit-01",
  "title": "示例文档",
  "url": "https://example.com/doc",
  "snippet": "引用片段",
  "index": 1
}
```

`id`、`title`、`index` 必需；`url`、`snippet` 可选。

### 6.4 已知 `platform` 值

`chatgpt`、`claude`、`gemini`、`deepseek`、`kimi`、`qwen`、`yuanbao`。新增平台不需要改标准主版本。

## 7. 版本化与校验

- `format` 主版本递增只用于破坏性变更；新增可选字段属于兼容演进，只提高 `appVersion` 或文档修订号。
- 读取器校验顺序：① 顶层结构 → ② 每条会话 `conversation.id` 与 `messages[].conversationId` 一致 → ③ `message.id` 会话内唯一 → ④ `parentMessageId` / `previousVersionId` 引用存在或为 `null` → ⑤ `contentHash` 比对。
- 校验失败分为 `error`（结构非法，拒绝导入）与 `warning`（哈希不符、未知平台、时间格式异常，提示但允许导入并保留原始数据）。
- 无损导出通道：CONV/1 JSON 与 `.conv` 互转不丢任何标准字段；Markdown / CSV 是面向阅读的派生通道，不承诺回导无损。
