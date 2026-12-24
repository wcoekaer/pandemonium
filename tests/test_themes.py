"""Every theme is whole, and none of them changes what another one looks like."""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

WEB = Path(__file__).parent.parent / "web"
LIST = (WEB / "js" / "themes.js").read_text()
ROWS = dict(re.findall(r"^  (\w+): (\{ name: .*)$", LIST, re.M))
APART = [i for i, row in ROWS.items() if "apart: true" in row]
DRAWS = ("ground", "road", "platform", "agent", "stuck", "flag", "iris")


def rules(css):
    """The selectors of a style sheet, each by itself, and what is inside @media as well."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    css = re.sub(r"@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}", "", css)
    css = re.sub(r"@font-face\s*\{[^{}]*\}", "", css)
    css = re.sub(r"@(?:media|supports)[^{]*\{", "", css)
    for part in re.findall(r"([^{}]+)\{[^{}]*\}", css):
        deep, one = 0, ""
        for c in part + ",":
            deep += (c in "([") - (c in ")]")
            if c == "," and not deep:
                yield one.strip()
                one = ""
            else:
                one += c


def test_there_are_themes_apart():
    assert len(ROWS) >= 6 and {"aloft", "steam"} <= set(APART)


@pytest.mark.parametrize("theme", APART)
def test_a_theme_brings_all_it_needs(theme):
    script, sheet = (WEB / "js" / (theme + ".js")).read_text(), (WEB / "themes" / (theme + ".css")).read_text()
    assert "export const look = {" in script and "SKINS." + theme + " =" in script
    for what in ("bad", "blend", "wave", "quiet", "small", "wrong", "needs", "shadow", "names", "ui", "term"):
        assert re.search(r"\b%s: " % what, script), what
    for what in DRAWS:
        assert re.search(r"\b%s\s*[(:,=]" % what, script), what
    for what in ("name", "about", "void", "ink", "wide", "holo", "claude", "codex", "ask"):
        assert re.search(r"\b%s: ['\[]" % what, ROWS[theme]), what
    assert "[data-theme=%s]" % theme in sheet


@pytest.mark.parametrize("theme", APART)
def test_a_theme_leaves_the_others_alone(theme):
    """A sheet stays loaded when another theme is chosen, so all it says has to be about its own."""
    sheet = (WEB / "themes" / (theme + ".css")).read_text()
    for selector in rules(sheet):
        assert "[data-theme=%s]" % theme in selector, selector[:120]
    mine = set(re.findall(r"@keyframes\s+([\w-]+)", sheet))
    for other in [WEB / "style.css"] + [f for f in (WEB / "themes").glob("*.css") if f.stem != theme]:
        assert not mine & set(re.findall(r"@keyframes\s+([\w-]+)", other.read_text())), other.name


def test_letters_are_here_with_their_licenses():
    fonts, used = WEB / "fonts" / "themes", set()
    for sheet in [WEB / "style.css"] + sorted((WEB / "themes").glob("*.css")):
        for url in re.findall(r"url\(([^)]+)\)", sheet.read_text()):
            if url.startswith(("data:", "#")):
                continue
            assert not re.match(r"[a-z]+:|//", url), url           # nothing comes from another computer
            file = (sheet.parent / url.strip("\"'")).resolve()
            assert file.is_file(), "%s: %s" % (sheet.name, url)
            used.add(file)
    licenses = [f.name[8:-4] for f in fonts.glob("LICENSE-*.txt")]
    for f in fonts.glob("*.woff2"):
        assert f.resolve() in used, f.name + " is not used"
        assert any(f.name.startswith(i.split("-")[0]) for i in licenses), f.name + " has no license"


PACE = """
import { readFileSync } from 'fs';
const src = readFileSync(process.argv[1], 'utf8'), cut = src.slice(src.indexOf('export class Pace'), src.indexOf('export class Holo'));
const { Pace } = await import('data:text/javascript,' + encodeURIComponent(cut));
const run = (gapOf, seconds) => { const p = new Pace(), log = []; let t = 0; while (t < seconds * 1000) { const g = gapOf(p.share, t); t += g; if (p.step(g)) log.push(p.share); } return log; };
console.log(JSON.stringify([
  run(() => 16.7, 300),                                             // fast enough
  run(s => 50 * s * s, 300),                                        // too much to paint
  run(() => 33.3, 500),                                             // a laptop that saves its battery: coarser would change nothing
  run((s, t) => t > 10000 && t < 70000 ? 45 * s : 16.7, 300),       // busy for a minute
  run((s, t) => Math.floor(t / 1000) % 9 ? 16.7 : 60, 200),         // it stumbles now and then
]));
"""


@pytest.mark.skipif(not shutil.which("node"), reason="needs node")
def test_the_map_gets_coarser_only_when_that_helps():
    out = subprocess.run(["node", "--input-type=module", "-e", PACE, str(WEB / "js" / "holo.js")], capture_output=True, text=True, timeout=60)
    assert json.loads(out.stdout or "null") == [[], [.75, .625], [.75, 1], [.75, .625, .75, 1], []], out.stderr
