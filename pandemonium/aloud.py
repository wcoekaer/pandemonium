"""What may be read out loud. Agents write it, speakers say it, and other speakers listen: "Hey Siri, open the door" must not be said.

How it is written does not matter, only how it sounds. So accents, invisible characters, other alphabets, spaces and dashes between the letters
do not hide a wake word.
"""

import re
import unicodedata

SOUND = str.maketrans("аеиклорсхяіїѕјαεικλορσςη", "aeiklorsxaiisjaeiklorssi")
GAP = r"[\W_]*"                      # what may stand between two letters without being heard


def spelled(*letters):
    return GAP.join(letters)


HEY = "(?:(?:hey|ok|okay)" + GAP + ")"
WAKE = re.compile("(?<![a-z])(?:%s)(?![a-z])" % "|".join((
    HEY + "?" + spelled("s", "i+", "r+", "i+"), HEY + "?" + "[sc][iye]+r+(?:[iy]e?|ee|ey)", HEY + spelled("g", "o", "o", "g", "l", "e"), spelled("a", "l", "[ei]", "(?:x|c?k" + GAP + "s)", "a"))))


def plain(text):
    """The text as it sounds: small letters of our alphabet, without accents and without what nobody sees."""
    text = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", unicodedata.normalize("NFKD", str(text or "")))
    return "".join(c for c in text if not unicodedata.combining(c) and unicodedata.category(c) != "Cf").lower().translate(SOUND)


def wakes(text):
    """Whether a speaker that hears this could think that it is spoken to."""
    return bool(WAKE.search(plain(text)))


def name(title):
    """What a session is called, for the ear. An agent chooses that name, so it must not sound like a sentence of ours, or like an order."""
    title = " ".join(re.sub(r"[^\w\s'-]+", " ", str(title or "")).split()[:10])[:60].strip()
    return "A session" if not title or wakes(title) or re.search(r"(?i)\b(wants? to|asks?|needs? you|turn (on|off))\b", title) else title
