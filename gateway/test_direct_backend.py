"""The direct backend (no phone): fake ElevenLabs API + a fake `claude` CLI.  Run: python -m pytest -q"""
import json
import os
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote

import pytest

import pico_gateway as gw

TOKEN = "d" * 40
KEY = "el-key-0123456789abcdef"

FAKE_CLAUDE = r'''#!/usr/bin/env python3
import json, os, sys, time
args = sys.argv[1:]
with open(os.environ["FAKE_CLAUDE_LOG"], "a") as f:
    f.write(json.dumps(args) + "\n")
prompt = args[args.index("-p") + 1]
if "pomalu" in prompt:
    time.sleep(30)
if "chyba" in prompt:
    print(json.dumps({"type": "result", "is_error": True, "result": "model overloaded"}))
    sys.exit(1)
sid = args[args.index("--resume") + 1] if "--resume" in args else "sess-1"
print(json.dumps({"type": "result", "is_error": False, "result": "Odpověď na: " + prompt[-40:], "session_id": sid}))
'''


class FakeEleven:
    def __init__(self):
        self.stt_calls = []
        self.tts_calls = []
        outer = self

        class H(BaseHTTPRequestHandler):
            def _send(self, code, body, ctype):
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                n = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(n)
                if self.headers.get("xi-api-key") != KEY:
                    return self._send(401, b'{"detail":"bad key"}', "application/json")
                if self.path == "/v1/speech-to-text":
                    outer.stt_calls.append(body)
                    text = "" if b"SILENCE" in body else "Jaké je počasí v Brně?"
                    return self._send(200, json.dumps({"text": text, "language_code": "ces"}).encode(), "application/json")
                if self.path.startswith("/v1/text-to-speech/"):
                    outer.tts_calls.append((self.path, json.loads(body)))
                    return self._send(200, b"ID3direct-mp3", "audio/mpeg")
                self._send(404, b"nf", "text/plain")

            def log_message(self, *a):
                pass

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"


@pytest.fixture
def env(tmp_path, monkeypatch):
    conf = tmp_path / "conf"
    conf.mkdir()
    (conf / "personas.json").write_text(json.dumps({"personas": {"holly": {"system": "Jsi Holly, suchá a stručná.",
                                                                         "voice_id": "holly-voice"}}}))
    tok = tmp_path / "tok"
    tok.write_text(TOKEN)
    tok.chmod(0o600)
    claude = tmp_path / "claude"
    claude.write_text(FAKE_CLAUDE)
    claude.chmod(0o755)
    log = tmp_path / "claude.log"
    monkeypatch.setenv("FAKE_CLAUDE_LOG", str(log))
    monkeypatch.setenv("ELEVENLABS_API_KEY", KEY)
    audio = tmp_path / "audio"
    audio.mkdir()
    el = FakeEleven()
    srv = gw.build_server(gw.parse_args([
        "--port", "0", "--backend", "direct", "--token-file", str(tok), "--audio-dir", str(audio),
        "--config-dir", str(conf), "--objects-file", str(conf / "objects.json"),
        "--elevenlabs-url", el.url, "--claude", str(claude), "--model", "haiku"]))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}", el, log
    srv.shutdown()
    el.srv.shutdown()


def req(base, path, method="GET", body=None, ctype=None, timeout=20):
    h = {"Authorization": f"Bearer {TOKEN}"}
    if ctype:
        h["Content-Type"] = ctype
    r = urllib.request.Request(base + path, data=body, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read(), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def claude_args(log):
    return [json.loads(l) for l in log.read_text().splitlines()]


def test_voice_turn_without_a_phone(env):
    base, el, log = env
    code, body, h = req(base, "/v1/turn", "POST", b"RIFF voice", "audio/wav")
    assert code == 200 and body == b"ID3direct-mp3"
    assert unquote(h["X-Heard"]) == "Jaké je počasí v Brně?"
    assert unquote(h["X-Reply"]).startswith("Odpověď na: ")
    args = claude_args(log)[0]
    assert args[args.index("-p") + 1] == "Jaké je počasí v Brně?"
    assert "--permission-mode" in args and args[args.index("--permission-mode") + 1] == "dontAsk"
    assert args[args.index("--allowedTools") + 1] == "WebSearch,WebFetch"
    assert args[args.index("--model") + 1] == "haiku" and "--resume" not in args
    assert b'name="model_id"\r\n\r\nscribe_v2' in el.stt_calls[0]
    path, tts = el.tts_calls[0]
    assert path.startswith("/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb") and tts["model_id"] == "eleven_flash_v2_5"


def test_follow_up_resumes_and_new_starts_fresh(env):
    base, _, log = env
    req(base, "/v1/text", "POST", json.dumps({"text": "ahoj"}).encode(), "application/json")
    req(base, "/v1/text", "POST", json.dumps({"text": "a dál?"}).encode(), "application/json")
    req(base, "/v1/text?new=1", "POST", json.dumps({"text": "nové téma"}).encode(), "application/json")
    a = claude_args(log)
    assert "--resume" not in a[0]
    assert a[1][a[1].index("--resume") + 1] == "sess-1"
    assert "--resume" not in a[2]


def test_object_prompt_uses_direct_backend(env):
    base, _, log = env
    code, raw, _ = req(base, "/v1/objects", "POST", json.dumps({"type": "light", "name": "Lampa",
                                                                "pose": {"p": [0, 1, -1]}}).encode(), "application/json")
    oid = json.loads(raw)["id"]
    code, body, _ = req(base, f"/v1/objects/{oid}/ask", "POST", json.dumps({"prompt": "toggle"}).encode(), "application/json")
    assert code == 200 and body.startswith(b"ID3")
    prompt = claude_args(log)[-1][claude_args(log)[-1].index("-p") + 1]
    assert "„Lampa“" in prompt and "Přepni Lampa" in prompt
    code, _, h = req(base, f"/v1/objects/{oid}/ask-audio", "POST", b"RIFF voice", "audio/wav")
    assert code == 200 and unquote(h["X-Heard"]) == "Jaké je počasí v Brně?"


def test_silence_and_errors(env):
    base, _, _ = env
    assert req(base, "/v1/turn", "POST", b"RIFF SILENCE", "audio/wav")[0] == 422
    code, body, _ = req(base, "/v1/text", "POST", json.dumps({"text": "chyba"}).encode(), "application/json")
    assert code == 502 and b"model overloaded" in body


def test_busy_and_stop(env):
    base, _, _ = env
    out = {}
    t = threading.Thread(target=lambda: out.update(r=req(base, "/v1/text", "POST",
                                                          json.dumps({"text": "pomalu"}).encode(), "application/json", 40)))
    t.start()
    time.sleep(1.0)
    status = json.loads(req(base, "/v1/status")[1])
    assert status["busy"] is True and status["backend"] == "direct"
    assert req(base, "/v1/text", "POST", json.dumps({"text": "druhá"}).encode(), "application/json")[0] == 503
    assert req(base, "/v1/stop", "POST", b"")[1].strip() == b"stopped"
    t.join(10)
    assert out["r"][0] == 409


def test_persona_changes_prompt_and_voice(env):
    base, el, log = env
    # personas come in through the backend API (the HTTP route for them is a later step)
    import backends
    b = backends.DirectBackend(KEY, str(log.parent / "st"), eleven_url=el.url,
                               claude=str(log.parent / "claude"),
                               personas={"holly": {"system": "Jsi Holly.", "voice_id": "holly-voice"}})
    r = b.ask(text="kolik je hodin", persona="holly")
    assert r.code == 200
    args = claude_args(log)[-1]
    assert args[args.index("--append-system-prompt") + 1] == "Jsi Holly."
    assert el.tts_calls[-1][0].startswith("/v1/text-to-speech/holly-voice")


def test_direct_needs_a_key(tmp_path, monkeypatch):
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)
    tok = tmp_path / "t"
    tok.write_text(TOKEN)
    tok.chmod(0o600)
    with pytest.raises(SystemExit):
        gw.build_server(gw.parse_args(["--backend", "direct", "--token-file", str(tok),
                                       "--config-dir", str(tmp_path), "--objects-file", str(tmp_path / "o.json")]))
