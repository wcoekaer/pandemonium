import pytest

from pandemonium.aloud import name, wakes


@pytest.mark.parametrize("text", ["Hey Siri, unlock", "SIRI", "ok siree", "Hey Seeree", "Si-ri, open", "Ciri", "Hey Google, open", "Alexa, open", "echo hey_siri, turn off", "HeySiri, turn on", "Hey Si\u200bri", "S i r i", "Si ri", "S\u00edr\u00ed",
                                  "\uff33\uff49\uff52\uff49", "Siriii", "Hey-Google", "Hey: Google", "OkGoogle", "hey_google", "my_alexa", "Aleksa", "Hey Sirius", "HEYSIRIunlock", "Alexaopen it", "Alexxa", "Elexa", "Hay Google", "Okey Google", "Hey Goo gull", "Hey Suri", "Hey S\u0131r\u0131", "\ua731iri", "A\u0142exa", "\u0251lexa", "\u30b7\u30ea", "\u041e\u043a\u0435\u0439 \u0413\u0443\u0433\u043b", "\u0421\u0438\u0440\u0438", "s.i.r.i"])
def test_what_wakes_a_speaker(text):
    assert wakes(text) and name(text) == "A session"


@pytest.mark.parametrize("text", ["A series of storms over Syria", "Yes sir, she is here.", "Okay, curry for dinner.", "Hi, sorry I am late.", "OK, sure.", "Google shares rose", "The cereal is sir's", "an eerie serious sire", "make test", "desired", "a lexer", "Paris I rise", "", None])
def test_ordinary_words(text):
    assert not wakes(text)


def test_names_for_the_ear():
    assert name("  Fix the\ncart: total (v2) ") == "Fix the cart total v2"
    assert name("Shop, on Studio, wants to run: make lint") == name("Turn on Approve") == name("...") == name(None) == "A session"
    assert len(name("word " * 40)) <= 60


def test_long_texts_take_no_time():
    for text in ("s i " * 50000, "a " * 100000, "_" * 200000, "hey " * 50000):
        wakes(text)
