import json, socket, ssl
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from pynput.keyboard import Controller

ROOT = Path(__file__).resolve().parent
keyboard = Controller()
pressed = set()
KEYS = {"left":"a", "right":"d", "throttle":"w", "brake":"s"}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def do_GET(self):
        if self.path in ("/", "/index.html"):
            data = (ROOT / "controller.html").read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        elif self.path == "/health":
            self.send_response(200); self.end_headers(); self.wfile.write(b"ok")
        else: self.send_error(404)
    def do_POST(self):
        global pressed
        if self.path != "/input": self.send_error(404); return
        try:
            n = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(n))
            wanted = {k for k in KEYS if data.get(k) is True}
            for k in pressed - wanted: keyboard.release(KEYS[k])
            for k in wanted - pressed: keyboard.press(KEYS[k])
            pressed = wanted
            self.send_response(204); self.end_headers()
        except Exception as e:
            self.send_error(400, str(e))

if __name__ == "__main__":
    cert, key = ROOT/"cert.pem", ROOT/"key.pem"
    if not cert.exists() or not key.exists():
        raise SystemExit("Run setup_https.ps1 first to create HTTPS certificates.")
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80)); ip = s.getsockname()[0]
    finally: s.close()
    server = ThreadingHTTPServer(("0.0.0.0", 8765), Handler)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(cert), str(key))
    server.socket = ctx.wrap_socket(server.socket, server_side=True)
    print(f"\nOpen on iPad: https://{ip}:8765\nKeep this terminal open. Ctrl+C to stop.")
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        for k in pressed: keyboard.release(KEYS[k])
        server.server_close()
