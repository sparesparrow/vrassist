"""apkguard against a real APK. Needs Android build-tools (apksigner, aapt2) and keytool.
Run: APK=pico-app/app/build/outputs/apk/release/app-release.apk python -m pytest -q scripts"""
import json
import os
import shutil
import subprocess

import pytest

import apkguard as g

APK = os.environ.get("APK", os.path.join(os.path.dirname(__file__), "..", "pico-app", "app", "build",
                                          "outputs", "apk", "release", "app-release.apk"))
try:
    g.tool("apksigner"), g.tool("aapt2")
    HAVE_TOOLS = True
except SystemExit:
    HAVE_TOOLS = False
pytestmark = pytest.mark.skipif(not (HAVE_TOOLS and os.path.isfile(APK) and shutil.which("keytool")),
                                reason="needs build-tools, keytool and a built APK")


@pytest.fixture
def apk(tmp_path):
    p = tmp_path / "app.apk"
    shutil.copy(APK, p)
    return str(p)


def test_unknown_package_is_rejected(apk, tmp_path):
    with pytest.raises(g.Rejected, match="not in the allowlist"):
        g.verify(apk, str(tmp_path / "none.json"))


def test_pin_then_verify(apk, tmp_path):
    src = tmp_path / "sources.json"
    i = g.pin(apk, "https://example.invalid/releases", str(src))
    assert i["package"] == "cz.sparesparrow.vrassist"
    data = json.loads(src.read_text())
    assert data["packages"][i["package"]]["certs"] == i["certs"]
    ok = g.verify(apk, str(src))
    assert ok["source"] == "https://example.invalid/releases" and len(ok["sha256"]) == 64


def test_empty_pin_list_rejects(apk):
    # the repo's own apk-sources.json ships without pins until the release key exists
    with pytest.raises(g.Rejected, match="not by a pinned certificate"):
        g.verify(apk, os.path.join(os.path.dirname(__file__), "..", "apk-sources.json"))


def test_tampered_apk_is_rejected(apk, tmp_path):
    src = tmp_path / "sources.json"
    g.pin(apk, "x", str(src))
    with open(apk, "r+b") as f:
        f.seek(os.path.getsize(apk) // 2)
        b = f.read(1)
        f.seek(-1, 1)
        f.write(bytes([b[0] ^ 0xFF]))
    with pytest.raises(g.Rejected, match="signature does not verify"):
        g.verify(apk, str(src))


def test_other_signer_is_rejected(apk, tmp_path):
    src = tmp_path / "sources.json"
    g.pin(apk, "x", str(src))
    ks = tmp_path / "other.keystore"
    subprocess.run(["keytool", "-genkeypair", "-keystore", str(ks), "-storepass", "secret1", "-alias", "o",
                    "-keypass", "secret1", "-keyalg", "RSA", "-keysize", "2048", "-validity", "365",
                    "-dname", "CN=Someone Else"], check=True, capture_output=True)
    resigned = tmp_path / "resigned.apk"
    subprocess.run([g.tool("apksigner"), "sign", "--ks", str(ks), "--ks-pass", "pass:secret1",
                    "--out", str(resigned), apk], check=True, capture_output=True)
    with pytest.raises(g.Rejected, match="not by a pinned certificate"):
        g.verify(str(resigned), str(src))


def test_cli_exit_codes(apk, tmp_path):
    assert g.main(["verify", apk, "--sources", str(tmp_path / "none.json")]) == 3
    src = tmp_path / "s.json"
    assert g.main(["pin", apk, "--source", "x", "--sources", str(src)]) == 0
    assert g.main(["verify", apk, "--sources", str(src)]) == 0
