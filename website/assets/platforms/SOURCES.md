# 平台图标来源

跑马灯里的七个平台标识全部使用真实品牌素材，不再手绘替代图形。

| 文件 / symbol | 平台 | 来源 | 许可 |
| --- | --- | --- | --- |
| `chatgpt.png` | ChatGPT | OpenAI 官网 `openai.com/favicon.ico` 的 48×48 条目 | 商标归 OpenAI；仅用于标识兼容性 |
| `#p-claude` | Claude | Simple Icons `claude`（jsdelivr `simple-icons@latest`） | [CC0](https://github.com/simple-icons/simple-icons/blob/develop/LICENSE.md)；商标归 Anthropic |
| `#p-gemini` | Gemini | Simple Icons `googlegemini` | CC0；商标归 Google |
| `kimi.png` | Kimi | Kimi 官网 `www.kimi.com/favicon.ico` 的 48×48 条目 | 商标归 Moonshot AI；仅用于标识兼容性 |
| `#p-qwen` | 通义千问 | Simple Icons `qwen` | CC0；商标归阿里云 |
| `#p-deepseek` | DeepSeek | Simple Icons `deepseek` | CC0；商标归深度求索 |
| `yuanbao.png` | 腾讯元宝 | 元宝官网声明的 `static.yuanbao.tencent.com/m/yuanbao-web/favicon_new@32.png` | 商标归腾讯；仅用于标识兼容性 |

说明：

- Simple Icons 的四个 SVG 把 `<path d>` 原样内联在 `index.html` 的 SVG sprite 里，`fill="currentColor"` 统一成石墨色，离线可用、无 CDN 请求。
- Font Awesome 7 的 brands 里只有 `openai`、`claude`（FA 6 连这两个也没有），Kimi、通义千问、DeepSeek、元宝都没有对应图标，因此改用 Simple Icons 或平台官方 favicon。
- 三个 PNG 源自官方 favicon（Kimi 的 ICO 用标准库解出 48×48 BMP 后转 PNG），已用 `D:\ThreadLink-Tools\tint-platform-icons.py` 单色化：亮部转透明、暗部与彩色主体转灰。它们现在只作为 CSS mask 的 alpha 形状来源，实际颜色由 `background-color: currentColor` 决定，因此与四个 Simple Icons 一样会跟随深浅模式/强制深色。原彩色图备份在 `D:\ThreadLink-Tools\website-icon-backup-20261217\`。
- 这些图标只用于标明「支持哪些平台」，商标归各自权利人。
