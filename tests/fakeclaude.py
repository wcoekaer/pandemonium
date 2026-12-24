#!/usr/bin/env python3
"""Stands in for the `claude` command: asks for trust, keeps the same files, answers every message with an echo."""
import json
import os
import re
import signal
import subprocess
import sys
import termios
import time
import tty
import uuid

HOME, RULE = os.environ["HOME"], "─" * 100
args = sys.argv[1:]
if "--bad" in open(os.path.join(HOME, "mode")).read():
    print("error: this account has no access")
    sys.exit(1)
sid = args[args.index("--resume" if "--resume" in args else "--session-id") + 1]
ROOT = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(HOME, ".claude")
given = sid if sid.endswith(".jsonl") else ""
sid = os.path.basename(sid)[:-6] if given else sid
folder = os.path.join(ROOT, "projects", re.sub(r"[^A-Za-z0-9]", "-", os.getcwd()))
folder = os.path.dirname(given) or folder
registry = os.path.join(ROOT, "sessions", "%d.json" % os.getpid())
os.makedirs(folder, exist_ok=True)
os.makedirs(os.path.dirname(registry), exist_ok=True)
name = args[args.index("--name") + 1] if "--name" in args else None
TOP = RULE[:60] + " %s ─" % name if name else RULE     # the real one writes the name there


def status(what, waiting=None):
    with open(registry + ".new", "w") as f:
        json.dump({"pid": os.getpid(), "sessionId": sid, "cwd": os.getcwd(), "status": what, "waitingFor": waiting, "name": name, "statusUpdatedAt": time.time() * 1000}, f)
    os.replace(registry + ".new", registry)


def write(kind, message):
    with open(os.path.join(folder, sid + ".jsonl"), "a") as f:
        f.write(json.dumps({"type": kind, "uuid": str(uuid.uuid4()), "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()), "cwd": os.getcwd(),
                            "origin": {"kind": "human"}, "message": message}, separators=(",", ":")) + "\n")


def draw(*rows):
    sys.stdout.write("\x1b[2J\x1b[H" + "\r\n".join(rows))
    sys.stdout.flush()


def choose(rows, options, foot):
    at = 0
    while True:
        draw(RULE, *rows, *[" %s %s" % ("❯" if i == at else " ", o) for i, o in enumerate(options)], foot)
        for part in os.read(0, 999).decode().replace("\x1bO", "\x1b[").split("\x1b"):
            at = min(at + 1, len(options) - 1) if part == "[B" else max(at - 1, 0) if part == "[A" else at
            if "\r" in part:
                return at


def leave(*_):
    os.unlink(registry)
    termios.tcsetattr(0, termios.TCSADRAIN, old)
    os._exit(0)


old = termios.tcgetattr(0)
signal.signal(signal.SIGTERM, leave)
tty.setraw(0)
sys.stdout.write("\x1b[?2004h")
if "trust" in open(os.path.join(HOME, "mode")).read() and "--resume" not in args:
    if choose([" Trust this folder?", " " + os.getcwd()], ["No, exit", "Yes, I trust this folder"], " enter to confirm · esc to cancel") == 0:
        termios.tcsetattr(0, termios.TCSADRAIN, old)
        sys.exit(0)
status("idle")
text = ""
while True:
    draw("⏺ Ready.", TOP, "❯ " + text.replace("\n", "\r\n  "), RULE, "  ? for shortcuts")
    data = os.read(0, 65536).decode()
    if "\x1b[200~" in data:
        text += data.split("\x1b[200~")[1].split("\x1b[201~")[0].replace("\r", "\n")
    elif "\r" in data and text:
        write("user", {"role": "user", "content": text})
        if "permission" in text:
            if "--settings" in args:                   # the real one tells its hooks before it asks
                for h in json.loads(args[args.index("--settings") + 1])["hooks"]["PermissionRequest"]:
                    subprocess.run(h["hooks"][0]["command"], shell=True, input=json.dumps({"tool_name": h["matcher"], "tool_input": {"command": "touch it"}}).encode(), check=True)
            status("waiting", "permission prompt")
            at = choose([" Bash command", "╌" * 40, " touch it", "╌" * 40, " Do you want to proceed?"], ["1. Yes", "2. No"], " tab to amend · esc to cancel")
            write("assistant", {"model": "claude-test", "content": [{"type": "text", "text": "You chose %d." % at}]})
        else:
            status("busy")
            write("assistant", {"model": "claude-test", "content": [{"type": "text", "text": "Echo: " + text + " " + " ".join(a for a in args if a.startswith("--") or a == "plan")}]})
        status("idle")
        text = ""
