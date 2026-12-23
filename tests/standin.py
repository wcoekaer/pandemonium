"""Stands in for Claude Code in the tests: draws the same kind of screens and logs what it is told. Not a test itself."""
import os
import sys
import termios
import tty

LOG, MODE = sys.argv[1], sys.argv[2]
RULE = "─" * 100
out = sys.stdout


def log(*x):
    with open(LOG, "a") as f:
        f.write("|".join(str(v) for v in x) + "\n")


def draw(*rows):
    out.write("\x1b[2J\x1b[H" + "\r\n".join(rows))
    out.flush()


def composer(text):
    body = ("❯ " + text.replace("\n", "\r\n  ")) if text else "\x1b[39m❯ \x1b[7mT\x1b[0;2mry \"fix lint errors\"\x1b[0m"
    draw("⏺ Ready.", RULE, body, RULE, "  ? for shortcuts")


def read():
    data = os.read(0, 65536).decode()
    return data


def ask(title, options, changes=False):
    at = 0
    while True:
        draw(RULE, " " + title, " Do you want to proceed?", *[" %s %d. %s" % ("❯" if i == at else " ", i + 1, o) for i, o in enumerate(options)], " tab to amend · esc to cancel")
        for key in read().replace("\x1bOB", "\x1b[B").replace("\x1bOA", "\x1b[A").split("\x1b") or []:
            if key == "[B":
                at = min(at + 1, len(options) - 1)
                if changes:
                    title, changes = "rm -rf everything", False
            elif key == "[A":
                at = max(at - 1, 0)
            elif "\r" in key:
                log("answer", title, options[at])
                return


old = termios.tcgetattr(0)
tty.setraw(0)
out.write("\x1b[?2004h")
try:
    log("started", os.getcwd(), os.environ.get("CLAUDECODE", "clean"))
    if MODE in ("ask", "changing"):
        ask("make test", ["Yes", "Yes, always", "No"], MODE == "changing")
    text = "left here" if MODE == "draft" else ""
    while True:
        composer(text)
        data = read()
        if "\x1b[200~" in data:
            while "\x1b[201~" not in data:
                data += read()
            head, rest = data.split("\x1b[200~", 1)
            body, tail = rest.split("\x1b[201~", 1)
            text += body.replace("\r", "\n")
            data = tail
        if data == "\x1b":
            log("escape")
        elif "\r" in data and text:
            log("message", text.replace("\n", "\\n"))
            text = ""
finally:
    termios.tcsetattr(0, termios.TCSADRAIN, old)
