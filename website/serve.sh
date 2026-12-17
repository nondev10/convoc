#!/usr/bin/env bash
# ThreadLink 官网本地预览
# 用法：在 Git Bash 里运行 ./serve.sh [端口]，然后浏览器打开 http://127.0.0.1:8322
# 脚本会切到本站目录再起服务，避免从父目录启动导致子页面路径 404。
set -e
cd "$(dirname "$0")"
PORT="${1:-8322}"
echo "Serving $(pwd) at http://127.0.0.1:$PORT"
exec python -m http.server "$PORT" --bind 127.0.0.1
