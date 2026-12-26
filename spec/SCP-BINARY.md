# SCP/1 二进制存储标准（`.conv`）

`.conv` 是 [SCP/1 JSON 标准](./SCP-JSON.md) 的紧凑载体。它使用成熟编码 **CBOR (RFC 8949)** 与 **Zstandard (RFC 8878)**，只定义一层很薄的帧与能力协商约定，不从零设计压缩或序列化算法。

所有整数为小端序（LE）。CRC32 为 IEEE 802.3（与 zlib.crc32 一致）。字节序与字段布局在 `SCP/1` 内固定。

## 1. 文件布局

```
File := Header Frame*
Header（16 字节）:
  0..3   magic        = 0x53 0x43 0x50 0x01  ("SCP" + 0x01)
  4      major        = 0x01
  5      minor        = 0x00
  6..7   flags        u16le   bit0 = ENCRYPTED（存在 ENC 帧）
                              bit1 = SIGNED（存在 SIG 帧）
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

历史兼容：`0x43 0x4F 0x4E 0x56 ("CONV")` 魔数视为 `SCP/1` 的前一版载体，解码器必须接受，写出端应写 `SCP\x01`。

读取器先逐帧校验 `payloadSize` 不越界、`payloadCRC32` 匹配，再解码；单帧损坏可定位且不影响其它帧的读取。文件尾部不完整帧视为截断错误。

## 2. 帧类型与能力协商

帧号分两段，落地 [SCP-JSON.md §7](./SCP-JSON.md#7-能力声明-capabilities) 的协商思路：

| 号段 | 归属 | 读取器遇到未知帧时的行为 |
|---|---|---|
| `0x01–0x3F` | SCP 核心帧 | **拒绝**：可能是破坏性新特性，防止静默丢数据 |
| `0x40–0x7E` | 厂商扩展帧（`x.<vendor>`） | **跳过并计入 `skippedExtensions`**，显式报告，不报错 |
| `0x7F` | END | — |

| type | 名称 | 出现次数 | payload | 说明 |
|---|---|---|---|---|
| `0x01` | META | 1，必须为首帧 | CBOR map | 文件级元数据 |
| `0x02` | DICT | 0–1 | zstd 字典原始字节 | 可选训练字典，≤262144 字节 |
| `0x03` | INDEX | ≥0 | CBOR 数组 | 会话元数据 + 消息骨架（不含正文） |
| `0x04` | BODY | ≥0 | CBOR 数组 | 消息正文与扩展实体 |
| `0x05` | BLOB | ≥0 | 附件二进制原字节 | 按 SHA-256 内容寻址 |
| `0x06` | ENC | 0–1 | CBOR map | 加密封装，见 §7 |
| `0x07` | CAPS | 0–1 | CBOR map | 能力声明与扩展帧注册表，见 §2.1 |
| `0x08` | DELTA | ≥0 | CBOR map | 流式增量帧，见 §2.2 |
| `0x09` | SIG | 0–1 | CBOR map | 来源签名，见 §8 |
| `0x7F` | END | 0–1 | 空 | 结束标记，供截断检测 |

### 2.1 CAPS 帧（`0x07`）

```json
{
  "capabilities": ["core", "branches", "citations", "streaming", "urn"],
  "extensions": { "x.mytool.cursor": 0x40 }
}
```

- `capabilities` 与 JSON 顶层 `capabilities` 语义一致；两套同时存在时以 CAPS 帧为准。
- `extensions` 把厂商扩展帧号映射到 `x.<vendor>.<name>`，让读取器知道跳过的是什么，并允许实现方按需解析。
- 未知能力名必须忽略（不报错）；声明了读取器不支持的必需能力（如 `encryption` 且无口令）必须明确拒绝。

### 2.2 DELTA 帧（`0x08`）——流式增量追加

DELTA 是把"新增一条消息"的代价压到 **326 字节 / 0.008%** 的关键。它只写变化部分，不重写历史帧：

```
DELTA payload (CBOR map):
  op:         "append_message" | "patch_skeleton" | "append_conversation"
  seq:        u64                      // 档案内单调递增序号，用于回放与去重
  conversation?: Conversation          // op = append_conversation 时必需
  message?: Message                    // op = append_message 时完整消息（含正文）
  patch?: {                            // op = patch_skeleton 时必需
    conversationId: string,
    messageId: string,
    isLatest?: boolean,
    tags?: string[],
    analysis?: object | null
  }
  hash?: bstr                          // 可选：本帧 payload 的 SHA-256，链式防篡改
```

- 追加器只需在文件末尾（END 帧之前）写 1 个 DELTA 帧，**不重写、不重压**任何旧帧。
- 回放时按 `seq` 升序应用；同一 `(conversationId, messageId)` 重复出现以最后一条为准（[SCP-JSON §6](./SCP-JSON.md#6-时间与幂等合并语义)）。
- `patch_skeleton` 用于把旧版 `isLatest` 置为 `false`，不复制祖先正文。
- 声明了 DELTA 的文件应把 `streaming` 加入 `capabilities`。

### 2.3 META 帧

```json
{
  "protocol": "SCP/1",
  "exportedAt": "2026-12-18T06:00:00.000Z",
  "appVersion": "0.1.0",
  "zstdLevel": 19,
  "dictionarySha256": null,
  "nextSeq": 0
}
```

`protocol`（或历史 `format: "CONV/1"`）与 `exportedAt` 必需，其余可选。`nextSeq` 是下一个 DELTA 的建议序号。`dictionarySha256` 存在时必须与 DICT 帧字节的 SHA-256 一致。

### 2.4 INDEX 帧

payload 为 CBOR 数组，元素与 JSON 的 `conversations[]` 同构，但 `messages[]` 只含**骨架字段**：

```
id, conversationId, role, parentMessageId, version, isLatest,
previousVersionId, capturedAt, platformTimestamp, metadata, urn?
```

`content`、`contentHash`、`attachments`、`toolCalls`、`citations` 不放入 INDEX。实测仅 INDEX 帧为 72 KB（全档 1.9%）：列会话、筛选、统计、标题检索只解压 INDEX，不触碰正文。

INDEX 帧可附加 `frameRefs`（CBOR map：`conversationId → BODY 帧序号数组`），支持按会话直接跳转到对应 BODY 帧随机读取，无需解压全档；缺席时退化为顺序扫描。

### 2.5 BODY 帧与正文 CID 池

payload 为 CBOR 数组，元素为：

```
{
  conversationId: string,
  messageId: string,
  content: string | null,   // cid 存在时可为 null，表示引用正文池
  contentHash: string,
  cid?: string,             // "sha256:<contentHash>"，正文内容寻址
  attachments?: Attachment[],
  toolCalls?: ToolCall[],
  citations?: Citation[]
}
```

- 按批次写入，解码时以 `(conversationId, messageId)` 关联 INDEX 骨架与 BODY 正文，重建完整 `Message` 并校验 `contentHash`。
- **正文 CID 去重**：分支/重生成使样本中 36.6% 消息处在多版本树中。相同 `contentHash` 的正文在 BODY 池可只保存一次，其余消息用 `cid` 引用；解码器遇到 `content: null` 时必须从已解析的 CID 池回填。线性导出中重复正文少（0.14%），因此该机制是可选优化，不强制编码端启用。

### 2.6 BLOB 帧

payload 为附件二进制原字节，不进 zstd 窗口（避免大图片/文件污染正文压缩率）。同一 SHA-256 的附件只写一次；`Attachment.uri` 使用 `blob:<sha256>` 指向对应 BLOB 帧。小附件也可在 JSON 层以 `dataUrl` 内联，此时不需要 BLOB 帧。

## 3. 压缩与字典

- 默认 `COMPRESSED | CBOR`；zstd 推荐 level 19（实测 3.88 MB 样本压至 1.11 MB，28.7%）。
- DICT 帧存在时，INDEX/BODY/DELTA 帧可置 `USE_DICT`，用 `compressUsingDict` / `decompressUsingDict` 处理；字典必须是有效 zstd 字典（magic `0xEC30A437`）。
- 字典是可选优化：实测 130 KB 语义字典仅再省 3.3%，v1 不要求生成字典，但解码器必须支持读取带字典的文件。
- 严格遵守 CBOR 与 zstd 标准库，不引入私有压缩变体。

## 4. 增量追加、分支与版本

对话是 append-mostly 日志。全量编码按**正文未压缩目标 512 KB** 分批：小帧会切断 zstd 上下文（实测每会话一帧 41.1%，512 KB 分批 33.0%，全量单批 29.6%），512 KB 是压缩率与追加粒度的平衡。日常追加走 DELTA 帧，不走全量重编码：

- **新增会话 / 新消息**：优先追加 1 个 DELTA 帧；兼容旧解码器时也可追加 INDEX + BODY 各 1 帧。
- **编辑 / 重新生成**：追加新版本消息（新的 `id`、`version + 1`、`previousVersionId` 指向旧版、`isLatest = true`），并用 `patch_skeleton` 把旧版 `isLatest` 置为 `false`。祖先消息正文不复制。
- **分支**：`parentMessageId` 指向被回复的消息；同一父消息下允许多个 `isLatest = true` 的子消息表示不同分支。
- **追加后**：若需更新 META 统计，可追加新的 META 帧（同类型后者覆盖前者），无需重写旧帧。
- 解码器按帧顺序合并；同一 `messageId` 出现多次时以最后一次为准。

## 5. 解码为 JSON

1. 校验 Header magic / 版本 / CRC32。
2. 逐帧校验长度与 CRC32；遇到 ENC 帧先按 §7 解密后续帧。
3. 读取 META、CAPS、DICT；按 flags 解压 INDEX/BODY/DELTA 帧并 CBOR 解码。
4. 合并所有 INDEX 会话与骨架、BODY 正文、DELTA 操作，按 `(conversationId, messageId)` 配对并回填 CID 池；扩展帧按 CAPS 注册表跳过并计入 `skippedExtensions`。
5. 按 [SCP-JSON.md §11](./SCP-JSON.md#11-版本化与校验) 做结构与 `contentHash` 校验，输出规范 JSON 对象。
6. 附件需要独立文件时，从 BLOB 帧按 `sha256` 导出。

反向编码：JSON → META 帧 → CAPS 帧 →（可选 DICT）→ 按 512 KB 目标分批，每批一个 INDEX 帧 + 一个 BODY 帧 → 去重后的 BLOB 帧 → SIG 帧（可选）→ END 帧。编码结果与解码输入在语义上完全等价（字段值逐项一致，允许对象键顺序差异）。

## 6. 上下文投影

投影（[SCP-JSON.md §10](./SCP-JSON.md#10-上下文投影面向-ai-消费)）可在解码阶段直接完成：读取 INDEX 帧筛出目标会话与分支，仅按 `frameRefs` 解压所需 BODY 帧，按 `tokenBudget` 裁剪后输出。无需先解压整档。

## 7. 加密封装（v1 定义，可选实现）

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

Header `flags.bit0 = 1`，`capabilities` 含 `encryption`。密钥由用户口令经指定 KDF 派生，不写入文件；口令丢失不可恢复。明文文件不含 ENC 帧，保证「打开即读」。解析器遇到未知 cipher/kdf 必须明确报错，不得输出残缺数据。

## 8. 来源签名（v1 定义，可选实现）

```
SIG payload (CBOR map):
  algorithm:  "Ed25519"
  keyId:      utf8                    // 公钥标识 / 指纹，不内嵌私钥
  signedFrom: u32                     // 被签名帧起始偏移
  signature:  bstr[64]                // Ed25519(header || frames[signedFrom..END])
```

Header `flags.bit1 = 1`，`capabilities` 含 `signature`。签名回答"这份档案是谁导出的、之后有没有被改"，与加密正交（可只签不加密）。无公钥或验签失败时读取器必须显式提示"来源未验证 / 签名无效"，不得当作正常文件静默放行。

## 9. 错误与安全

| 场景 | 处理 |
|---|---|
| magic 不匹配 | 拒绝：不是 `.conv` 文件 |
| 主版本高于 1 | 拒绝：不支持的容器版本 |
| 帧 CRC32 不符 | 拒绝该帧并报告帧序号；不得静默跳过 |
| 帧长度越界 / 尾部截断 | 拒绝：文件损坏 |
| zstd / CBOR 解码失败 | 拒绝该帧并报告类型 |
| 未知核心帧（`0x01–0x3F`）或未知 flags 置位 | 拒绝：可能有不兼容的新特性，防止静默丢帧 |
| 未知扩展帧（`0x40–0x7E`） | 跳过并计入 `skippedExtensions`，显式报告 |
| 不支持的必需能力（如 `encryption` 且无口令） | 拒绝并说明缺少的能力名 |
| 解压后内存超过上限（默认 256 MB） | 拒绝：防解压炸弹 |

`.conv` 只包含用户主动导出的数据，不执行脚本、不解析外部引用、不联网。文件扩展名为 `.conv`，MIME 为 `application/vnd.scp.conv`。
