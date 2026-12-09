#!/usr/bin/env python3
"""apkguard: install APKs on the PICO only when they come from an approved source and are
signed by a pinned certificate. No app store involved.

  apkguard.py verify  <apk> [--sources apk-sources.json]     exit 0 = OK to install
  apkguard.py install <apk> [--serial S] [--sources ...]     verify, then adb install -r
  apkguard.py pin     <apk> --source URL [--sources ...]     add/extend the allowlist entry
                                                             (trust on first use: check the
                                                             fingerprint against the publisher first)
  apkguard.py info    <apk>                                  package, version, cert, sha256

apk-sources.json:
  {"packages": {"<package name>": {"source": "<where it comes from>",
                                   "certs": ["<signing cert SHA-256, lowercase hex>"],
                                   "note": "..."}}}

Checks, in order: apksigner verifies the signature (v2/v3, so the bytes are untouched since
signing); the package name is in the allowlist; the signing certificate is one of the pinned
ones. The APK's own SHA-256 is printed so it can be compared with a release's SHA256SUMS.
Needs apksigner and aapt2 (Android build-tools) on PATH or under $ANDROID_HOME/build-tools.
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SOURCES = os.path.join(HERE, "..", "apk-sources.json")


class Rejected(Exception):
    pass


def tool(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    for root in (os.environ.get("ANDROID_HOME"), os.environ.get("ANDROID_SDK_ROOT")):
        if root:
            cands = sorted(glob.glob(os.path.join(root, "build-tools", "*", name)))
            if cands:
                return cands[-1]
    raise SystemExit(f"apkguard: {name} not found (install Android build-tools or set ANDROID_HOME)")


def run(args: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, text=True)


def info(apk: str) -> dict:
    if not os.path.isfile(apk):
        raise Rejected(f"{apk}: no such file")
    with open(apk, "rb") as f:
        sha = hashlib.sha256(f.read()).hexdigest()
    v = run([tool("apksigner"), "verify", "--print-certs", apk])
    if v.returncode != 0:
        raise Rejected("signature does not verify: " + (v.stderr.strip().splitlines() or ["apksigner failed"])[-1])
    certs = re.findall(r"certificate SHA-256 digest: ([0-9a-f]{64})", v.stdout)
    if not certs:
        raise Rejected("no signing certificate found")
    b = run([tool("aapt2"), "dump", "badging", apk])
    m = re.search(r"package: name='([^']+)' versionCode='([^']*)' versionName='([^']*)'", b.stdout)
    if not m:
        raise Rejected("cannot read the package name")
    return {"apk": apk, "package": m.group(1), "version_code": m.group(2), "version_name": m.group(3),
            "certs": sorted(set(certs)), "sha256": sha}


def load_sources(path: str) -> dict:
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f).get("packages", {})
    except FileNotFoundError:
        return {}


def verify(apk: str, sources_path: str) -> dict:
    i = info(apk)
    entry = load_sources(sources_path).get(i["package"])
    if entry is None:
        raise Rejected(f"{i['package']} is not in the allowlist ({os.path.basename(sources_path)})")
    pinned = {c.lower().replace(":", "") for c in entry.get("certs", [])}
    if not set(i["certs"]) & pinned:
        raise Rejected(f"{i['package']} is signed by {i['certs'][0][:16]}…, not by a pinned certificate")
    i["source"] = entry.get("source", "")
    return i


def pin(apk: str, source: str, sources_path: str) -> dict:
    i = info(apk)
    data = {"packages": load_sources(sources_path)}
    e = data["packages"].setdefault(i["package"], {"source": source, "certs": []})
    e["source"] = source or e.get("source", "")
    for c in i["certs"]:
        if c not in e["certs"]:
            e["certs"].append(c)
    with open(sources_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    return i


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="verify and install APKs against a pinned allowlist")
    p.add_argument("cmd", choices=("verify", "install", "pin", "info"))
    p.add_argument("apk")
    p.add_argument("--sources", default=DEFAULT_SOURCES)
    p.add_argument("--source", default="", help="for pin: where the APK came from")
    p.add_argument("--serial", default=os.environ.get("ANDROID_SERIAL"))
    p.add_argument("--json", action="store_true")
    a = p.parse_args(argv)
    try:
        if a.cmd == "info":
            out = info(a.apk)
        elif a.cmd == "pin":
            out = pin(a.apk, a.source, a.sources)
        else:
            out = verify(a.apk, a.sources)
    except Rejected as e:
        print(f"REJECTED {a.apk}: {e}", file=sys.stderr)
        return 3
    if a.json:
        print(json.dumps(out))
    else:
        print(f"{a.cmd.upper() if a.cmd != 'verify' else 'OK'} {out['package']} {out['version_name']} "
              f"({out['version_code']}) cert {out['certs'][0][:16]}… sha256 {out['sha256'][:16]}…")
    if a.cmd == "install":
        adb = [shutil.which("adb") or "adb"] + (["-s", a.serial] if a.serial else [])
        r = run(adb + ["install", "-r", a.apk])
        print((r.stdout + r.stderr).strip())
        return 0 if r.returncode == 0 and "Success" in r.stdout else 4
    return 0


if __name__ == "__main__":
    sys.exit(main())
