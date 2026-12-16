# ThreadLink Website

ThreadLink 官网静态页面。零依赖：只有 HTML、CSS 和内联 SVG，没有构建步骤、没有 JS 依赖。

## 页面结构

```
website/
├── index.html            首页（Hero / 平台跑马灯 / 下载 / 仓库 / 隐私收尾）
├── docs/index.html       文档（#platforms 平台、#features 能力、#guide 快速开始）
├── download.html         下载（安装版 / 便携版 / GitHub Releases）
├── privacy.html          隐私条款
├── projects.html         项目与友链（仓库 / 组成部分 / 友链）
├── style.css             全站样式
├── assets/               logo.svg、favicon.svg
└── legacy/               所有历史版本快照 + index.html 对照索引（本地对照，已被 git 忽略）
```

导航固定为五项：文档、指南、下载、隐私、项目。
「指南」链接到 `docs/index.html#guide`，是文档对应章节的跳转入口，不单独复制内容。

## 运行

直接打开 `website/index.html`，或起一个静态服务器：

```bash
cd website
python -m http.server 8000
```

然后访问 `http://localhost:8000`。

> 本地预览坑：Python 3.13 的 `http.server` 把 `.svg` 返回为 `image/svg`（不是 `image/svg+xml`），
> Chrome 会把 favicon 显示成破图。文件本身没问题，正式部署配置正确 MIME 即可；
> 本地验证截图时可在浏览器自动化里把该请求的 content-type 覆盖成 `image/svg+xml`。

## 改动约定

- Logo 几何源在 `assets/logo.svg`；下方气泡必须是真实白色填充 + 描边，不能靠白色背景显白。改 Logo 时同步 favicon、各页内联 SVG、客户端 `App.vue` 与 `gen-brand-icons.mjs`。
- 平台跑马灯用 CSS 动画（`.platform-track`，26s 线性循环，悬停暂停，`prefers-reduced-motion` 降级为横向滚动），平台名写两遍实现无缝衔接。
- 所有旧版快照放在 `legacy/`（按提交分目录，含最早的 `71afa25` 和首次商务风重做 `888697b`），入口是 `legacy/index.html`；由父仓库 `.gitignore` 的 `website/legacy/` 规则忽略，仅用于本地对照，不要提交。
