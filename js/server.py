import io, json, math, secrets, socket, ssl, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
import mss
from PIL import Image
import vgamepad as vg

ROOT = Path(__file__).resolve().parent
TIMEOUT = 0.6  # release everything if the iPad goes quiet this long
pad = vg.VX360Gamepad()
lock = threading.Lock()
last_input = 0.0
# Secret in the address, so others on the Wi-Fi can't watch your screen or drive.
KEYFILE = ROOT / "key.txt"
if not KEYFILE.exists(): KEYFILE.write_text(secrets.token_urlsafe(6))
KEY = KEYFILE.read_text().strip()
local = threading.local()

def frame():
    if not hasattr(local, "sct"): local.sct = mss.mss()
    shot = local.sct.grab(local.sct.monitors[1])  # main monitor
    img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
    img.thumbnail((1180, 1180), Image.BILINEAR)
    out = io.BytesIO(); img.save(out, "JPEG", quality=55)
    return out.getvalue()
B = vg.XUSB_BUTTON
BUTTONS = {"down": B.XUSB_GAMEPAD_LEFT_SHOULDER, "up": B.XUSB_GAMEPAD_RIGHT_SHOULDER,
           "a": B.XUSB_GAMEPAD_A, "b": B.XUSB_GAMEPAD_B, "start": B.XUSB_GAMEPAD_START}

def num(data, key, lo):
    v = float(data.get(key, 0))
    return max(lo, min(1.0, v)) if math.isfinite(v) else 0.0

def apply(data):
    steer, gas, brake = num(data, "steer", -1.0), num(data, "throttle", 0.0), num(data, "brake", 0.0)
    held = data.get("buttons", [])
    # Stick axes are signed 16-bit: 0 is centre.
    pad.left_joystick(x_value=round(steer * 32767), y_value=0)
    pad.right_trigger(value=round(gas * 255))
    pad.left_trigger(value=round(brake * 255))
    for name, button in BUTTONS.items():
        (pad.press_button if name in held else pad.release_button)(button=button)
    pad.update()

def watchdog():
    global last_input
    while True:
        time.sleep(0.05)
        with lock:
            if last_input and time.monotonic() - last_input > TIMEOUT:
                pad.reset(); pad.update(); last_input = 0.0
                print("iPad quiet: controls released")

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"      # reuse one connection, no TLS handshake per input
    disable_nagle_algorithm = True
    timeout = 30
    def log_message(self, *args): pass
    def reply(self, code, body=b"", kind="text/plain"):
        self.send_response(code)
        if code != 204:
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
    def allowed(self):
        return parse_qs(urlsplit(self.path).query).get("k") == [KEY]
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/frame":
            if not self.allowed(): return self.reply(403)
            try: self.reply(200, frame(), "image/jpeg")
            except mss.exception.ScreenShotError: self.reply(503)
        elif path in ("/", "/index.html"):
            self.reply(200, (ROOT / "controller.html").read_bytes(), "text/html; charset=utf-8")
        elif path == "/health": self.reply(200, b"ok")
        else: self.reply(404)
    def do_POST(self):
        global last_input
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if urlsplit(self.path).path != "/input" or not self.allowed() or not 0 < n <= 1024 or self.headers.get("Content-Type") != "application/json":
                raise ValueError("bad request")
            data = json.loads(self.rfile.read(n))
            with lock:
                apply(data); last_input = time.monotonic()
            self.reply(204)
        except (ValueError, TypeError, AttributeError):
            self.close_connection = True
            self.reply(400)

class Server(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        # The iPad dropping a connection is normal; still show real errors.
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError, ssl.SSLError)):
            super().handle_error(request, client_address)

if __name__ == "__main__":
    cert, key = ROOT / "cert.pem", ROOT / "key.pem"
    if not cert.exists() or not key.exists(): raise SystemExit("Run setup_https.ps1 first to create HTTPS certificates.")
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try: s.connect(("8.8.8.8", 80)); ip = s.getsockname()[0]
    except OSError: ip = "<your PC's IP>"
    finally: s.close()
    server = Server(("0.0.0.0", 8765), Handler)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx.load_cert_chain(cert, key)
    server.socket = ctx.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
    threading.Thread(target=watchdog, daemon=True).start()
    print(f"\nOpen on iPad: https://{ip}:8765/?k={KEY}\nVirtual Xbox controller active. Ctrl+C to stop.")
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally:
        with lock: pad.reset(); pad.update()
        server.server_close()
