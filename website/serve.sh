#!/usr/bin/env bash
# ThreadLink 官网本地预览
# 用法：在 Git Bash 里运行 ./serve.sh [端口]，然后浏览器打开 http://127.0.0.1:8322
# 脚本会切到本站目录再起服务，避免从父目录启动导致子页面路径 404。
# 用 serve.py 而不是 python -m http.server：后者把 .svg 返回成 image/svg，Chrome 会判 favicon 无效。
set -e
cd "$(dirname "$0")"
PORT="${1:-8322}"
exec python serve.py "$PORT"
