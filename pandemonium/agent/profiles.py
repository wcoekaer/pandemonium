"""Several accounts on one machine, side by side.

A profile is a name, such as work, with folders of its own: ~/.claude-work for Claude Code and ~/.codex-work for Codex. Each has
its own sign-in and budget. Folders you made yourself by these names count too. The profile without a name is the usual one.

Everything else stays your one home folder, so git, SSH and your shell work the same in every profile.
"""

import glob
import json
import os
import re
import shutil

from . import text as T
from .mux import Refused

NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,23}\Z")
MARKS = {"claude": (".claude.json", ".credentials.json"), "codex": ("config.toml", "auth.json", "installation_id")}
# Claude: the conversations and what you set up are the same for all accounts, so a session can go on with another one.
CLAUDE = ("projects", "file-history", "plans", "skills", "plugins", "agents", "commands", "rules", "output-styles", "keybindings.json")
# Codex keeps its conversations in a database that only one service may use, so they stay with the account.
CODEX = ("AGENTS.md", "skills", "rules", "prompts")


def folder(home, tool, name):
    if name and not NAME.match(name):
        raise Refused("A profile's name has small letters, digits and dashes, at most 24.")
    return os.path.join(home, "." + tool + ("-" + name if name else ""))


def found(home, tool):
    """The names of the profiles there are. The usual one comes first and is always there."""
    out = [""]
    for path in sorted(glob.glob(os.path.join(glob.escape(home), "." + tool + "-*"))):
        name = os.path.basename(path)[len(tool) + 2:]
        if NAME.match(name) and any(os.path.exists(os.path.join(path, x)) for x in MARKS[tool]):
            out.append(name)
    return out


def variables(home, tool, name):
    """What makes the tool use a profile."""
    if not name:
        return {}
    path = folder(home, tool, name)
    if tool == "codex":
        return {"CODEX_HOME": path}
    # Without the second one, a profile that is not signed in would quietly use the sign-in of Anthropic's own command line tool.
    return {"CLAUDE_CONFIG_DIR": path, "ANTHROPIC_CONFIG_DIR": os.path.join(path, "anthropic")}


def command(home, tool, name, words):
    more = variables(home, tool, name)
    return (["env"] + ["%s=%s" % x for x in more.items()] if more else []) + list(words)


def write(path, text):
    with open(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as f:
        f.write(text)


def create(home, tool, name):
    """Makes a profile, ready to sign in to. What is there already is left alone."""
    if not name:
        raise Refused("Give the profile a name, such as work.")
    path, usual = folder(home, tool, name), folder(home, tool, "")
    if name in found(home, tool):
        raise Refused("There is a profile named %s already." % name)
    os.makedirs(path, mode=0o700, exist_ok=True)
    if os.listdir(path):
        raise Refused("%s is there already and holds something else." % T.short(path))
    if tool == "claude":
        os.makedirs(os.path.join(usual, "projects"), mode=0o700, exist_ok=True)
        old = T.load(os.path.join(home, ".claude.json"))
        for x in ("settings.json", "settings.local.json"):
            if os.path.exists(os.path.join(usual, x)):
                shutil.copyfile(os.path.join(usual, x), os.path.join(path, x))
                os.chmod(os.path.join(path, x), 0o600)
        if os.path.exists(os.path.join(usual, "CLAUDE.md")):
            write(os.path.join(path, "CLAUDE.md"), "@%s\n" % os.path.join(usual, "CLAUDE.md"))
    elif os.path.exists(os.path.join(usual, "config.toml")):
        shutil.copyfile(os.path.join(usual, "config.toml"), os.path.join(path, "config.toml"))
        os.chmod(os.path.join(path, "config.toml"), 0o600)
    for x in CLAUDE if tool == "claude" else CODEX:
        if os.path.exists(os.path.join(usual, x)):
            os.symlink(os.path.join(usual, x), os.path.join(path, x))
    # Last, because this is what makes it a profile.
    if tool == "claude":
        write(os.path.join(path, ".claude.json"), json.dumps(dict({"hasCompletedOnboarding": True}, **{k: old[k] for k in ("mcpServers",) if old.get(k)})))
    elif not os.path.exists(os.path.join(path, "config.toml")):
        write(os.path.join(path, "config.toml"), "")
    return path


def shell(home, tool, name, words=""):
    """What to type in any shell to use a profile."""
    return " ".join(["%s=%s" % (k, T.short(v)) for k, v in variables(home, tool, name).items()] + [tool] + ([words] if words else []))
