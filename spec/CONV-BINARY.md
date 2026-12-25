# CONV/1 二进制存储标准（`.conv`）

`.conv` 是 [CONV/1 JSON 标准](./CONV-JSON.md) 的紧凑容器。它使用成熟编码 **CBOR (RFC 8949)** 与 **Zstandard (RFC 8878)**，只定义一层很薄的帧结构，不从零设计压缩或序列化算法。

所有整数为小端序（LE）。CRC32 为 IEEE 802.3（与 zlib.crc32 一致）。字节序与字段布局在 `CONV/1` 内固定。

## 1. 文件布局

```
File := Header Frame*
Header（16 字节）:
  0..3   magic        = 0x43 0x4F 0x4E 0x56  ("CONV")
  4      major        = 0x01
  5      minor        = 0x00
  6..7   flags        u16le   bit0 = ENCRYPTED（存在 ENC 帧）
  8..11  reserved     u32le   = 0
  12..15 headerCRC32  u32le   = CRC32(bytes[0..11])

Frame:
  0      type         u8
  1      flags        u8
  2..5   payloadSize  u32le
  6..9   payloadCRC32 u32le   = CRC32(payload as stored)
  10..   payload[payloadSize]
```

`Frame.flags`：

| bit | 名称 | 含义 |
|---|---|---|
| 0 | `COMPRESSED` | payload 经 zstd 压缩 |
| 1 | `USE_DICT` | 使用此前 DICT 帧中的字典压缩/解压 |
| 2 | `CBOR` | payload 为 CBOR 编码 |
| 3–7 | 保留 | 必须为 0；读取器遇到未知置位应报错而非忽略 |

读取器先逐帧校验 `payloadSize` 不越界、`payloadCRC32` 匹配，再解码；单帧损坏可定位且不影响其它帧的读取。文件尾部不完整帧视为截断错误。

## 2. 帧类型

| type | 名称 | 出现次数 | payload | 说明 |
|---|---|---|---|---|
| `0x01` | META | 1，必须为首帧 | CBOR map | 文件级元数据 |
| `0x02` | DICT | 0–1 | zstd 字典原始字节 | 可选训练字典，≤262144 字节 |
| `0x03` | INDEX | ≥0 | CBOR 数组 | 会话元数据 + 消息骨架（不含正文） |
| `0x04` | BODY | ≥0 | CBOR 数组 | 消息正文与扩展实体 |
| `0x05` | BLOB | ≥0 | 附件二进制原字节 | 按 SHA-256 内容寻址 |
| `0x06` | ENC | 0–1 | CBOR map | 加密封装，见 §6 |
| `0x7F` | END | 0–1 | 空 | 结束标记，供截断检测 |

### 2.1 META 帧

```json
{
  "format": "CONV/1",
  "exportedAt": "2026-12-18T06:00:00.000Z",
  "appVersion": "0.1.0",
  "zstdLevel": 19,
  "dictionarySha256": null
}
```

`format` 与 `exportedAt` 必需，其余可选。`dictionarySha256` 存在时必须与 DICT 帧字节的 SHA-256 一致。

### 2.2 INDEX 帧

payload 为 CBOR 数组，元素与 JSON 的 `conversations[]` 同构，但 `messages[]` 只含**骨架字段**：

```
id, conversationId, role, parentMessageId, version, isLatest,
previousVersionId, capturedAt, platformTimestamp, metadata
```

`content`、`contentHash`、`attachments`、`toolCalls`、`citations` 不放入 INDEX。这样列表、筛选、统计只需解压 INDEX 帧，不触碰正文。

### 2.3 BODY 帧

payload 为 CBOR 数组，元素为：

```
{
  conversationId: string,
  messageId: string,
  content: string,
  contentHash: string,
  attachments?: Attachment[],
  toolCalls?: ToolCall[],
  citations?: Citation[]
}
```

按批次写入，解码时以 `(conversationId, messageId)` 关联 INDEX 骨架与 BODY 正文，重建完整 `Message` 对象并校验 `contentHash`。

### 2.4 BLOB 帧

payload 为附件二进制原字节，不进 zstd 窗口（避免大图片/文件污染正文压缩率）。同一 SHA-256 的附件只写一次；`Attachment.uri` 使用 `blob:<sha256>` 指向对应 BLOB 帧。小附件也可在 JSON 层以 `dataUrl` 内联，此时不需要 BLOB 帧。

## 3. 压缩与字典

- 默认 `COMPRESSED | CBOR`；zstd 推荐 level 19（实测 3.88 MB 样本压至 1.11 MB，28.7%）。
- DICT 帧存在时，INDEX/BODY 帧可置 `USE_DICT`，用 `compressUsingDict` / `decompressUsingDict` 处理；字典必须是有效 zstd 字典（magic `0xEC30A437`）。
- 字典是可选优化。实测 140 KB 字典对 252 会话样本仅再省 5.1%，v1 不要求生成字典，但解码器必须支持读取带字典的文件。
- 严格遵守 CBOR 与 zstd 标准库，不引入私有压缩变体。

## 4. 增量追加、分支与版本

对话是 append-mostly 日志，`.conv` 按帧追加，不重写全文。批次按**正文未压缩目标 512 KB** 划分：小帧会切断 zstd 上下文（实测每会话一帧 41.1%，512 KB 分批 33.0%，全量单批 29.6%），512 KB 是压缩率与追加粒度的平衡。

- **新增会话 / 新消息**：追加 1 个 INDEX 帧（新骨架）+ 1 个 BODY 帧（新正文）。
- **编辑 / 重新生成**：追加新版本消息（新的 `id`、`version + 1`、`previousVersionId` 指向旧版、`isLatest = true`，并把旧版 `isLatest` 置为 `false` 的骨架更新写入新 INDEX 帧）。祖先消息正文不复制。
- **分支**：`parentMessageId` 指向被回复的消息；同一父消息下允许多个 `isLatest = true` 的子消息表示不同分支。
- **追加后**：若需更新 META 中的统计信息，可追加新的 META 帧（同类型后者覆盖前者），无需重写旧帧。
- 解码器按帧顺序合并；同一 `messageId` 出现多次时以最后一次为准。

## 5. 解码为 JSON

1. 校验 Header magic / 版本 / CRC32。
2. 逐帧校验长度与 CRC32；遇到 ENC 帧先按 §6 解密后续帧。
3. 读取 META、DICT；按 flags 解压 INDEX/BODY 帧并 CBOR 解码。
4. 合并所有 INDEX 会话与骨架，合并所有 BODY 正文，按 `(conversationId, messageId)` 配对。
5. 按 [CONV-JSON.md §7](./CONV-JSON.md#7-版本化与校验) 做结构与 `contentHash` 校验，输出规范 JSON 对象。
6. 附件需要独立文件时，从 BLOB 帧按 `sha256` 导出。

反向编码：JSON → META 帧 → （可选 DICT）→ 按 512 KB 目标分批，每批一个 INDEX 帧 + 一个 BODY 帧 → 去重后的 BLOB 帧。编码结果与解码输入在语义上完全等价（字段值逐项一致，允许对象键顺序差异）。

## 6. 加密封装（v1 定义，可选实现）

本地优先不等于明文裸奔。加密作为外层封装，不侵入明文 schema：

```
ENC payload (CBOR map):
  kdf:        "argon2id" | "scrypt"
  salt:       bstr[16]
  nonce:      bstr[12]
  cipher:     "AES-256-GCM"
  params:     map（KDF 参数，如 N/r/p 或 t/p/m）
  aad:        bstr（Header 16 字节，防止头部被篡改）
  ciphertext: bstr（加密后续全部帧的拼接）
```

Header `flags.bit0 = 1`。密钥由用户口令经指定 KDF 派生，不写入文件；口令丢失不可恢复。明文文件不含 ENC 帧，保证「打开即读」。v1 客户端可先只实现明文读写，但解析器遇到未知 cipher/kdf 必须明确报错，不得输出残缺数据。

## 7. 错误与安全

| 场景 | 处理 |
|---|---|
| magic 不匹配 | 拒绝：不是 `.conv` 文件 |
| 主版本高于 1 | 拒绝：不支持的容器版本 |
| 帧 CRC32 不符 | 拒绝该帧并报告帧序号；不得静默跳过 |
| 帧长度越界 / 尾部截断 | 拒绝：文件损坏 |
| zstd / CBOR 解码失败 | 拒绝该帧并报告类型 |
| 未知 flags 置位 / 未知帧类型 | 拒绝：可能有不兼容的新特性，防止静默丢帧 |
| 解压后内存超过上限（默认 256 MB） | 拒绝：防解压炸弹 |

`.conv` 只包含用户主动导出的数据，不执行脚本、不解析外部引用、不联网。文件扩展名为 `.conv`，MIME 建议 `application/x-conv`。
