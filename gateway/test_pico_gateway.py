"""Offline tests: a fake http_trigger stands in for android-assistant.  Run: python -m pytest -q"""
import http.client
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
        self.mp3 = b"ID3fake-mp3"  # tests/run_smoke.py puts a real mp3 here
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
                    f.write(outer.mp3)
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
    stt = tmp_path / "assistant.sh"
    stt.write_text('#!/bin/sh\n[ "$1" = --transcribe-only ] || exit 9\n'
                   'case "$(cat "$2")" in *silence*) exit 3;; esac\necho "ztlum to prosim {x}"\n')
    stt.chmod(0o755)
    args = gw.parse_args(["--port", "0", "--allowed-hosts", "127.0.0.1,phone.tail.ts.net",
                          "--token-file", str(tok), "--trigger-url", fake.url,
                          "--trigger-token-file", str(ttok), "--audio-dir", str(audio), "--max-mb", "1",
                          "--config-dir", str(tmp_path / "conf"), "--objects-file", str(tmp_path / "conf" / "objects.json"),
                          "--assistant", str(stt)])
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
    assert code == 200 and set(s) == {"phase", "busy", "heard", "reply", "session_age_s", "backend"} and s["backend"] == "trigger"


def test_rejects_wrong_type_and_oversize(env):
    base, fake, _ = env
    assert req(base, "/v1/turn", "POST", b"x", {"Content-Type": "text/plain"})[0] == 415
    try:  # the gateway answers 413 without reading the body, so the client may see a reset instead
        assert req(base, "/v1/turn", "POST", b"x" * (1024 * 1024 + 1), {"Content-Type": "audio/wav"})[0] == 413
    except (urllib.error.URLError, ConnectionError, http.client.HTTPException) as e:
        reason = getattr(e, "reason", e)
        assert isinstance(reason, (ConnectionError, http.client.HTTPException))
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


# -- spatial objects -----------------------------------------------------------------
POSE = {"p": [1.2, 1.0, -0.8], "r": [0, 0, 0, 1]}


def jreq(base, path, method="GET", obj=None):
    body = json.dumps(obj).encode() if obj is not None else None
    code, raw, _ = req(base, path, method, body, {"Content-Type": "application/json"})
    try:
        return code, json.loads(raw)
    except json.JSONDecodeError:
        return code, raw.decode()


def test_object_lifecycle_and_menu(env):
    base, _, _ = env
    code, lamp = jreq(base, "/v1/objects", "POST", {"type": "light", "pose": POSE, "props": {"mqtt_topic": "zigbee2mqtt/lampa/set"}})
    assert code == 201 and lamp["name"] == "Světlo 1" and lamp["props"]["mqtt_topic"] == "zigbee2mqtt/lampa/set"
    assert [m["id"] for m in lamp["menu"]][:2] == ["toggle", "evening"]
    code, upd = jreq(base, f"/v1/objects/{lamp['id']}", "PUT", {"name": "  Lampa   u gauče ", "pose": {"p": [0, 1, 0]}})
    assert code == 200 and upd["name"] == "Lampa u gauče" and upd["pose"]["r"] == [0, 0, 0, 1]
    code, listing = jreq(base, "/v1/objects")
    assert code == 200 and len(listing["objects"]) == 1 and "light" in listing["types"]
    assert jreq(base, f"/v1/objects/{lamp['id']}", "DELETE")[0] == 200
    assert jreq(base, f"/v1/objects/{lamp['id']}", "DELETE")[0] == 404


def test_object_validation(env):
    base, _, _ = env
    assert jreq(base, "/v1/objects", "POST", {"type": "light"})[0] == 400              # no pose
    assert jreq(base, "/v1/objects", "POST", {"type": "toaster", "pose": POSE})[0] == 400
    assert jreq(base, "/v1/objects", "POST", {"type": "light", "pose": {"p": [1e6, 0, 0]}})[0] == 400
    assert jreq(base, "/v1/objects/zz", "PUT", {"name": "x"})[0] == 404
    assert req(base, "/v1/objects", headers={"Authorization": ""})[0] == 401


def test_menu_prompt_sends_context_and_learns_order(env):
    base, fake, _ = env
    _, lamp = jreq(base, "/v1/objects", "POST", {"name": "Lampa", "type": "light", "pose": POSE,
                                                 "props": {"mqtt_topic": "zigbee2mqtt/lampa/set"}})
    for _ in range(2):
        code, body, headers = req(base, f"/v1/objects/{lamp['id']}/ask", "POST",
                                  json.dumps({"prompt": "music"}).encode(), {"Content-Type": "application/json"})
        assert code == 200 and body.startswith(b"ID3")
    text = fake.calls[0][1]["text"]
    assert "„Lampa“" in text and "zigbee2mqtt/lampa/set" in text and "mqtt_publish" in text
    assert "Vyber barvu pro Lampa" in text
    _, listing = jreq(base, "/v1/objects")
    assert listing["objects"][0]["menu"][0]["id"] == "music"   # most used first
    assert req(base, f"/v1/objects/{lamp['id']}/ask", "POST", json.dumps({"prompt": "nope"}).encode(),
               {"Content-Type": "application/json"})[0] == 400


def test_object_ask_audio_transcribes_then_asks(env):
    base, fake, audio = env
    _, spk = jreq(base, "/v1/objects", "POST", {"type": "speaker", "pose": POSE})
    code, _, headers = req(base, f"/v1/objects/{spk['id']}/ask-audio", "POST", b"RIFF voice", {"Content-Type": "audio/wav"})
    assert code == 200
    assert unquote(headers["X-Heard"]) == "ztlum to prosim {x}"
    text = fake.calls[-1][1]["text"]
    assert "Požadavek: ztlum to prosim {x}" in text and "MQTT topic: není nastaven" in text
    assert not any(n.startswith("in-") for n in os.listdir(audio / "pico"))
    code, _, _ = req(base, f"/v1/objects/{spk['id']}/ask-audio", "POST", b"RIFF silence", {"Content-Type": "audio/wav"})
    assert code == 422


def test_objects_persist(env, tmp_path):
    base, _, _ = env
    jreq(base, "/v1/objects", "POST", {"type": "door", "pose": POSE})
    import objects
    st = objects.Store(str(tmp_path / "conf" / "objects.json"), objects.load_types(None))
    assert [o["type"] for o in st.data["objects"].values()] == ["door"]
    assert oct(os.stat(tmp_path / "conf" / "objects.json").st_mode & 0o777) == "0o600"
