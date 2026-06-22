#!/usr/bin/env python3
"""
SPA (Single Page Application) 服务器
所有路由都返回 index.html，让 React Router 处理客户端路由
"""
import http.server
import socketserver
import os
import mimetypes
from pathlib import Path

import socket

PORT = 5190
# Allow port reuse to avoid address-in-use errors
socketserver.TCPServer.allow_reuse_address = True
DIST_DIR = Path(__file__).parent / "dist"

class SPAHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)
    
    def do_GET(self):
        # 尝试找到对应的静态文件
        file_path = DIST_DIR / self.path.lstrip('/')
        
        # 如果文件存在且不是目录，直接返回
        if file_path.exists() and file_path.is_file():
            return super().do_GET()
        
        # 如果是 API 路径或其他非文件路径，返回 index.html (SPA fallback)
        # 同时处理前端的静态资源（.js/.css/.png等）
        if self.path.startswith('/assets/') or self.path.startswith('/table-images/'):
            # 这些路径应该有对应的文件，如果不存在就404
            if not file_path.exists():
                self.send_error(404, "File not found")
                return
            return super().do_GET()
        
        # 其他所有路由返回 index.html (SPA 路由)
        self.path = '/index.html'
        return super().do_GET()

    def end_headers(self):
        # 添加 CORS 头，方便开发
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

if __name__ == '__main__':
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", PORT), SPAHandler) as httpd:
        print(f"SPA Server running at http://localhost:{PORT}")
        print(f"Serving from: {DIST_DIR.absolute()}")
        print("Press Ctrl+C to stop")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped")
