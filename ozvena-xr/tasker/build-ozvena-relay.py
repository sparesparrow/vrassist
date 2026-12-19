#!/usr/bin/env python3
"""Build the Tasker project "Ozvena": task "OZ Relay" passes an Ozvena reading that arrived as a
Join command ("ozvena=:=<json>") to the relay on this phone (POST /ozvena/ingest on 127.0.0.1:8792).

  build-ozvena-relay.py OUT.prj.xml [--token-file F] [--port 8792]   real build (holds the token)
  build-ozvena-relay.py OUT.prj.xml --calibrate [--variable NAME]     offline variable check
  build-ozvena-relay.py --dry-run                                    fake token, XML to stdout

Import OUT.prj.xml in Tasker (long-press the Projects bar > Import). The profile that runs the task
is made in Tasker's UI, because plugin event XML is not hand-written here:
  Profile > Event > Plugin > Join > Command, Command filter "ozvena=:=*" > task "OZ Relay".

Which local variable holds the command text differs between Join versions, so the task looks at
several (CANDIDATES) for the prefix. --variable NAME also accepts bare JSON in this local. The request goes through
Tasker's JavaScriptlet shell() and toybox nc, and the body goes through a file, never through a
shell command line. Readings are untrusted data: the relay validates every message.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path

PROJECT = "Ozvena"
TASK = "OZ Relay"
TASK_ID = 9301
PORT = 8792
TIME = "1797600000000"
BODY_PREFIX = "/sdcard/Tasker/.ozvena-body-"
TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,128}$")
DEFAULT_TOKEN_FILE = Path(os.path.expanduser("~/.config/ozvena/relay-token"))
CANDIDATES = ["par1", "joincommand", "jcommand", "command", "jtext", "text",
              "jointext", "joincommand1", "joinaction", "jocomm", "jocomm1",
              "evtprm1", "evtprm2", "evtprm3", "evtprm4", "evtprm5", "evtprm6"]

COMMON = r"""
(function () {
var names = __NAMES__, selected = __VARIABLE__, prefix = "ozvena=:=";
function ozVar(name) {          // an unset local comes back undefined or as its own name
  var v; try { v = local(name); } catch (e) { v = ""; }
  v = (v === undefined || v === null) ? "" : String(v);
  return (v.charAt(0) === "%") ? "" : v;
}
function report(msg) { flash("Ozvena: " + msg); }
"""

CALIBRATE = r"""
var found = [];
for (var i = 0; i < names.length; i++) {
  var v = ozVar(names[i]).trim();
  if (v) found.push("%" + names[i] + (v.indexOf(prefix) === 0 ? " (příkaz)" :
                    v.charAt(0) === "{" ? " (JSON)" : " (jiné)"));
}
report(found.join(", ") || "Žádná proměnná. Zkontroluj seznam proměnných události.");
"""

FORWARD = r"""
var OZ = {token: __TOKEN__, port: __PORT__};
var data = "";
for (var i = 0; i < names.length && !data; i++) {
  var v = ozVar(names[i]).trim();
  if (v.indexOf(prefix) === 0) data = v.substring(prefix.length).trim();
  else if (names[i] === selected && v.charAt(0) === "{") data = v;
}
if (!data) return report("Chybí příkaz. Ověř filtr a proměnnou Join.");
try {
  if (JSON.parse(data).v !== 1) throw new Error();
} catch (e) { return report("Neplatná zpráva v1."); }
OZ.body = __BODY__ + Date.now() + "-" + Math.random().toString(36).slice(2) + ".json";
try {
  var len = unescape(encodeURIComponent(data)).length;
  var head = "POST /ozvena/ingest HTTP/1.0\\r\\nX-Token: " + OZ.token +
             "\\r\\nContent-Type: application/json\\r\\nContent-Length: " + len + "\\r\\n\\r\\n";
  if (len > 16384) return report("Příliš velká zpráva.");
  if (writeFile(OZ.body, data, false) === false) return report("Nelze zapsat soubor v Tasker.");
  var out = "";
  try { out = shell("{ printf '" + head + "'; cat '" + OZ.body + "'; rm -f '" + OZ.body + "'; } | nc -q 3 127.0.0.1 " + OZ.port, false, 15) || ""; } catch (e) { out = ""; }
  var m = out.match(/^HTTP\/1\.\d (\d{3})/);
  if (!m || m[1] !== "202") report(m ? "HTTP " + m[1] : "Zkontroluj relé a nc.");
} catch (e) { report("Zkontroluj oprávnění k souborům."); }
finally { try { deleteFile(OZ.body); } catch (e) {} }
"""


def sub(parent, tag, text=None, **attrs):
    e = ET.SubElement(parent, tag, {k: str(v) for k, v in attrs.items()})
    if text is not None:
        e.text = str(text)
    return e


def javascriptlet(task, n, code, timeout):
    a = sub(task, "Action", sr=f"act{n}", ve="7")
    sub(a, "code", "129")
    sub(a, "Str", code, sr="arg0", ve="3")
    sub(a, "Str", sr="arg1", ve="3")
    sub(a, "Int", sr="arg2", val=1)          # auto exit
    sub(a, "Int", sr="arg3", val=timeout)    # seconds


def js_for(token, port=PORT, variable=None, calibrate=False):
    names = ([variable] if variable else []) + (CANDIDATES if calibrate or not variable else [])
    js = COMMON + (CALIBRATE if calibrate else FORWARD) + "})();"
    return (js.replace("__TOKEN__", json.dumps(token)).replace("__PORT__", str(port))
            .replace("__BODY__", json.dumps(BODY_PREFIX)).replace("__VARIABLE__", json.dumps(variable))
            .replace("__NAMES__", json.dumps(list(dict.fromkeys(names)))).strip())


def build(token, port=PORT, variable=None, calibrate=False):
    if not calibrate and not TOKEN_RE.fullmatch(token):
        raise ValueError("token has unexpected characters or length")
    project, task, task_id = ("Ozvena Test", "OZ Calibrate", 9302) if calibrate else (PROJECT, TASK, TASK_ID)
    identity = "ozvena-tasker-test" if calibrate else "ozvena-tasker-project"
    root = ET.Element("TaskerData", sr="", dvi="1", tv="6.7.6-beta")
    proj = sub(root, "Project", sr="proj0", ve="2")
    sub(proj, "cdate", TIME)
    sub(proj, "id", str(uuid.uuid5(uuid.NAMESPACE_URL, identity)))
    sub(proj, "name", project)
    sub(proj, "tids", str(task_id))
    t = sub(root, "Task", sr=f"task{task_id}")
    for tag, val in (("cdate", TIME), ("edate", TIME), ("id", task_id), ("nme", task), ("pri", "100")):
        sub(t, tag, val)
    javascriptlet(t, 0, js_for(token, port, variable, calibrate), 20)
    return root


def to_xml(root: ET.Element) -> str:
    ET.indent(root, "\t")
    return ET.tostring(root, encoding="unicode") + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("out", nargs="?", help="output .prj.xml (mode 600)")
    ap.add_argument("--token-file", type=Path, default=DEFAULT_TOKEN_FILE)
    ap.add_argument("--port", type=int, default=PORT, help="relay ingest port (default 8792)")
    ap.add_argument("--dry-run", action="store_true", help="fake token, print the XML")
    ap.add_argument("--calibrate", action="store_true", help="show variable names only, no token or POST")
    ap.add_argument("--variable", help="Join local variable, with or without a leading %")
    a = ap.parse_args(argv)
    if not 1 <= a.port <= 65535:
        ap.error("invalid port")
    if a.variable is not None:
        a.variable = a.variable.removeprefix("%")
        if not re.fullmatch(r"[a-z][a-z0-9_]{1,63}", a.variable):
            ap.error("expected a local Tasker variable")
    token = "DRY-RUN-TOKEN-0123456789"
    if not a.dry_run:
        if not a.out or not a.out.endswith(".prj.xml"):
            ap.error("need OUT ending in .prj.xml")
        if not a.calibrate:
            try:
                token = a.token_file.read_text().strip()
            except OSError as e:
                sys.exit(f"no token: {e.strerror} (start the relay once)")
    xml = to_xml(build(token, a.port, a.variable, a.calibrate))
    if a.dry_run:
        sys.stdout.write(xml)
    else:
        # Android shared storage may ignore chmod. Never overwrite an existing export.
        try:
            with open(a.out, "x", encoding="utf-8", opener=lambda path, flags: os.open(path, flags, 0o600)) as f:
                f.write(xml)
        except OSError as e:
            sys.exit(f"cannot create {a.out}: {e.strerror}")
        print(f"wrote {a.out} ({'OZ Calibrate' if a.calibrate else TASK})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
