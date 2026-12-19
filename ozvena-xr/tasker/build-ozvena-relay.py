#!/usr/bin/env python3
"""Build the Tasker project "Ozvena": task "OZ Relay" passes an Ozvena reading that arrived as a
Join command ("ozvena=:=<json>") to the relay on this phone (POST /ozvena/ingest on 127.0.0.1:8792).

  build-ozvena-relay.py OUT.prj.xml [--token-file F] [--port 8792]   real build (holds the token)
  build-ozvena-relay.py --dry-run                                      fake token, XML to stdout

Import OUT.prj.xml in Tasker (long-press the Projects bar > Import). The profile that runs the task
is made in Tasker's UI, because plugin event XML is not hand-written here:
  Profile > Event > Plugin > Join > Command, Command filter "ozvena=:=" > task "OZ Relay".

Which local variable holds the command text differs between Join versions, so the task looks at
several (CANDIDATES) and takes the first that contains "ozvena=:=". The request goes through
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
BODY_FILE = "/sdcard/Tasker/.ozvena-body.json"
TOKEN_RE = re.compile(r"^[A-Za-z0-9_-]{16,128}$")
DEFAULT_TOKEN_FILE = Path(os.path.expanduser("~/.config/ozvena/relay-token"))
CANDIDATES = ["par1", "joincommand", "jcommand", "command", "jtext", "text",
              "evtprm1", "evtprm2", "evtprm3"]

JS = r"""
var OZ = {token: __TOKEN__, port: __PORT__, body: __BODY__, names: __NAMES__};
function ozVar(name) {          // an unset local comes back undefined or as its own name
  var v; try { v = local(name); } catch (e) { v = ""; }
  v = (v === undefined || v === null) ? "" : String(v);
  return (v.charAt(0) === "%") ? "" : v;
}
var data = "";
for (var i = 0; i < OZ.names.length && !data; i++) {
  var v = ozVar(OZ.names[i]), at = v.indexOf("ozvena=:=");
  if (at >= 0) data = v.substring(at + 9);
}
if (data) {
  var len = unescape(encodeURIComponent(data)).length;
  var head = "POST /ozvena/ingest HTTP/1.0\\r\\nX-Token: " + OZ.token +
             "\\r\\nContent-Type: application/json\\r\\nContent-Length: " + len + "\\r\\n\\r\\n";
  writeFile(OZ.body, data, false);
  var out = "";
  try { out = shell("{ printf '" + head + "'; cat '" + OZ.body + "'; rm -f '" + OZ.body + "'; } | nc -q 3 127.0.0.1 " + OZ.port, false, 15) || ""; } catch (e) { out = ""; }
  var m = out.match(/^HTTP\/1\.\d (\d{3})/);
  if (!m || m[1] != "202") { try { flash("Ozvena relay: " + (m ? m[1] : "not running")); } catch (e) {} }
}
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


def js_for(token: str, port: int = PORT) -> str:
    return (JS.replace("__TOKEN__", json.dumps(token)).replace("__PORT__", str(int(port)))
            .replace("__BODY__", json.dumps(BODY_FILE)).replace("__NAMES__", json.dumps(CANDIDATES))).strip()


def build(token: str, port: int = PORT) -> ET.Element:
    if not TOKEN_RE.match(token):
        raise ValueError("token has unexpected characters or length")
    root = ET.Element("TaskerData", sr="", dvi="1", tv="6.7.6-beta")
    proj = sub(root, "Project", sr="proj0", ve="2")
    sub(proj, "cdate", TIME)
    sub(proj, "id", str(uuid.uuid5(uuid.NAMESPACE_URL, "ozvena-tasker-project")))
    sub(proj, "name", PROJECT)
    sub(proj, "tids", str(TASK_ID))
    t = sub(root, "Task", sr=f"task{TASK_ID}")
    for tag, val in (("cdate", TIME), ("edate", TIME), ("id", TASK_ID), ("nme", TASK), ("pri", "100")):
        sub(t, tag, val)
    javascriptlet(t, 0, js_for(token, port), 20)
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
    a = ap.parse_args(argv)
    if a.dry_run:
        sys.stdout.write(to_xml(build("DRY-RUN-TOKEN-0123456789", a.port)))
        return 0
    if not a.out or not a.out.endswith(".prj.xml"):
        ap.error("need OUT ending in .prj.xml (Tasker's importer goes by the extension)")
    try:
        token = a.token_file.read_text().strip()
    except OSError as e:
        sys.exit(f"no token: {a.token_file}: {e.strerror} (start the relay once: node relay/ozvena-relay.mjs)")
    out = Path(a.out)
    out.touch(mode=0o600)
    out.chmod(0o600)
    out.write_text(to_xml(build(token, a.port)))
    print(f"wrote {out} (project '{PROJECT}', task '{TASK}', relay port {a.port})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
