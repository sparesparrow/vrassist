"""Starts a fake android-assistant trigger + the real gateway, then runs tests/smoke.gd headless.
Usage: python3 tests/run_smoke.py /path/to/godot"""
import os, subprocess, sys, tempfile, threading
HERE = os.path.dirname(os.path.abspath(__file__))
GW = os.path.join(HERE, "..", "..", "gateway")
sys.path.insert(0, GW)
import test_pico_gateway as t  # noqa: E402  (FakeTrigger, tokens)
import pico_gateway as gw      # noqa: E402

d = tempfile.mkdtemp()
audio = os.path.join(d, "VA"); os.mkdir(audio)
for n, v in (("tok", t.TOKEN), ("tt", t.TRIGGER_TOKEN)):
    p = os.path.join(d, n); open(p, "w").write(v); os.chmod(p, 0o600)
stt = os.path.join(d, "assistant.sh")
open(stt, "w").write('#!/bin/sh\necho "ztlum to prosim"\n'); os.chmod(stt, 0o755)
fake = t.FakeTrigger(audio)
mp3 = sys.argv[2] if len(sys.argv) > 2 else None
if mp3:  # a real mp3, so Godot can decode the reply
    fake.mp3 = open(mp3, "rb").read()
srv = gw.build_server(gw.parse_args(["--port", "0", "--token-file", d + "/tok", "--trigger-url", fake.url,
                                     "--trigger-token-file", d + "/tt", "--audio-dir", audio,
                                     "--objects-file", d + "/objects.json", "--config-dir", d, "--assistant", stt]))
threading.Thread(target=srv.serve_forever, daemon=True).start()
p = subprocess.run([sys.argv[1], "--headless", "--path", os.path.join(HERE, ".."), "-s", "tests/smoke.gd", "--",
                    f"--port={srv.server_address[1]}", f"--token={t.TOKEN}"], capture_output=True, text=True, timeout=120)
print("\n".join(l for l in (p.stdout + p.stderr).splitlines() if l.startswith(("ok", "FAIL", "mr smoke", "SCRIPT ERROR", "ERROR")) and "OpenXR" not in l))
sys.exit(p.returncode)
