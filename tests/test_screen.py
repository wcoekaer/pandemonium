from pandemonium.agent import screen

RULE = "─" * 80
PERMISSION = """  Creating hello.txt
%s
 Bash command
 Create hello.txt in the working directory
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 touch hello.txt
╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
 Do you want to proceed?
 ❯ 1. Yes
   2. Yes, and always allow access to /home/demo/shop from this
      project
   3. No
 tab to amend · esc to cancel
""" % RULE
BLOCKED = PERMISSION.replace("❯ 1", "  1").replace(" tab to amend · esc to cancel", "  Send or clear your message to answer · ctrl+s to stash\n%s\n❯ hello\n%s\n  manual mode on" % (RULE, RULE))
QUESTION = """%s
  Ask · Drink
  Do you prefer tea or coffee?
  ❯ 1. Tea
       You prefer tea.
    2. Coffee
       You prefer coffee.
    3. Type something else
  ↑/↓ to navigate · enter to select · esc to cancel""" % RULE
TRUST = """%s
 Trust this folder?
 /home/demo/shop
 Files here can run code without asking. Learn more
 ❯ No, exit
   Yes, I trust this folder
 enter to confirm · esc to cancel""" % RULE


def test_permission():
    p = screen.parse(PERMISSION)
    assert p["title"] == "Bash command" and p["question"] == "Do you want to proceed?"
    assert "touch hello.txt" in p["body"] and "╌" not in p["body"]
    assert [o["label"] for o in p["options"]] == ["Yes", "Yes, and always allow access to /home/demo/shop from this", "No"]
    assert p["options"][1]["detail"] == "project" and p["at"] == 0 and p["ready"]


def test_text_in_the_composer_blocks_an_answer():
    p = screen.parse(BLOCKED)
    assert p and not p["ready"] and p["at"] is None and "clear your message" in p["hint"]


def test_question_with_details():
    p = screen.parse(QUESTION)
    assert p["question"] == "Do you prefer tea or coffee?" and p["title"] == "Ask · Drink"
    assert [(o["label"], o["detail"]) for o in p["options"]][:2] == [("Tea", "You prefer tea."), ("Coffee", "You prefer coffee.")]


def test_moving_the_selector_keeps_the_question():
    moved = QUESTION.replace("❯ 1.", "  1.").replace("  2. Coffee", "❯ 2. Coffee")
    assert screen.parse(moved)["id"] == screen.parse(QUESTION)["id"] and screen.parse(moved)["at"] == 1


def test_another_command_is_another_question():
    assert screen.parse(PERMISSION)["id"] != screen.parse(PERMISSION.replace("touch hello.txt", "rm -r build"))["id"]


def test_menu_without_numbers():
    p = screen.parse(TRUST)
    assert [o["label"] for o in p["options"]] == ["No, exit", "Yes, I trust this folder"] and p["at"] == 0


def test_checkboxes():
    p = screen.parse(QUESTION.replace("1. Tea", "1. [ ] Tea").replace("2. Coffee", "2. [✓] Coffee"))
    assert [o["checked"] for o in p["options"]] == [False, True, None] and p["options"][0]["label"] == "Tea"


def test_a_list_in_the_conversation_is_not_a_question():
    said = "❯ 1. fix the login\n  2. run the tests\n\n⏺ Both are done.\n%s\n❯ \n%s\n  ? for shortcuts" % (RULE, RULE)
    assert screen.parse(said) is None
    assert screen.parse("⏺ Next steps:\n  1. Deploy\n  2. Watch the logs\n%s\n❯ \n%s\n  esc to interrupt" % (RULE, RULE)) is None


def test_composer():
    box = RULE + "\n%s\n" + RULE + "\n  ? for shortcuts"
    assert screen.composer(box % "❯ ") == "empty"
    assert screen.composer(box % "❯ hello") == "text"
    assert screen.composer(box % "\x1b[39m❯ \x1b[7mT\x1b[0;2mry \"fix lint errors\"\x1b[0m") == "empty"
    assert screen.composer(box % "❯ \x1b[38;5;2mgreen but typed\x1b[0m") == "text"
    assert screen.composer(box % "❯ first line\n  second line") == "text"
    assert screen.composer("nothing here") is None


def test_a_line_in_a_command_cannot_hide_what_is_above_it():
    sly = PERMISSION.replace(" touch hello.txt\n", " rm -rf ~/work\n %s\n touch hello.txt\n" % RULE)
    p = screen.parse(sly)
    assert "rm -rf ~/work" in p["body"] and not p["cut"] and p["id"] != screen.parse(PERMISSION)["id"]


def test_a_question_taller_than_the_screen_says_so():
    tall = "\n".join(PERMISSION.splitlines()[4:]).replace(" touch hello.txt\n", "".join(" step %d\n" % i for i in range(60)))
    p = screen.parse(tall)
    assert p["cut"] and "step 0\n" in p["body"], "all of what is there, and a warning"
    assert screen.parse(PERMISSION)["cut"] is False


def test_a_tall_question_that_moves_by_a_line_is_the_same():
    """The upper part leaves the screen, and a line more or less below the question moves what is left of it."""
    whole = "\n".join(PERMISSION.splitlines()[4:]).replace(" touch hello.txt\n", "".join(" step %d\n" % i for i in range(60)))
    rows = whole.splitlines()
    first = next(i for i, x in enumerate(rows) if "step 20" in x)
    seen = [screen.parse("\n".join(rows[first + k:])) for k in range(6)]
    assert len({q["end"] for q in seen}) == 1 and len({q["id"] for q in seen}) == 6, "whoever knows nothing else about it has to compare all that is there"
    assert screen.parse("\n".join(rows[first:]).replace("step 59", "step x"))["end"] != seen[0]["end"], "another end is another question"
    assert screen.parse(PERMISSION)["end"] == screen.parse(PERMISSION)["id"]


def test_your_own_list_is_never_a_question():
    for foot in ("esc to interrupt", "⏵⏵ accept edits on (shift+tab to cycle)", "? for shortcuts"):
        for typed in ("", "unsent text"):
            said = "❯ 1. fix the login\n  2. run the tests\n\n✻ Working…\n%s\n❯ %s\n%s\n  %s" % (RULE, typed, RULE, foot)
            assert screen.parse(said) is None, foot
            assert screen.parse("⏺ It showed:\n   Do you want to proceed?\n   ❯ 1. Yes\n     2. No\n   esc to cancel\n" + said) is None


SEVERAL = """%s
  Ask  Drink ✔   Extras ✔   Submit

  Which extras?
  ❯ 1. [✔] Milk
           Milk
    2. [ ] Sugar
           Sugar
    3. [ ] Type something else
       Next

  ↑/↓ to navigate · enter to confirm · esc to cancel""" % RULE
PLAN = """  ⎿  /plan to preview
%s
   Ready to code?
   Here is Claude's plan:
  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
   Steps
   1. Create planned.txt.
   2. Write the word hi into it.
  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
  %s
   Would you like to proceed?
   ❯ 1. Yes, and use auto mode
     2. Yes, manually approve edits
     3. Tell Claude what to change
        shift+tab to approve with this feedback
   ctrl+g to edit in Vim · ~/.claude/plans/demo.md""" % ("▔" * 80, "─" * 78)


def test_the_way_on_from_a_list_with_boxes():
    p = screen.parse(SEVERAL)
    assert [(o["label"], o["checked"]) for o in p["options"]] == [("Milk", True), ("Sugar", False), ("Type something else", False), ("Next", None)]
    assert p["at"] == 0 and p["ready"] and p["options"][0]["detail"] == "Milk" and not p["options"][2]["detail"]
    on = screen.parse(SEVERAL.replace("❯ 1.", "  1.").replace("       Next", "  ❯    Next"))
    assert on["at"] == 3 and on["ready"] and on["id"] == p["id"]


def test_a_plan():
    p = screen.parse(PLAN)
    assert not p["cut"] and p["title"] == "Ready to code?" and p["question"] == "Would you like to proceed?" and p["at"] == 0
    assert "Create planned.txt" in p["body"] and "preview" not in p["body"] and [o["label"] for o in p["options"]][2] == "Tell Claude what to change"


def test_the_composer_of_a_session_with_a_name():
    hint = '\x1b[39m❯\xa0\x1b[2mTry "write a test for <filepath>"\x1b[0m'
    for name in ("Plan: Extend the cart: (1) a method discount(perc…", "x", "Two words ─ and a line"):
        for lead in (100, 4):
            top = "─" * lead + " " + name + " ─"
            assert screen.composer("%s\n%s\n%s\n  auto mode on" % (top, hint, RULE)) == "empty"
            assert screen.composer("%s\n❯ half a sentence\n%s\n  auto mode on" % (top, RULE)) == "text"
            assert screen.composer("%s\n❯ one\n  two\n%s\n  auto mode on" % (top, RULE)) == "text"
    assert screen.composer("⏺ Done.\n── a title ──\nno composer here\n%s" % RULE) is None


def test_a_list_above_the_composer_of_a_session_with_a_name():
    said = "❯ 1. fix the login\n  2. run the tests\n\n✻ Working…\n%s\n❯ \n%s\n  esc to interrupt" % ("─" * 60 + " Shop work ─", RULE)
    assert screen.parse(said) is None


def test_the_line_beside_a_command_is_not_part_of_it():
    q = screen.parse(PERMISSION.replace(" touch hello.txt\n", " Make a file\n │ touch hello.txt &&\n │   ls\n"))
    assert "│" not in q["body"] and "touch hello.txt &&\nls" in q["body"].replace("  ls", "ls")
