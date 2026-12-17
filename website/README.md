# ThreadLink Website

ThreadLink 官网静态页面。零依赖：只有 HTML、CSS 和内联 SVG，没有构建步骤、没有 JS 依赖。

## 页面结构

```
website/
├── serve.sh              本地预览入口（调 serve.py）
├── serve.py              本地静态服务（修正 .svg 的 MIME，Chrome 才认 favicon）
├── index.html            首页（Hero / 横贯平台跑马灯 / 能力 / 使用 / 下载 / 仓库 / 隐私收尾）
├── docs/index.html       文档（#platforms 平台、#features 能力、#guide 快速开始、#faq、#limits）
├── download.html         下载（安装版 / 便携版 / GitHub Releases）
├── privacy.html          隐私条款
├── projects.html         项目与友链（仓库 / 组成部分 / 友链）
├── style.css             全站样式（含 900/560px 响应式与手机汉堡菜单）
├── assets/               logo.svg、favicon.svg、platforms/（真实品牌图标 + SOURCES.md）
└── legacy/               所有历史版本快照 + index.html 对照索引（本地对照，已被 git 忽略）
```

导航固定为五项：文档、指南、下载、隐私、项目。
「指南」链接到 `docs/index.html#guide`，是文档对应章节的跳转入口，不单独复制内容。

## 运行

直接打开 `website/index.html`，或用自带脚本起静态服务器（推荐，子页面路径不会错）：

```bash
cd website
./serve.sh        # 默认 8322 端口；也可 ./serve.sh 9000
```

然后访问 `http://127.0.0.1:8322`。脚本会先切到 `website/` 再起服务，
避免从父目录启动导致 `/docs/index.html` 等子页面 404。隔夜后台进程若被清理，重新运行脚本即可。

> 本地预览坑已修：Python 3.13 的 `python -m http.server` 把 `.svg` 返回为 `image/svg`（不是
> `image/svg+xml`），Chrome 会把 favicon 显示成破图。`serve.sh` 现在调 `serve.py`，显式覆盖该
> MIME，不再需要在浏览器自动化里手动改写 content-type。

## 改动约定

- Logo 几何源在 `assets/logo.svg`；下方气泡必须是真实白色填充 + 描边，不能靠白色背景显白。改 Logo 时同步 favicon、各页内联 SVG、客户端 `App.vue` 与 `gen-brand-icons.mjs`。
- 平台跑马灯是横贯全宽的 `.platform-band`（浅灰底 + 上下细线，参考 QClaw clients），`.platform-track` 用 CSS 动画 28s 线性循环、悬停暂停、`prefers-reduced-motion` 降级为横向滚动；平台名 + 真实品牌图标写两遍实现无缝衔接，不依赖外部字体或 CDN。
- 平台图标必须用真实素材：Claude / Gemini / 通义千问 / DeepSeek 是 Simple Icons 官方 path 内联 SVG（CC0），ChatGPT / Kimi / 元宝是官方 favicon 转出的本地 PNG；来源、许可与商标声明见 `assets/platforms/SOURCES.md`。FontAwesome brands 并不覆盖这些中文平台，别再手绘假 Logo。
- 三张官方 favicon 已用 `D:\ThreadLink-Tools\tint-platform-icons.py` 单色化（亮部转透明、暗部转灰），但**不再写死颜色**：作为 CSS mask 使用，`background-color: currentColor` 跟随文字；四个 Simple Icons 也改成 `currentColor`。这样浏览器深色模式（含强制深色）下图标会随文字一起变亮。原彩色图备份在 `D:\ThreadLink-Tools\website-icon-backup-20261217\`。`@media (prefers-color-scheme: dark)` 另给了显式深色配色。
- 手机端（≤900px）导航切成 `<details class="mobile-nav">` 汉堡菜单，纯 CSS 无 JS；≤560px 首屏只留浅灰底「快速开始」，蓝色「下载」按钮隐藏（下载入口仍在导航菜单和下载区）；「快速开始」保持自然宽度（`flex: 0 0 auto`），不要拉满整行；改 `.platform-item` 样式时务必限定作用域，文档页遗留同名类会误伤跑马灯。
- 所有旧版快照放在 `legacy/`（按提交分目录，含最早的 `71afa25` 和首次商务风重做 `888697b`），入口是 `legacy/index.html`；由父仓库 `.gitignore` 的 `website/legacy/` 规则忽略，仅用于本地对照，不要提交。
