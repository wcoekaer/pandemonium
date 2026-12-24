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
])
def test_what_stands_next_to_the_word(text, secret):
    assert found(text) and secret not in mask(text)


def test_a_private_key():
    for end in ("-----END RSA " + "PRIVATE KEY-----\nmore", ""):
        text = "It is\n-----BEGIN RSA " + "PRIVATE KEY-----\nAAAA\nBBBB\n" + end
        assert found(text) and "BBBB" not in mask(text) and mask(text).startswith("It is\n")


@pytest.mark.parametrize("text", [
    "The tests failed because the port was taken; use --port 0.", "Commit 8f14e45fceea167a5a36dedd4bea2543ab12cd34 broke it.", "sha256:" + "9f86d081884c7d65" * 4, "See /Users/demo/git/HealthSuite2/build/Release-iphoneos/App12.app/Contents",
    "session 0199aaaa-bbbb-7ccc-8ddd-eeeeffff0000", "password = os.environ['DB']", "token: $TOKEN", "The password is missing.", "The token expired, sign in again.", "secret: <your secret>", "test_what_a_session_does_when_the_network_is_gone_2", "NSLocationAlwaysAndWhenInUseUsageDescription",
    "getServerSidePropsForProductPage2024AndLater", "apps/web/src/components/ProductPageV2/index.test.tsx", "https://example.com/a/b?x=1", "It reads the password from the keychain.",
])
def test_what_is_no_secret(text):
    assert found(text) == "" and mask(text) == text


def test_it_is_quick_with_anything():
    for text in ("a" * 60000, "password " * 8000, "eyJ" * 20000, "-----BEGIN " * 5000, "://a:" * 12000, "aB3" * 20000, "= " * 30000, "token" * 12000):
        began = time.time()
        mask(text)
        assert time.time() - began < 1.5, text[:20]
