#!/usr/bin/env python3
"""PICO gateway: lets the PICO 4 Ultra talk to the android-assistant voice pipeline.

The headset is a thin client (option B). It records a question, this gateway hands it to
android-assistant's local HTTP trigger (voice/http_trigger.py on 127.0.0.1:8780), and sends
the reply mp3 back. STT, `claude -p` with the MCP tools, and TTS all stay on the phone.

    PICO (browser page or companion APK)
      └─ https://<phone>.<tailnet>.ts.net  (tailscale serve, TLS)
           └─ this gateway on 127.0.0.1:8790
                └─ http_trigger.py on 127.0.0.1:8780  POST /ask {"audio": path}
                     └─ assistant.sh: ElevenLabs STT → claude -p → ElevenLabs TTS → mp3

Endpoints (all but GET / , /app.js-style static files and /health need
`Authorization: Bearer <token>`):
  GET  /                 the web client for the PICO Browser (static, holds no secrets)
  GET  /health           "ok"
  POST /v1/turn[?new=1]  body: the recording (audio/webm, audio/ogg, audio/wav, audio/mp4,
                         audio/mpeg); reply: audio/mpeg with X-Heard / X-Reply headers
                         (UTF-8, percent-encoded)
  POST /v1/text          body {"text": "...", "new": false}; reply as /v1/turn
  GET  /v1/status        {phase, busy, heard, reply, session_age_s}
  POST /v1/stop          ends the running turn

Spatial objects (anchors in the room, see objects.py):
  GET    /v1/objects                 {objects: [... with "menu"], types}
  POST   /v1/objects                 create {name?, type, pose, props?} -> the object
  PUT    /v1/objects/<id>            update any of name, type, pose, props
  DELETE /v1/objects/<id>
  POST   /v1/objects/<id>/ask        {"prompt": "<menu id>"} or {"text": "..."}; reply as /v1/turn
  POST   /v1/objects/<id>/ask-audio  a recording; transcribed (assistant.sh --transcribe-only),
                                     then asked with the object as context; reply as /v1/turn

Safety, in line with android-assistant's remote.py:
  - refuses to listen on 0.0.0.0 / ::, refuses a token under 32 characters or a token file that
    other users can read;
  - the Host header must be in --allowed-hosts; a browser Origin must be https://<allowed host>;
  - recordings are capped (--max-mb), written under <audio-dir>/pico/ and deleted after the turn;
  - the reply path from the trigger must be an .mp3 under <audio-dir>;
  - it exposes no shell, no adb and no MCP tools: only a voice turn, its status and stop.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # started with python -I
import objects as objs  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(HERE, "web")
STATIC = {
    "/": ("index.html", "text/html"),
    "/index.html": ("index.html", "text/html"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/icon.svg": ("icon.svg", "image/svg+xml"),
}
AUDIO_TYPES = {
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "audio/mpeg": "mp3",
}
TURN_TIMEOUT = 320  # http_trigger's own turn timeout is 300 s
STT_TIMEOUT = 90
OBJ_PATH = re.compile(r"^/v1/objects/([a-z0-9][a-z0-9-]{0,47})(/ask|/ask-audio)?$")
TEXT_CAP = 4000


class Config:
    def __init__(self, args: argparse.Namespace):
        self.host = args.host
        self.port = args.port
        self.allowed_hosts = {h.strip().lower() for h in args.allowed_hosts.split(",") if h.strip()}
        self.token = read_secret(args.token_file, min_len=32, name="gateway token")
        self.trigger_url = args.trigger_url.rstrip("/")
        self.trigger_token = read_secret(args.trigger_token_file, min_len=8, name="trigger token")
        self.audio_dir = os.path.realpath(args.audio_dir)
        self.max_bytes = int(args.max_mb * 1024 * 1024)
        self.keep_recordings = args.keep_recordings
        self.assistant = args.assistant
        self.store = objs.Store(args.objects_file, objs.load_types(args.config_dir))


def read_secret(path: str, min_len: int, name: str) -> str:
    path = os.path.expanduser(path)
    try:
        st = os.stat(path)
    except OSError as e:
        sys.exit(f"pico-gateway: cannot read {name} file {path}: {e.strerror}")
    if st.st_mode & (stat.S_IRWXG | stat.S_IRWXO):
        sys.exit(f"pico-gateway: {name} file {path} is readable by other users; chmod 600 it")
    with open(path) as f:
        value = f.read().strip()
    if len(value) < min_len:
        sys.exit(f"pico-gateway: {name} must be at least {min_len} characters")
    return value


def host_without_port(value: str) -> str:
    value = (value or "").strip().lower()
    if value.startswith("["):  # [ipv6]:port
        return value[1:value.find("]")] if "]" in value else value
    return value.rsplit(":", 1)[0] if value.count(":") == 1 else value


def header_text(value: str) -> str:
    """UTF-8 text for an HTTP header: percent-encoded, capped."""
    return quote((value or "")[:TEXT_CAP], safe=" .,!?;:'()-")


class TriggerError(Exception):
    def __init__(self, code: int, text: str):
        super().__init__(text)
        self.code = code
        self.text = text


def call_trigger(cfg: Config, method: str, path: str, body: dict | None = None,
                 timeout: float = 15) -> tuple[int, str]:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(cfg.trigger_url + path, data=data, method=method,
                                 headers={"X-Token": cfg.trigger_token,
                                          "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", "replace").strip()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace").strip()
    except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
        raise TriggerError(502, f"voice trigger unreachable: {getattr(e, 'reason', e)}") from e


def make_handler(cfg: Config):
    class Handler(BaseHTTPRequestHandler):
        server_version = "pico-gateway/1"
        protocol_version = "HTTP/1.1"

        # -- plumbing ----------------------------------------------------------
        def send(self, code: int, body: bytes, ctype: str, extra: dict | None = None) -> None:
            try:
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("X-Content-Type-Options", "nosniff")
                self.send_header("Referrer-Policy", "no-referrer")
                for k, v in (extra or {}).items():
                    self.send_header(k, v)
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def text(self, code: int, msg: str) -> None:
            self.send(code, (msg + "\n").encode(), "text/plain; charset=utf-8")

        def json(self, code: int, obj) -> None:
            self.send(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

        def host_ok(self) -> bool:
            if host_without_port(self.headers.get("Host", "")) not in cfg.allowed_hosts:
                self.text(421, "host not allowed")
                return False
            origin = self.headers.get("Origin")
            if origin is not None:
                o = urlparse(origin)
                if o.scheme != "https" or host_without_port(o.netloc) not in cfg.allowed_hosts:
                    self.text(403, "origin not allowed")
                    return False
            return True

        def authorized(self) -> bool:
            auth = self.headers.get("Authorization", "")
            given = auth[7:] if auth.startswith("Bearer ") else ""
            if given and secrets.compare_digest(given, cfg.token):
                return True
            self.text(401, "bad token")
            return False

        def read_body(self) -> bytes | None:
            try:
                n = int(self.headers.get("Content-Length", ""))
            except ValueError:
                self.text(411, "Content-Length required")
                return None
            if n <= 0:
                self.text(400, "empty body")
                return None
            if n > cfg.max_bytes:
                self.close_connection = True
                self.text(413, f"recording over {cfg.max_bytes // (1024 * 1024)} MB")
                return None
            return self.rfile.read(n)

        # -- routes ------------------------------------------------------------
        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            if not self.host_ok():
                return
            path = urlparse(self.path).path
            if path == "/health":
                return self.text(200, "ok")
            if path in STATIC:
                name, ctype = STATIC[path]
                try:
                    with open(os.path.join(WEB_DIR, name), "rb") as f:
                        body = f.read()
                except OSError:
                    return self.text(404, "not found")
                csp = ("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' "
                       "'unsafe-inline'; media-src 'self' blob:; connect-src 'self'; img-src 'self' data:")
                return self.send(200, body, f"{ctype}; charset=utf-8", {"Content-Security-Policy": csp})
            if path == "/v1/status":
                if not self.authorized():
                    return
                return self.status()
            if path == "/v1/objects":
                if not self.authorized():
                    return
                return self.json(200, cfg.store.listing())
            self.text(404, "not found")

        def read_json(self):
            body = self.read_body()
            if body is None:
                return None
            try:
                data = json.loads(body)
            except json.JSONDecodeError:
                self.text(400, "body must be JSON")
                return None
            if not isinstance(data, dict):
                self.text(400, "body must be a JSON object")
                return None
            return data

        def do_PUT(self):
            if not self.host_ok():
                return
            m = OBJ_PATH.match(urlparse(self.path).path)
            if not m or m.group(2):
                return self.text(404, "not found")
            if not self.authorized():
                return
            data = self.read_json()
            if data is None:
                return
            try:
                cfg.store.get(m.group(1))
            except KeyError:
                return self.text(404, "no such object")
            try:
                return self.json(200, cfg.store.put(m.group(1), data))
            except objs.ObjectError as e:
                return self.text(400, str(e))

        def do_DELETE(self):
            if not self.host_ok():
                return
            m = OBJ_PATH.match(urlparse(self.path).path)
            if not m or m.group(2):
                return self.text(404, "not found")
            if not self.authorized():
                return
            return self.text(200, "deleted") if cfg.store.delete(m.group(1)) else self.text(404, "no such object")

        def object_post(self, path: str) -> None:
            if path == "/v1/objects":
                data = self.read_json()
                if data is None:
                    return
                try:
                    return self.json(201, cfg.store.put(None, data))
                except objs.ObjectError as e:
                    return self.text(400, str(e))
            m = OBJ_PATH.match(path)
            if not m or not m.group(2):
                return self.text(404, "not found")
            try:
                obj = cfg.store.get(m.group(1))
            except KeyError:
                return self.text(404, "no such object")
            if m.group(2) == "/ask":
                data = self.read_json()
                if data is None:
                    return
                try:
                    if isinstance(data.get("prompt"), str):
                        text = cfg.store.prompt_text(obj, prompt_id=data["prompt"])
                    else:
                        text = cfg.store.prompt_text(obj, spoken=data.get("text"))
                except objs.ObjectError as e:
                    return self.text(400, str(e))
                return self.turn({"text": text, "new": bool(data.get("new"))}, None)
            path_ = self.save_recording()
            if path_ is None:
                return
            try:
                spoken = self.transcribe(path_)
            finally:
                if not cfg.keep_recordings:
                    try:
                        os.unlink(path_)
                    except OSError:
                        pass
            if spoken is None:
                return
            text = cfg.store.prompt_text(obj, spoken=spoken)
            return self.turn({"text": text, "new": False}, None, heard=spoken)

        def save_recording(self):
            ctype = self.headers.get("Content-Type", "").split(";")[0].strip().lower()
            ext = AUDIO_TYPES.get(ctype)
            if ext is None:
                self.text(415, "send audio/webm, audio/ogg, audio/wav, audio/mp4 or audio/mpeg")
                return None
            body = self.read_body()
            if body is None:
                return None
            folder = os.path.join(cfg.audio_dir, "pico")
            os.makedirs(folder, exist_ok=True)
            path = os.path.join(folder, f"in-{int(time.time() * 1000)}-{secrets.token_hex(3)}.{ext}")
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(body)
            return path

        def transcribe(self, path: str):
            """assistant.sh --transcribe-only: the transcript, or None after replying."""
            try:
                p = subprocess.run([cfg.assistant, "--transcribe-only", path], capture_output=True,
                                   text=True, timeout=STT_TIMEOUT)
            except (OSError, subprocess.TimeoutExpired) as e:
                self.text(502, f"speech-to-text failed: {e.__class__.__name__}")
                return None
            if p.returncode == 3:
                self.text(422, "no speech heard")
                return None
            if p.returncode != 0:
                self.text(502, "speech-to-text failed")
                return None
            text = (p.stdout.strip().splitlines() or [""])[-1].strip()
            if not text:
                self.text(422, "no speech heard")
                return None
            return text

        def do_POST(self):
            if not self.host_ok():
                return
            url = urlparse(self.path)
            if url.path.startswith("/v1/objects"):
                if not self.authorized():
                    return
                return self.object_post(url.path)
            if url.path not in ("/v1/turn", "/v1/text", "/v1/stop"):
                return self.text(404, "not found")
            if not self.authorized():
                return
            if url.path == "/v1/stop":
                return self.proxy_simple("POST", "/stop")
            new = parse_qs(url.query).get("new") == ["1"]
            if url.path == "/v1/text":
                body = self.read_body()
                if body is None:
                    return
                try:
                    data = json.loads(body)
                    text = data.get("text", "") if isinstance(data, dict) else ""
                except json.JSONDecodeError:
                    return self.text(400, "body must be JSON")
                if not isinstance(text, str) or not text.strip():
                    return self.text(400, 'need "text"')
                new = new or bool(data.get("new"))
                return self.turn({"text": text.strip()[:TEXT_CAP], "new": new}, None)
            path = self.save_recording()
            if path is None:
                return
            try:
                self.turn({"audio": path, "new": new}, path)
            finally:
                if not cfg.keep_recordings:
                    try:
                        os.unlink(path)
                    except OSError:
                        pass

        # -- actions -----------------------------------------------------------
        def turn(self, payload: dict, _recording: str | None, heard: str | None = None) -> None:
            try:
                code, text = call_trigger(cfg, "POST", "/ask" + ("?new=1" if payload.get("new") else ""),
                                          payload, timeout=TURN_TIMEOUT)
            except TriggerError as e:
                return self.text(e.code, e.text)
            if code != 200:
                return self.text(code if code in (400, 503, 504) else 502, text or "assistant failed")
            reply_path = os.path.realpath(text.splitlines()[-1] if text else "")
            if not (reply_path.startswith(cfg.audio_dir + os.sep) and reply_path.endswith(".mp3")):
                return self.text(502, "assistant returned an unexpected reply path")
            try:
                with open(reply_path, "rb") as f:
                    mp3 = f.read()
            except OSError:
                return self.text(502, "reply audio missing")
            last_heard, reply = self.last_exchange()
            heard = heard if heard is not None else last_heard
            self.send(200, mp3, "audio/mpeg", {"X-Heard": header_text(heard), "X-Reply": header_text(reply),
                                              "Access-Control-Expose-Headers": "X-Heard, X-Reply"})

        def last_exchange(self) -> tuple[str, str]:
            try:
                code, text = call_trigger(cfg, "GET", "/status")
                if code == 200:
                    s = json.loads(text)
                    return str(s.get("heard", "")), str(s.get("reply", ""))
            except (TriggerError, json.JSONDecodeError, AttributeError):
                pass
            return "", ""

        def status(self) -> None:
            try:
                code, text = call_trigger(cfg, "GET", "/status")
            except TriggerError as e:
                return self.text(e.code, e.text)
            if code != 200:
                return self.text(502, "status failed")
            try:
                s = json.loads(text)
            except json.JSONDecodeError:
                return self.text(502, "status was not JSON")
            keep = ("phase", "busy", "heard", "reply", "session_age_s")
            return self.json(200, {k: s.get(k) for k in keep})

        def proxy_simple(self, method: str, path: str) -> None:
            try:
                code, text = call_trigger(cfg, method, path)
            except TriggerError as e:
                return self.text(e.code, e.text)
            self.text(200 if code == 200 else 502, text)

        def log_message(self, fmt, *a):  # no request bodies, no tokens
            sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % a))

    return Handler


def parse_args(argv=None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--host", default=os.environ.get("PICO_GW_HOST", "127.0.0.1"))
    p.add_argument("--port", type=int, default=int(os.environ.get("PICO_GW_PORT", "8790")))
    p.add_argument("--allowed-hosts", default=os.environ.get("PICO_GW_ALLOWED_HOSTS", "127.0.0.1,localhost"),
                   help="comma-separated Host names, e.g. phone.tailnet-name.ts.net")
    p.add_argument("--token-file", default=os.environ.get("PICO_GW_TOKEN_FILE", "~/.config/vrassist/pico-token"))
    p.add_argument("--trigger-url", default=os.environ.get("PICO_GW_TRIGGER", "http://127.0.0.1:8780"))
    p.add_argument("--trigger-token-file",
                   default=os.environ.get("PICO_GW_TRIGGER_TOKEN_FILE", "/root/voice-assistant/state/http-token"))
    p.add_argument("--audio-dir", default=os.environ.get("VA_OUT_DIR", "/sdcard/VoiceAssistant"),
                   help="must be the same directory http_trigger.py accepts (its VA_OUT_DIR)")
    p.add_argument("--max-mb", type=float, default=8.0)
    p.add_argument("--config-dir", default=os.environ.get("PICO_GW_CONF_DIR", "~/.config/vrassist"),
                   help="user types.json overrides live here")
    p.add_argument("--objects-file", default=os.environ.get("PICO_GW_OBJECTS", "~/.config/vrassist/objects.json"))
    p.add_argument("--assistant", default=os.environ.get("PICO_GW_ASSISTANT", "/root/voice-assistant/assistant.sh"),
                   help="android-assistant's assistant.sh, used with --transcribe-only for object questions")
    p.add_argument("--keep-recordings", action="store_true", help="do not delete recordings after a turn")
    return p.parse_args(argv)


def build_server(args: argparse.Namespace) -> ThreadingHTTPServer:
    if args.host in ("0.0.0.0", "::", ""):
        sys.exit("pico-gateway: refusing to listen on all interfaces; use 127.0.0.1 behind "
                 "`tailscale serve`, or the headset-reachable Tailscale IP")
    cfg = Config(args)
    srv = ThreadingHTTPServer((args.host, args.port), make_handler(cfg))
    srv.daemon_threads = True
    return srv


def main(argv=None) -> None:
    args = parse_args(argv)
    srv = build_server(args)
    sys.stderr.write(f"pico-gateway on {args.host}:{args.port}, hosts {args.allowed_hosts}\n")
    srv.serve_forever()


if __name__ == "__main__":
    main()
