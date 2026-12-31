#!/usr/bin/env python3
"""Would a restart of the server bring back what's running?

pm2 starts from its saved list, and that only changes when somebody saves it. An
app that was put right by hand comes back the old way, on whatever night the
server restarts.

  pm2 jlist | python3 scripts/saved-list.py ~/.pm2/dump.pm2

Prints "same", or each app and the names of what differs. Never a value: the list
holds settings.
"""
import json
import sys

START = ("pm_exec_path", "pm_cwd", "args", "node_args", "exec_interpreter", "exec_mode")
# These belong to whoever ran the command, and change with every login.
LOGIN = ("SSH_", "XDG_", "PM2_", "LESS", "LS_", "DBUS_")
LOGIN_NAMES = {"_", "SHLVL", "PWD", "OLDPWD", "TERM", "MAIL", "unique_id"}


def settings(app):
    return {
        k: v
        for k, v in (app.get("env") or {}).items()
        if not isinstance(v, dict) and k not in LOGIN_NAMES and not k.startswith(LOGIN)
    }


def differs(now, saved):
    a, b = settings(now), settings(saved)
    names = [k for k in START if now.get(k) != saved.get(k)]
    return names + sorted(k for k in a.keys() | b.keys() if a.get(k) != b.get(k))


raw = sys.stdin.read()
running = {
    p["name"]: p["pm2_env"]
    for p in json.loads(raw[raw.index("[{") :])
    if not p["pm2_env"].get("pmx_module")
}
with open(sys.argv[1], encoding="utf-8") as f:
    saved = {p["name"]: p for p in json.load(f)}

said = []
for name in sorted(running.keys() | saved.keys()):
    if name not in saved:
        said.append(f"{name} isn't in it")
    elif name not in running:
        said.append(f"{name} is in it and isn't running")
    elif names := differs(running[name], saved[name]):
        said.append(f"{name}: {', '.join(names)}")
print("; ".join(said) or "same")
