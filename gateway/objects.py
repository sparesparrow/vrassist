"""Spatial objects for VR Assist: anchors the user places in the room, each with a type whose
prompt templates become the radial menu in the headset.

Storage: one JSON file (default ~/.config/vrassist/objects.json), written atomically.

    {"objects": {"<id>": {"id", "name", "type", "pose": {"p": [x,y,z], "r": [x,y,z,w]},
                          "props": {"mqtt_topic", "entity", "notes"}, "created", "updated"}},
     "usage":   {"<object id>:<prompt id>": count}}

Poses are in the headset's stage space (the play-area origin), so they survive restarts but move
if the boundary is redrawn. Prompt types live in types.json next to this file; a user file
(~/.config/vrassist/types.json) overrides or adds types.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")
NAME_CAP = 60
PROP_CAP = 300
PROPS = ("mqtt_topic", "entity", "notes")
MENU_SIZE = 5

CONTEXT_TEMPLATE = (
    "[VR Assist · objekt v prostoru]\n"
    "Uživatel v headsetu ukázal na objekt „{name}“ (typ: {type_label}).\n"
    "{props_lines}"
    "Ovládání: pokud je potřeba něco přepnout nebo nastavit, použij nástroj mqtt_publish "
    "na MQTT topic objektu (Zigbee2MQTT očekává JSON, např. {{\"state\": \"ON\"}}). "
    "Když topic chybí, neodhaduj ho a řekni to.\n"
    "Odpověz krátce a česky, odpověď se přečte nahlas.\n"
    "Požadavek: {request}"
)


class ObjectError(ValueError):
    pass


def load_types(user_dir: str | None = None) -> dict:
    with open(os.path.join(HERE, "types.json"), encoding="utf-8") as f:
        types = json.load(f)["types"]
    if user_dir:
        path = os.path.join(os.path.expanduser(user_dir), "types.json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                types.update(json.load(f).get("types", {}))
    return types


def _clean_text(v, cap: int) -> str:
    if v is None:
        return ""
    if not isinstance(v, str):
        raise ObjectError("text fields must be strings")
    v = " ".join(v.split())
    return v[:cap]


def _clean_pose(pose) -> dict:
    try:
        p = [float(x) for x in pose["p"]]
        r = [float(x) for x in pose.get("r", [0, 0, 0, 1])]
    except (KeyError, TypeError, ValueError):
        raise ObjectError('pose must be {"p": [x,y,z], "r": [x,y,z,w]}')
    if len(p) != 3 or len(r) != 4 or any(abs(x) > 100 for x in p):
        raise ObjectError("pose out of range")
    return {"p": [round(x, 4) for x in p], "r": [round(x, 5) for x in r]}


class Store:
    def __init__(self, path: str, types: dict):
        self.path = os.path.expanduser(path)
        self.types = types
        self.mu = threading.Lock()
        self.data = {"objects": {}, "usage": {}}
        if os.path.exists(self.path):
            with open(self.path, encoding="utf-8") as f:
                loaded = json.load(f)
            self.data["objects"] = loaded.get("objects", {})
            self.data["usage"] = loaded.get("usage", {})

    def _save(self) -> None:
        os.makedirs(os.path.dirname(self.path) or ".", exist_ok=True)
        tmp = f"{self.path}.{os.getpid()}.tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(self.data, f, ensure_ascii=False, indent=1)
        os.replace(tmp, self.path)

    # -- objects ------------------------------------------------------------------
    def menu(self, obj: dict) -> list[dict]:
        """The object's prompts, most used first (ties keep the template order)."""
        prompts = self.types.get(obj["type"], self.types["generic"])["prompts"]
        use = self.data["usage"]
        ranked = sorted(enumerate(prompts), key=lambda ip: (-use.get(f"{obj['id']}:{ip[1]['id']}", 0), ip[0]))
        return [{"id": p["id"], "label": p["label"]} for _, p in ranked[:MENU_SIZE]]

    def listing(self) -> dict:
        with self.mu:
            objs = [dict(o, menu=self.menu(o)) for o in self.data["objects"].values()]
        types = {k: {"label": v["label"], "color": v.get("color", "#8fe3c8")} for k, v in self.types.items()}
        return {"objects": sorted(objs, key=lambda o: o.get("created", 0)), "types": types}

    def put(self, obj_id: str | None, body: dict) -> dict:
        if not isinstance(body, dict):
            raise ObjectError("body must be a JSON object")
        with self.mu:
            if obj_id is None:
                obj_id = secrets.token_hex(4)
            if not ID_RE.match(obj_id):
                raise ObjectError("bad object id")
            old = self.data["objects"].get(obj_id)
            if old is None and len(self.data["objects"]) >= 200:
                raise ObjectError("too many objects")
            typ = body.get("type", old["type"] if old else "generic")
            if typ not in self.types:
                raise ObjectError(f"unknown type {typ!r}")
            now = int(time.time())
            obj = dict(old) if old else {"id": obj_id, "created": now, "props": {}}
            obj["type"] = typ
            if "name" in body or not old:
                name = _clean_text(body.get("name"), NAME_CAP)
                if not name:
                    n = sum(1 for o in self.data["objects"].values() if o["type"] == typ) + 1
                    name = f"{self.types[typ]['label']} {n}"
                obj["name"] = name
            if "pose" in body:
                obj["pose"] = _clean_pose(body["pose"])
            elif not old:
                raise ObjectError("a new object needs a pose")
            props = dict(obj.get("props", {}))
            for k in PROPS:
                if k in body.get("props", {}):
                    props[k] = _clean_text(body["props"][k], PROP_CAP)
            obj["props"] = {k: v for k, v in props.items() if v}
            obj["updated"] = now
            self.data["objects"][obj_id] = obj
            self._save()
            return dict(obj, menu=self.menu(obj))

    def delete(self, obj_id: str) -> bool:
        with self.mu:
            if self.data["objects"].pop(obj_id, None) is None:
                return False
            self.data["usage"] = {k: v for k, v in self.data["usage"].items() if not k.startswith(obj_id + ":")}
            self._save()
            return True

    def get(self, obj_id: str) -> dict:
        with self.mu:
            obj = self.data["objects"].get(obj_id)
        if obj is None:
            raise KeyError(obj_id)
        return obj

    # -- prompts ------------------------------------------------------------------
    def prompt_text(self, obj: dict, prompt_id: str | None = None, spoken: str | None = None) -> str:
        """Full text for the assistant: object context + the chosen template or what was said."""
        typ = self.types.get(obj["type"], self.types["generic"])
        if prompt_id is not None:
            tpl = next((p for p in typ["prompts"] if p["id"] == prompt_id), None)
            if tpl is None:
                raise ObjectError(f"unknown prompt {prompt_id!r} for type {obj['type']}")
            request = tpl["text"].format(name=obj["name"], type_label=typ["label"])
            with self.mu:
                key = f"{obj['id']}:{prompt_id}"
                self.data["usage"][key] = self.data["usage"].get(key, 0) + 1
                self._save()
        else:
            request = _clean_text(spoken, 2000)
            if not request:
                raise ObjectError("empty request")
        props = obj.get("props", {})
        labels = {"mqtt_topic": "MQTT topic", "entity": "Entita", "notes": "Poznámky"}
        lines = "".join(f"{labels[k]}: {props[k]}\n" for k in PROPS if props.get(k))
        if not props.get("mqtt_topic"):
            lines += "MQTT topic: není nastaven\n"
        return CONTEXT_TEMPLATE.format(name=obj["name"], type_label=typ["label"], props_lines=lines,
                                       request=request)
