"""Whether a command only reads, builds or tests.

The first officer may answer nothing else. So this is a list of what is allowed, not of what is forbidden:
a command that is not understood completely, word for word, is not harmless.
"""

import os
import re

SECRET = re.compile(r"(?i)\.env\b|\.(pem|key|p12|pfx|jks|kdbx?|keystore|ppk|asc|gpg)\b|id_(rsa|dsa|ecdsa|ed25519)|credential|secret|passw|token|\.(ssh|aws|oci|gnupg|kube|docker|netrc|npmrc|pypirc|pgpass|claude|codex)\b|wallet|keychain|auth\.json|shadow|private")
RISKY = re.compile(r"(?i)deploy|publi|releas|push|upload|install|clean|prod|reset|drop|migrat|delet|remov|seed|destroy|sign|notar|archive|exec|send|mail")
QUIET = re.compile(r"(?:[12]?>&[12]|&>\s*/dev/null|[12]?>\s*/dev/null)(?=$|[\s;|&])")
TARGET = re.compile(r"^(test|tests|check|lint|build|all|compile|typecheck|type-check|unit|vet|verify|coverage)([-_:.][A-Za-z0-9]+)*\Z")
PLAIN = re.compile(r"^-{0,2}[\w@%+=:,./\[\]*-]*\Z")


class No(Exception):
    pass


class Word(str):
    glob = False                        # an unquoted * or ?: the shell puts file names there


def split(command):
    """The simple commands in a line, each a list of words. Raises No for everything that needs a real shell to understand."""
    out, words, now, glob, i = [], [], None, False, 0

    def end():
        nonlocal now, glob
        if now is not None:
            w = Word(now)
            w.glob = glob
            words.append(w)
        now, glob = None, False
    while i < len(command):
        c = command[i]
        if c in " \t":
            end()
        elif command.startswith("\\\n", i):
            i += 1
        elif c == "'":
            j = command.find("'", i + 1)
            if j < 0:
                raise No("a quote stays open")
            now, i = (now or "") + command[i + 1:j], j
        elif c == '"':
            j, text = i + 1, ""
            while True:
                if j >= len(command):
                    raise No("a quote stays open")
                d = command[j]
                if d == '"':
                    break
                if d in "$`":
                    raise No("it puts in the result of something else")
                if d == "\\":
                    j += 1
                    d = command[j:j + 1] if command[j:j + 1] in ('"', "\\") else "\\" + command[j:j + 1]
                    if d in ("\\$", "\\`", "\\\n"):
                        raise No("it has an unusual character")
                text += d
                j += 1
            now, i = (now or "") + text, j
        elif c == "\\":
            d = command[i + 1:i + 2]
            if not d or d not in ".()*?[]|+ '\"&;/":
                raise No("it has an unusual character")
            now, i = (now or "") + d, i + 1
        elif (now is None or now in ("1", "2")) and QUIET.match(command, i - len(now or "")):
            m = QUIET.match(command, i - len(now or ""))
            now, i = None, m.end() - 1
        elif c in "&|;":
            end()
            two = command[i:i + 2]
            if two in ("&&", "||"):
                i += 1
            elif c == "&" or two == "|&":
                raise No("it goes on in the background")
            out.append(words)
            words = []
        elif c in "$`<>(){}\n\r#!~^=" and (c not in "#!~^=" or now is None) or ord(c) < 32:
            raise No("it does more than run a command")
        else:
            glob = glob or c in "*?["
            now = (now or "") + c
        i += 1
    end()
    out.append(words)
    if out and not out[-1] and command.rstrip().endswith(";"):
        out.pop()
    if not out or not all(out):
        raise No("it is not complete")
    return out


def flags(args):
    return [a for a in args if a.startswith("-") and a != "-"]


def rest(args):
    return [a for a in args if not a.startswith("-") or a == "-"]


def none(args, *bad):
    """None of these options, also not shortened (--outp) or joined with others (-uo)."""
    for a in args:
        name = a.split("=")[0]
        for b in bad:
            if a == b or b.startswith("--") and len(name) > 2 and name.startswith("--") and (name.startswith(b) or b.startswith(name)) or len(b) == 2 and re.match(r"^-\w*%s" % b[1], a):
                raise No("%s can change something" % a)


def simple(args):
    for a in args:
        if not PLAIN.match(a) or RISKY.search(a):
            raise No("%s is not something I know" % a)


READ = {
    "ls": (), "pwd": (), "cat": (), "nl": (), "wc": (), "head": (), "cut": (), "tr": (), "diff": (), "cmp": (), "comm": (), "file": ("-C", "-m"), "stat": (), "du": (), "df": (), "which": (),
    "echo": (), "printf": (), "true": (), "false": (), "test": (), "basename": (), "dirname": (), "realpath": (), "readlink": (), "tac": (), "rev": (), "seq": (), "paste": (), "fold": (), "column": (),
    "md5": (), "md5sum": (), "shasum": (), "sha256sum": (), "strings": (), "uname": (), "tail": ("-f", "-F", "--follow", "--retry"), "grep": (), "egrep": (), "fgrep": (), "rg": ("--pre", "--hostname-bin"),
    "sort": ("-o", "--output", "-T", "--temporary-directory", "--compress-program"), "tree": ("-o", "-R"), "jq": ("-f", "--from-file", "-L"),
}
GIT = {"status", "log", "diff", "show", "rev-parse", "ls-files", "ls-tree", "blame", "describe", "shortlog", "rev-list", "cat-file", "merge-base", "name-rev", "grep", "count-objects"}


def git(args):
    args = list(args)
    while args and args[0] in ("--no-pager", "-C"):
        if args.pop(0) == "-C":
            if not args:
                raise No("it is not complete")
            args.pop(0)
    if not args:
        raise No("it is not complete")
    what, args = args[0], args[1:]
    none(args, "--output", "--ext-diff", "--textconv", "--open-files-in-pager", "-O", "--exec", "--upload-pack", "--filters")
    if what in GIT:
        return
    look = {"branch": r"^(-a|-r|-v|-vv|--list|--show-current|--all)\Z", "tag": r"^(-l|--list)\Z", "remote": r"^(-v|--verbose)\Z"}
    if what in look and all(re.match(look[what], a) for a in args):
        return
    if (what, args[0] if args else "") in (("stash", "list"), ("stash", "show"), ("worktree", "list")):
        return
    raise No("git %s can change something" % what)


def sed(args):
    if not args or args[0] != "-n" or len(args) < 2 or not re.match(r"^\s*\d+(,(\d+|\$))?p(;\s*\d+(,(\d+|\$))?p)*\s*\Z", args[1]) or flags(args[2:]):
        raise No("sed can change files")


def find(args):
    if any(getattr(a, "glob", False) for a in args):
        raise No("it needs quotes around its pattern")
    known = {"-name", "-iname", "-path", "-ipath", "-type", "-maxdepth", "-mindepth", "-size", "-mtime", "-mmin", "-newer", "-not", "-o", "-a", "-or", "-and", "-prune", "-print", "-print0", "-empty", "-regex", "-iregex", "-E", "-H", "-L", "-xdev", "-ls", "(", ")", "!"}
    for a in flags(args):
        if a not in known and not re.match(r"^-\d+[kMGcwmhd]?\Z", a):
            raise No("find %s can change something" % a)


def make(args):
    it, some = iter(args), False
    for a in it:
        some = some or bool(TARGET.match(a))
        if a == "-C":
            next(it, None)
        elif not re.match(r"^(-j\d*|-s|-k|-n|--no-print-directory|\d+)\Z", a) and (not TARGET.match(a) or RISKY.search(a)):
            raise No("I do not know what %s does" % a)
    if not some:
        raise No("I do not know what that does")


def package(args):
    """npm, pnpm, yarn, bun"""
    args = [a for a in args if a not in ("-s", "--silent")]
    if args[:1] in (["ls"], ["list"], ["outdated"], ["--version"], ["-v"]) and len(args) < 3:
        return simple(args)
    if args[:1] == ["run"] or args[:1] == ["run-script"]:
        args = args[1:]
    if not args or not (args[0] == "t" or TARGET.match(args[0])):
        raise No("I do not know what that script does")
    simple(args)


def python(args):
    args = list(args)
    while args and args[0] in ("-I", "-B", "-u", "-s", "-E", "-q"):
        args.pop(0)
    if args == ["--version"] or args == ["-V"]:
        return
    if len(args) < 2 or args[0] != "-m" or args[1] not in ("pytest", "unittest", "mypy", "flake8", "ruff", "black", "py_compile", "compileall"):
        raise No("I cannot tell what that Python code does")
    if args[1] in PROGRAM:
        return PROGRAM[args[1]](args[2:])
    simple(args[2:])


def pytest(args):
    none(args, "--basetemp", "--pdbcls", "--override-ini", "-o")
    words = [a for i, a in enumerate(args) if not (i and args[i - 1] in ("-k", "-m"))]
    simple(words)
    for a in args:
        if not re.match(r"^[\w\s@%+=:,./\[\]()*-]*\Z", a):
            raise No("%s is not something I know" % a)


def only(*first, bad=(), need=()):
    def check(args):
        if first and (not args or args[0] not in first):
            raise No("I only know %s" % ", ".join(first))
        none(args, *bad)
        if any(n not in args for n in need):
            raise No("without %s it changes files" % need[0])
        simple(args[1:] if first else args)
    return check


def maven(args):
    for a in args:
        if not re.match(r"^(test|compile|verify|package|validate|test-compile|-q|-B|-o|-am|-e|-pl|[\w,:/-]+(?<!install)|-D(test|it\.test)=[\w.#*+,!-]+|-DskipTests(=true)?|-Dsurefire\.[\w.]+=\w+)\Z", a) or ":" in a and not a.startswith(":") or RISKY.search(a):
            raise No("I do not know what %s does" % a)
    if not any(a in ("test", "compile", "verify", "package", "validate", "test-compile") for a in args):
        raise No("I do not know what that does")


def gradle(args):
    for a in args:
        if not re.match(r"^((:?[\w-]+:)*(test|build|check|lint|assemble|compile|bundle)\w*|:[\w-]+:?|-q|--offline|--stacktrace|--no-daemon|--console=plain|--tests|[\w.*]+)\Z", a) or RISKY.search(a):
            raise No("I do not know what %s does" % a)
    if not any(re.match(r"^(:?[\w-]+:)*(test|build|check|lint|assemble|compile|bundle)\w*\Z", a) for a in args) or any(re.match(r"^[a-z]\w*\Z", a) and not re.match(r"^(test|build|check|lint|assemble|compile|bundle)", a) for a in args):
        raise No("I do not know what that does")


def xcode(args):
    for a in args:
        if "=" in a and not a.startswith("platform=") and not re.match(r"^CODE_SIGNING_(ALLOWED|REQUIRED)=NO\Z", a) or a in ("archive", "install", "installsrc", "clean", "docbuild") or a.startswith(("-export", "-allowProvisioning", "-xcconfig", "-authentication")):
            raise No("%s does more than build" % a)
    if not any(a in ("build", "test", "build-for-testing", "test-without-building", "-list", "-version", "-showsdks", "-showdestinations", "-showBuildSettings") for a in args):
        raise No("I do not know what that does")


def go(args):
    only("build", "test", "vet", "list", "version")(args)
    none(args, "-exec", "-toolexec", "--exec", "--toolexec")
    if any(a.lstrip("-").startswith(("exec", "toolexec", "overlay", "modfile", "ldflags", "gcflags")) for a in args):
        raise No("it can run something else")


def npx(args):
    if args[:1] not in (["--no-install"], ["--no"]) or len(args) < 2 or args[1] not in ("tsc", "eslint", "jest", "vitest", "prettier"):
        raise No("npx can load a program from the internet")
    PROGRAM[args[1]](args[2:])


def node(args):
    if not (args[:1] == ["--check"] and len(args) > 1 and not flags(args[1:]) or args[:1] == ["--test"] and not [a for a in flags(args[1:]) if not a.startswith("--test")] or args in (["--version"], ["-v"])):
        raise No("I cannot tell what that program does")


PROGRAM = {
    "git": git, "sed": sed, "find": find, "make": make, "gmake": make, "npm": package, "pnpm": package, "yarn": package, "bun": package, "python": python, "python3": python, "pytest": pytest,
    "mvn": maven, "./mvnw": maven, "gradle": gradle, "./gradlew": gradle, "go": go, "npx": npx, "node": node, "xcodebuild": xcode,
    "cargo": only("build", "test", "check", "clippy", "nextest", "tree", bad=("--fix", "--config")), "swift": only("build", "test"), "tsc": only(), "eslint": only(bad=("--fix", "-o", "--output-file", "--rulesdir", "--resolve-plugins-relative-to")),
    "prettier": only(bad=("--write", "-w", "--plugin"), need=("--check",)), "ruff": only("check", bad=("--fix", "--unsafe-fixes", "--add-noqa", "-o", "--output-file")), "black": only(need=("--check",)), "mypy": only(bad=("--install-types", "--python-executable")),
    "flake8": only(bad=("--output-file",)), "shellcheck": only(), "jest": only(bad=("-u", "--updateSnapshot", "--config", "--clearCache")), "vitest": only("run", bad=("-u", "--update", "--config")), "ctest": only(), "phpunit": only(), "rspec": only(bad=("-r", "--require", "-o", "--out")), "dotnet": only("build", "test"),
}


def date(args):
    if any(not a.startswith("+") and a != "-u" for a in args):
        raise No("date can set the clock")


def cd(args):
    if len(args) != 1 or args[0].startswith("-"):
        raise No("it leaves the folder")


def one(words, folder):
    """One simple command. Raises No unless it is harmless."""
    program, args = words[0], words[1:]
    if program == "timeout" and len(args) > 1 and re.match(r"^\d+[smh]?\Z", args[0]):
        return one(args[1:], folder)
    if program == "time" and args:
        return one(args, folder)
    if program not in ("ls", "cat", "wc", "head", "stat", "file", "du", "grep") and any(getattr(a, "glob", False) and a[0] in "*?[" for a in args):
        raise No("a file name could be taken for an option")
    if program == "command" and args[:1] == ["-v"] and len(args) == 2:
        return
    for a in args:
        text = a.split("=", 1)[1] if a.startswith("-") and "=" in a else re.sub(r"^-[A-Za-z](?=[/~.])", "", a)
        if SECRET.search(a):
            raise No("%s looks like a secret" % a)
        if text.startswith("~") or ".." in re.split(r"[/:]", text) and not re.match(r"^[\w./-]*\w\.\.\.?\w[\w./-]*\Z", text):
            raise No("%s is outside its folder" % a)
        if text.startswith("/") and text != "/dev/null" and not (program in ("grep", "egrep", "fgrep", "rg", "sed") and a == next(iter(rest(args)), None) and not os.path.exists(text)):
            if not folder or not (os.path.normpath(text) + "/").startswith(os.path.normpath(folder) + "/"):
                raise No("%s is outside its folder" % a)
    if program == "cd":
        cd(args)
    elif program == "date":
        date(args)
    elif program == "uniq":
        if len(rest(args)) > 1:
            raise No("uniq would write a file")
    elif program in READ:
        none(args, *READ[program])
        if program == "jq" and re.search(r"(?i)\benv\b|input_filename", " ".join(args)):
            raise No("it reads the environment")
    elif program in PROGRAM:
        PROGRAM[program](args)
    else:
        raise No("%s is not on the list of harmless commands" % (program[:40] or "that"))


def harmless(command, folder=""):
    """(True, "") or (False, why not)."""
    try:
        for words in split(command.strip()):
            one(words, folder)
        return True, ""
    except No as e:
        return False, str(e)
    except (IndexError, ValueError, StopIteration):
        return False, "I do not understand it"
