import time

import pytest

from pandemonium.hush import GONE, found, mask

LONG = "aZ3kP9xQ" + "7LmN2vB8tR4wYc6D"
SECRETS = ["sk-" + "ant-api03-" + LONG, "gh" + "p_" + LONG + LONG[:12], "AK" + "IA" + "Q7RZ2M9XK4TN8WBV", "ey" + "JhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abc-DEF_123", "xox" + "b-1234567890-abcdef", LONG, "0123456789abcdef" * 4, "9f86d081884c7d65" * 2]


@pytest.mark.parametrize("secret", SECRETS)
def test_the_usual_shapes(secret):
    for text in ("Set it to %s and start again.", "%s", "'%s'", "KEY=%s\n", "(see %s)"):
        assert found(text % secret), text
        assert secret not in mask(text % secret) and GONE in mask(text % secret)


@pytest.mark.parametrize("text, secret", [
    ("password = hunter2", "hunter2"), ("The password is hunter2.", "hunter2"), ('"db_password": "s3cret!"', "s3cret!"), ("export API_KEY=abcd1234", "abcd1234"), ("log in with password Tiger99", "Tiger99"), ("postgres://app:pw1@db/shop", "pw1"),
    ("mysql --password=letmein", "letmein"), ("tool --api-key letmein", "letmein"), ("curl -u admin:letmein https://example.com", "letmein"), ("sshpass -p letmein ssh x", "letmein"), ("Authorization: Bearer abcdefghijklmnop", "abcdefghijklmnop"),
    ("client secret: zzzzyyyy", "zzzzyyyy"), ("pass\u200bword = hunter2", "hunter2"), ("ｐａｓｓｗｏｒｄ = hunter2", "hunter2"), ("the token was tiger-tiger", "tiger-tiger"),
    ("DB_PASS=Wintergarden", "Wintergarden"), ("MYSQL_PASS: lampen", "lampen"), ("pass: winter7garden", "winter7garden"), ("pw: winter7garden", "winter7garden"), ('psk="winter garden"', "winter garden"), ('password="two words 77"', "words"),
    ("password = $ecret2026!", "ecret2026"), ("password: $Winter_garden_77", "arden_77"), ("password: <winter7garden>", "winter7garden"), ("token: config.Winter7Garden", "Winter7Garden"), ("password = env7garden", "env7garden"),
    ("postgres://app:p@ssw0rd9@db.example.com/shop", "ssw0rd9"), ("postgres://app:pa/ss9word@db.example.com/shop", "ss9word"), ("password:\n      winter7garden", "winter7garden"), ("password: |\n  winter7garden", "winter7garden"),
    ("password (admin): winter7garden", "winter7garden"), ("curl -uadmin:wintergarden https://example.com", "wintergarden"), ("Cookie: session=abcdefabcdef12345678", "abcdefabcdef"), ("Authorization: Basic YWRtaW46d2ludGVy", "YWRtaW46"),
    ("password -> winter7garden", "winter7garden"), ("password → winter7garden", "winter7garden"), ("Passw0rd: hunter2", "hunter2"), ("password equals wintergarden", "wintergarden"), ("| password | winter7garden |", "winter7garden"),
    ("The password is: wintergarden", "wintergarden"), ("the password for the staging db is winter7garden", "winter7garden"), ("mysql -u root -pwintergarden shop", "wintergarden"), ("The passcode was: 'a b c d'", "b c"),
])
def test_what_stands_next_to_the_word(text, secret):
    assert found(text) and secret not in mask(text)


def test_a_private_key():
    for end in ("-----END RSA " + "PRIVATE KEY-----\nmore", ""):
        text = "It is\n-----BEGIN RSA " + "PRIVATE KEY-----\nAAAA\nBBBB\n" + end
        assert found(text) and "BBBB" not in mask(text) and mask(text).startswith("It is\n")


@pytest.mark.parametrize("text", [
    "The tests failed because the port was taken; use --port 0.", "Commit 8f14e45fceea167a5a36dedd4bea2543ab12cd34 broke it.", "sha256:" + "9f86d081884c7d65" * 4, "See /Users/demo/git/HealthSuite2/build/Release-iphoneos/App12.app/Contents",
    "session 0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000", "password = os.environ['DB']", "token: $TOKEN", "token: $db_password", "password: ${DB_PASSWORD}", "password = settings.DATABASE_PASSWORD", "http://127.0.0.1:8080/a@b", "It listens on http://localhost:3000/ and mail goes to me@example.com", "The password is missing.", "The token expired, sign in again.", "secret: <your secret>", "test_what_a_session_does_when_the_network_is_gone_2", "NSLocationAlwaysAndWhenInUseUsageDescription",
    "getServerSidePropsForProductPage2024AndLater", "apps/web/src/components/ProductPageV2/index.test.tsx", "https://example.com/a/b?x=1", "It reads the password from the keychain.",
    "All tests pass: 12 of 12.", "Do the tests pass? 3 pass, 1 fails.", "The password for the staging db is wrong.", "mkdir -p build/x", "The pass is done.", "mysql -u root -p shop", "bypass = true", "pass: tests/test_a2.py::test_b3",
])
def test_what_is_no_secret(text):
    assert found(text) == "" and mask(text) == text


def test_it_is_quick_with_anything():
    for text in ("a" * 60000, "password " * 8000, "eyJ" * 20000, "-----BEGIN " * 5000, "://a:" * 12000, "aB3" * 20000, "= " * 30000, "token" * 12000):
        began = time.time()
        mask(text)
        assert time.time() - began < 1.5, text[:20]


def test_letters_that_nobody_sees():
    for c in ("\u200b", "\ufe0f", "\U000e0101", "\U000e0041"):
        assert mask("pass%sword = hunter2" % c) == "password = " + GONE


def test_masked_twice_is_masked_once():
    for text in ("password = hunter2", "curl -u admin:letmein https://example.com", "Cookie: session=abcdefabcdef12345678"):
        assert mask(mask(text)) == mask(text)


@pytest.mark.parametrize("piece", ["pw=", "\u33ba=", "token,=", "pw=a1b/", "eyJaaaaaaaa-", "eyJaaaaaaaa.aaaaaaaa-", "mysql ", "sqlplus a/b", "password is ", "a1"])
def test_a_long_text_takes_no_time(piece):
    began = time.time()
    mask((piece * 20000)[:20000])
    assert time.time() - began < 1


@pytest.mark.parametrize("text", ["sqlplus admin/%s@db", "create user x identified by '%s'", "ALTER USER x IDENTIFIED BY %s;", "https://discord.com/api/webhooks/123456/%sabcdefghijklmnop"])
def test_more_places_for_a_password(text):
    word = "Wel" + "come1"
    assert word not in mask(text % word) and found(text % word)
