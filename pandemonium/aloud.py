"""What may be read out loud. Agents write it, speakers say it, and other speakers listen: "Hey Siri, open the door" must not be said.

How it is written does not matter, only how it sounds. So accents, invisible characters, other alphabets, spaces and dashes between the letters
do not hide a wake word. It knows those of Siri, Google and Alexa (as they come from the shop), also as they sound to somebody who listens badly.
"""

import re
import unicodedata

SOUND = str.maketrans("аеиклорсхяіїѕјαεικλορσςηıɪłɑꜱʀ", "aeiklorsxaiisjaeiklorssiiilasr")
GAP = r"[\W_]*"                      # what may stand between two letters without being heard


def spelled(*letters):
    return GAP.join(letters)


HEY = "(?:(?:%s)%s)" % ("|".join((spelled("h+", "[ae]+", "[yi]+"), spelled("h+", "i+"), spelled("o+", "k+"), spelled("o+", "k+", "[ae]+", "y+"), spelled("o+", "c+", "a+", "y+"))), GAP)
WAKE = re.compile("siri|alexa|(?<![a-z])(?:%s)(?![a-z])" % "|".join((
    spelled("s", "i+", "r+", "i+"), "[sc][iye]+r+(?:[iy]e?|ee|ey)", HEY + "(?:s[iyeu]|c[iye])[iye]*r+(?:[iy]e?|ee|ey)", HEY + spelled("g", "o+", "o*", "g+", "[aeou]?", "l+", "e?"),
    spelled("[ae]", "l+", "[ei]", "(?:x+|c?k" + GAP + "s)", "a"))))


def plain(text):
    """The text as it sounds: small letters of our alphabet, without accents and without what nobody sees."""
    text = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", unicodedata.normalize("NFKD", str(text or "")))
    return "".join(c for c in text if not unicodedata.combining(c) and unicodedata.category(c) != "Cf").lower().translate(SOUND)


def wakes(text):
    """Whether a speaker that hears this could think that it is spoken to. Letters of which we do not know the sound count as well."""
    text = plain(text)
    return bool(WAKE.search(text)) or any(c.isalpha() and not c.isascii() for c in text)


def safe(text):
    """A finished sentence, as it is spoken: parts that are harmless alone may wake a speaker together, and so may a part that was cut."""
    return "That is something I do not read aloud. Please look at the screen." if wakes(text) else text


def name(title):
    """What a session is called, for the ear. An agent chooses that name, so it must not sound like a sentence of ours, or like an order."""
    title = " ".join(re.sub(r"[^\w\s'-]+", " ", str(title or "")).split()[:10])[:60].strip()
    return "A session" if not title or wakes(title) or re.search(r"(?i)\b(wants? to|asks?|needs? you|turn (on|off)|has your|doors?|(un)?lock(ed)?|(is|are|was|were) (open|shut|closed)|i do not|please|nobody|nothing|everything|(not )?connected)\b", title) else title
