#!/usr/bin/env python3
"""ThreadLink 官网本地静态服务。

Python 3.13 的 http.server 把 .svg 返回成 image/svg（Chrome 视为无效 favicon），
这里显式覆盖为 image/svg+xml。只绑定 127.0.0.1。
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    def guess_type(self, path):
        if path.lower().endswith('.svg'):
            return 'image/svg+xml'
        return super().guess_type(path)


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8322
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    print(f'Serving {os.getcwd()} at http://127.0.0.1:{port}')
    ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
