"""Reads a terminal screen of Claude Code: is there a question on it, and is the composer empty?

Both tools' questions can be answered from the outside, but Claude's only on its screen. So the reading is strict: what does
not look exactly like a question is not one, and an answer is given only to the question that was shown (see mux.answer).
"""

import hashlib
import re

RULE = re.compile(r"^\s*[─━]{20,}\s*$")
NAMED = re.compile(r"^\s*[─━]{3,} \S.* [─━]+\s*$")       # above the composer, with the name of the session in it
EDGE = re.compile(r"^[─━▔]{20,}$")           # the edge of a dialog starts in the first column; what an agent wants to run is indented
DASHES = re.compile(r"^\s*[╌┄┈]{10,}\s*$")
NUMBERED = re.compile(r"^(\s*)(❯\s*)?(\d{1,2})\.\s+(\S.*?)\s*$")
POINTED = re.compile(r"^(\s*)❯\s+(\S.*?)\s*$")
BOX = re.compile(r"^\[( |x|X|✓|✔)\]\s*")
NEXT = re.compile(r"^(\s*)(❯\s+)?(Next|Submit|Done|Continue)$")      # below a list with boxes: on to the next question
HINT = re.compile(r"\b(esc|enter|tab|clear your message|answer in a moment)\b", re.I)
SGR = re.compile(r"\x1b\[([\d;:]*)m")
ESCAPES = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]")


def plain(text):
    return ESCAPES.sub("", text)


def option(label):
    m = BOX.match(label)
    return {"label": BOX.sub("", label), "detail": "", "checked": None if not m else m.group(1) != " "}


def numbered(lines):
    """The last list 1. 2. 3. … on the screen: (first line, last line, options, where the selector stands)."""
    found, want = [], None
    for i in range(len(lines) - 1, -1, -1):
        m = NUMBERED.match(lines[i])
        if not m:
            if want == 0 or found and RULE.match(lines[i]):
                break
            continue
        n = int(m.group(3))
        if want is None or n == want:
            found.append((i, m))
            want = n - 1
        elif n > 1 and want > 0:        # a number that does not fit: a list inside a detail, not ours
            return None
        if want == 0:
            break
    if want != 0 or len(found) < 2:
        return None
    found.reverse()
    options, at, on = [], None, None
    for k, (i, m) in enumerate(found):
        o = option(m.group(4))
        end = found[k + 1][0] if k + 1 < len(found) else len(lines)
        rest, indent = [], len(m.group(1)) + len(m.group(2) or "") + len(m.group(3)) + 2
        for line in lines[i + 1:end]:
            if k == len(found) - 1 and o["checked"] is not None and NEXT.match(line):
                on = option(NEXT.match(line).group(3))
                on["row"] = lines.index(line, i + 1), bool(NEXT.match(line).group(2))
                break
            if not line.strip() or RULE.match(line) or len(line) - len(line.lstrip()) < indent:
                break
            rest.append(line.strip())
        o["detail"] = " ".join(rest)
        if m.group(2):
            at = k if at is None else -1
        options.append(o)
    last = found[-1][0]
    if on:
        last, pointed = on.pop("row")
        options.append(on)
        if pointed:
            at = len(options) - 1 if at is None else -1
    return found[0][0], last, options, at


def menu(lines):
    """A list without numbers, such as the question whether you trust a folder."""
    marks = [i for i, line in enumerate(lines) if POINTED.match(line)]
    if len(marks) != 1:
        return None
    i = marks[0]
    m = POINTED.match(lines[i])
    column = lines[i].index(m.group(2), len(m.group(1)) + 1)

    def same(k):
        return 0 <= k < len(lines) and lines[k].strip() and not RULE.match(lines[k]) and len(lines[k]) - len(lines[k].lstrip()) == column
    first = last = i
    while same(first - 1):
        first -= 1
    while same(last + 1):
        last += 1
    if first == last:
        return None
    return first, last, [option(re.sub(r"^\s*❯\s+", "", lines[k]).strip()) for k in range(first, last + 1)], i - first


def boxed(lines):
    """Is there a composer: a line with its sign between two edges?"""
    edges = [i for i, x in enumerate(lines) if EDGE.match(x) or NAMED.match(x)]
    return any(b - a > 1 and re.match(r"^[❯>!#]", lines[a + 1]) for a, b in zip(edges, edges[1:]))


def parse(text):
    """The question on the screen, or None.

    ready is False while Claude does not take an answer yet, for example because there is text in the composer."""
    lines = [x.rstrip() for x in plain(text).splitlines()]
    while lines and not lines[-1]:
        lines.pop()
    found = numbered(lines)
    after = "\n".join(lines[found[1] + 1:]) if found else ""
    if not found or found[3] == -1 or not HINT.search(after) or found[3] is None and "answer" not in after:
        found = menu(lines)
        if not found or not re.search(r"enter to|esc to", "\n".join(lines[found[1] + 1:]), re.I):
            return None
    first, last, options, at = found
    if boxed(lines[last + 1:]) and "to answer" not in "\n".join(lines[last + 1:]):
        return None                                 # the composer is open below it: a list in the conversation, not a question
    top = max([i for i in range(first) if EDGE.match(lines[i])] or [-1])
    rows = [None if DASHES.match(x) else re.sub(r"^│\s?", "", x.strip()) for x in lines[top + 1:first] if x.strip()]      # Claude draws a line beside a command
    above = [x for x in rows if x is not None]
    question = above[-1] if above else ""
    body = above[:-1]
    title = body.pop(0) if body and top >= 0 else ""
    # On the right of it stand a hint and "1 of 2", which changes while the question waits.
    title = re.sub(r"\s+(·\s*)?\d+ of \d+$", "", re.split(r"\s{3,}|\s+ctrl\+", title)[0]).strip()
    # What stands between the dashed lines: the description, the command, and what comes after it. Nobody but Claude can say where one ends.
    parts = [[]]
    for x in rows[1 if title else 0:]:
        parts.append([]) if x is None else parts[-1].append(x)
    if question and parts[-1]:
        parts[-1].pop()
    named = lambda *x: hashlib.sha1("\n".join(list(x) + [question] + [o["label"] for o in options]).encode()).hexdigest()[:12]
    whole = named(title, *body)
    hint = [x.strip() for x in lines[last + 1:] if HINT.search(x)]
    # When its beginning is not on the screen, only its end stands still: one line more below it moves all the others. Whoever uses "end" must know
    # from somewhere else that it is the same question.
    return {"id": whole, "end": named(*body[-3:]) if top < 0 else whole, "title": title, "body": "\n".join(body), "question": question,
            "parts": ["\n".join(x) for x in parts], "options": options, "at": at, "ready": at is not None, "hint": hint[0] if hint else "",
            "cut": top < 0}                         # its beginning is not on the screen, so there may be more to it


def composer(text):
    """'empty', 'text' or None (no composer on the screen). Needs the screen with its colors: a hint in the composer is dim."""
    lines = text.splitlines()
    bare = [plain(x).rstrip() for x in lines]
    rules = [i for i, x in enumerate(bare) if RULE.match(x)]
    for low in reversed(rules):
        high = max([i for i, x in enumerate(bare[:low]) if RULE.match(x) or NAMED.match(x)] or [-1])
        if high < 0 or not bare[high + 1:low] or not re.match(r"^\s*[❯>!#]", bare[high + 1]):
            continue
        if low - high > 2 and any(x.strip() for x in bare[high + 2:low]):
            return "text"
        bright, dim, pos, row = "", False, 0, lines[high + 1]
        faint = False
        for m in list(SGR.finditer(row)) + [None]:
            piece = plain(row[pos:m.start() if m else len(row)])
            if dim:
                faint = faint or bool(piece.strip())
            else:
                bright += piece
            if m:
                pos = m.end()
                codes = [c.split(":")[0] or "0" for c in m.group(1).split(";")]
                skip = 0
                for k, c in enumerate(codes):
                    if skip:
                        skip -= 1
                    elif c in ("38", "48"):         # a color: the numbers after it are not codes of their own
                        skip = 2 if codes[k + 1:k + 2] == ["5"] else 4 if codes[k + 1:k + 2] == ["2"] else 0
                    elif c in ("0", "22"):
                        dim = False
                    elif c == "2":
                        dim = True
        typed = re.sub(r"^\s*[❯>]\s?", "", bright).strip()
        return "empty" if not typed or faint and len(typed) <= 1 else "text"      # the cursor covers the hint's first letter
    return None
