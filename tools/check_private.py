#!/usr/bin/env python3
"""Refuses private data in files that git would publish. Runs before each commit and with the tests.

General patterns are below. Words of your own (host names, people) go one per line into
~/.config/pandemonium/private-words, which stays on your computer.
"""
import ipaddress
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATTERNS = {
    "a private key": r"-----BEGIN [A-Z ]*PRIVATE KEY",
    "a token": r"\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[bap]-[\w-]{10,}|AKIA[0-9A-Z]{16})",
    "an email address": r"\b[\w.+-]+@(?!(?:[\w-]+\.)*example\.(?:com|org|net)\b|github\.com\b|anthropic\.com\b)[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|dev|edu)\b",
    "a home folder": r"/(?:Users|home)/(?!demo\b|you\b|<)[a-z][\w.-]+",
    "a hardware address": r"\b(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\b",
}
ADDRESS = re.compile(r"(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])")
FINE = [ipaddress.ip_network(n) for n in ("127.0.0.0/8", "0.0.0.0/32", "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24")]
RANGES = {"10.0.0.0", "172.16.0.0", "192.168.0.0", "100.64.0.0", "169.254.0.0"}        # whole ranges say nothing about a network
SKIP = {"web/vendor", "web/fonts"}


def words():
    try:
        lines = Path(os.path.expanduser("~/.config/pandemonium/private-words")).read_text().splitlines()
        return [w.strip() for w in lines if w.strip() and not w.startswith("#")]
    except OSError:
        return []


def check(name, text, private):
    found = []
    for n, line in enumerate(text.splitlines(), 1):
        for what, pattern in PATTERNS.items():
            if re.search(pattern, line):
                found.append("%s:%d: %s" % (name, n, what))
        for a in ADDRESS.findall(line):
            try:
                if a not in RANGES and not any(ipaddress.ip_address(a) in net for net in FINE):
                    found.append("%s:%d: a network address" % (name, n))
            except ValueError:
                pass
        for w in private:
            if re.search(r"(?<![A-Za-z0-9])%s(?![A-Za-z0-9])" % re.escape(w), line, re.I):
                found.append("%s:%d: a private word" % (name, n))
    return found


def main():
    names = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, stdout=subprocess.PIPE, check=True).stdout.decode().splitlines()
    found, private = [], words()
    for name in names:
        path = ROOT / name
        if any(name.startswith(s + "/") for s in SKIP) or not path.is_file():
            continue
        try:
            found += check(name, path.read_text(encoding="utf-8"), private)
        except UnicodeDecodeError:
            continue
    print("\n".join(found) if found else "No private data in %d files." % len(names))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
