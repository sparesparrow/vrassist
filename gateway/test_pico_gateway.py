"""Offline tests: a fake http_trigger stands in for android-assistant.  Run: python -m pytest -q"""
import json
import os
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

import pytest

import pico_gateway as gw

TOKEN = "t" * 40
TRIGGER_TOKEN = "trigger-token-123"


class FakeTrigger:
    def __init__(self, audio_dir):
        self.audio_dir = audio_dir
        self.calls = []
        self.busy = False
        self.reply_path = None  # override to test path checks
        outer = self

        class H(BaseHTTPRequestHandler):
            def _send(self, code, text, ctype="text/plain"):
                b = (text + "\n").encode()
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def do_GET(self):
                if self.headers.get("X-Token") != TRIGGER_TOKEN:
                    return self._send(403, "bad token")
                if self.path == "/status":
                    return self._send(200, json.dumps({"phase": "idle", "busy": False, "heard": "Kolik je hodin?",
                                                       "reply": "Je čtvrt na tři.", "session_age_s": 4,
                                                       "draft": {"secret": 1}}), "application/json")
                self._send(404, "nf")

            def do_POST(self):
                if self.headers.get("X-Token") != TRIGGER_TOKEN:
                    return self._send(403, "bad token")
                n = int(self.headers.get("Content-Length", "0"))
                body = json.loads(self.rfile.read(n) or b"{}")
                outer.calls.append((self.path, body, os.path.exists(body.get("audio", "")) if "audio" in body else None))
                if self.path.startswith("/stop"):
                    return self._send(200, "idle")
                if outer.busy:
                    return self._send(503, "busy")
                out = outer.reply_path or os.path.join(outer.audio_dir, "reply-1.mp3")
                with open(os.path.join(outer.audio_dir, "reply-1.mp3"), "wb") as f:
                    f.write(b"ID3fake-mp3")
                self._send(200, out)

            def log_message(self, *a):
                pass

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"


@pytest.fixture
def env(tmp_path):
    audio = tmp_path / "VoiceAssistant"
    audio.mkdir()
    tok = tmp_path / "pico-token"
    tok.write_text(TOKEN)
    tok.chmod(0o600)
    ttok = tmp_path / "http-token"
    ttok.write_text(TRIGGER_TOKEN)
    ttok.chmod(0o600)
    fake = FakeTrigger(str(audio))
    args = gw.parse_args(["--port", "0", "--allowed-hosts", "127.0.0.1,phone.tail.ts.net",
                          "--token-file", str(tok), "--trigger-url", fake.url,
                          "--trigger-token-file", str(ttok), "--audio-dir", str(audio), "--max-mb", "1"])
    srv = gw.build_server(args)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    yield base, fake, audio
    srv.shutdown()
    fake.srv.shutdown()


def req(base, path, method="GET", body=None, headers=None):
    h = {"Authorization": f"Bearer {TOKEN}"}
    h.update(headers or {})
    r = urllib.request.Request(base + path, data=body, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, resp.read(), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def test_health_and_page_need_no_token(env):
    base, _, _ = env
    assert req(base, "/health", headers={"Authorization": ""})[0] == 200
    code, body, headers = req(base, "/", headers={"Authorization": ""})
    assert code == 200 and b"<html" in body.lower()
    assert "Content-Security-Policy" in headers


def test_audio_turn_returns_mp3_and_transcript(env):
    base, fake, audio = env
    code, body, headers = req(base, "/v1/turn?new=1", "POST", b"OggS-fake", {"Content-Type": "audio/webm;codecs=opus"})
    assert code == 200 and body == b"ID3fake-mp3"
    assert unquote(headers["X-Heard"]) == "Kolik je hodin?"
    assert unquote(headers["X-Reply"]) == "Je čtvrt na tři."
    path, payload, existed = fake.calls[0]
    assert path == "/ask?new=1" and payload["new"] is True and existed is True
    assert payload["audio"].startswith(str(audio) + os.sep + "pico" + os.sep)
    assert not os.path.exists(payload["audio"])  # recording deleted after the turn


def test_text_turn(env):
    base, fake, _ = env
    code, body, _ = req(base, "/v1/text", "POST", json.dumps({"text": " ahoj "}).encode(),
                        {"Content-Type": "application/json"})
    assert code == 200 and body.startswith(b"ID3")
    assert fake.calls[0][1] == {"text": "ahoj", "new": False}


def test_bad_token_and_missing_token(env):
    base, fake, _ = env
    assert req(base, "/v1/status", headers={"Authorization": "Bearer nope"})[0] == 401
    assert req(base, "/v1/turn", "POST", b"x", {"Authorization": "", "Content-Type": "audio/wav"})[0] == 401
    assert fake.calls == []


def test_host_and_origin_checks(env):
    base, _, _ = env
    assert req(base, "/health", headers={"Host": "evil.example"})[0] == 421
    assert req(base, "/v1/status", headers={"Origin": "https://evil.example"})[0] == 403
    assert req(base, "/v1/status", headers={"Origin": "http://phone.tail.ts.net"})[0] == 403
    assert req(base, "/v1/status", headers={"Origin": "https://phone.tail.ts.net"})[0] == 200


def test_status_is_trimmed(env):
    base, _, _ = env
    code, body, _ = req(base, "/v1/status")
    s = json.loads(body)
    assert code == 200 and set(s) == {"phase", "busy", "heard", "reply", "session_age_s"}


def test_rejects_wrong_type_and_oversize(env):
    base, fake, _ = env
    assert req(base, "/v1/turn", "POST", b"x", {"Content-Type": "text/plain"})[0] == 415
    assert req(base, "/v1/turn", "POST", b"x" * (1024 * 1024 + 1), {"Content-Type": "audio/wav"})[0] == 413
    assert fake.calls == []


def test_busy_passes_through(env):
    base, fake, _ = env
    fake.busy = True
    assert req(base, "/v1/turn", "POST", b"RIFF", {"Content-Type": "audio/wav"})[0] == 503


def test_reply_path_outside_audio_dir_is_refused(env):
    base, fake, _ = env
    fake.reply_path = "/etc/passwd"
    assert req(base, "/v1/turn", "POST", b"RIFF", {"Content-Type": "audio/wav"})[0] == 502


def test_stop(env):
    base, fake, _ = env
    assert req(base, "/v1/stop", "POST", b"")[0] == 200
    assert fake.calls[0][0] == "/stop"


def test_refuses_all_interfaces_and_weak_token(tmp_path):
    tok = tmp_path / "t"
    tok.write_text(TOKEN)
    tok.chmod(0o600)
    with pytest.raises(SystemExit):
        gw.build_server(gw.parse_args(["--host", "0.0.0.0", "--token-file", str(tok), "--trigger-token-file", str(tok)]))
    tok.write_text("short")
    with pytest.raises(SystemExit):
        gw.build_server(gw.parse_args(["--token-file", str(tok), "--trigger-token-file", str(tok)]))
    tok.write_text(TOKEN)
    tok.chmod(0o644)
    with pytest.raises(SystemExit):
        gw.build_server(gw.parse_args(["--token-file", str(tok), "--trigger-token-file", str(tok)]))
