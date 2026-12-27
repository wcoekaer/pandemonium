# AI-PM

An optional module of [Pandemonium](../README.md). Everything about it is in this folder.

Somebody you trust, such as a product manager, wants to know what your products do, what changed, and what can be promised to a customer. The answers are in the source. AI-PM lets
them ask Claude, who reads it and answers in plain words, or makes a PDF, slides, a document, or a page to browse, with diagrams and pictures of screens drawn from the source.

![AI-PM in its five looks: flocks of dots, an answer next to a city in the morning, drops of liquid metal, a map with mountains, the same city at night, and a harp](picture.webp)

- They sign in with a **token** that you make at home, in Settings, *AI-PM*. There is no user name and no password. You choose for each person which projects exist for them, and what they may
  use in a day. *New token* and *Remove* count at once, also for a browser that is signed in and in the middle of an answer. *Remove* deletes what they asked and got as well.
- Each project is a flock, a mountain or a tower, and what Claude reads lights up while it reads. Choose one or more to keep a question to them.
- Everything that was made stays under *Results*, to look at or to download. Pages that Claude made are closed off: no script runs in them, and they cannot reach the internet, also after you download them.
- *Look* has five worlds, each for day and night: Murmur, Mercury, Relief, Skyline and Strings. The last one can be played.

**Nothing can be changed from there.** It is not a rule that Claude is asked to follow; the machine does not allow it:

| Who | May | May not |
|---|---|---|
| The keeper | fetch the main branch of each repository every five minutes, with a key that can only read | be reached by anybody |
| Claude | read the projects of the person who asks, and write in an empty folder of that conversation | see other projects, the internet, the keys, or anything else of the machine; become another user |
| The relay | pass on what Claude Code sends to Anthropic, with your API key, until the limit of the question is reached | read projects; pass on anything that would open an address or run a tool on the other side |
| The website | show answers and files to whoever has a token, and ask questions for them | read the files of the projects, or any key |

These are four accounts without a sign-in on a machine that has nothing else to do. It has no way back to your console, and no key that can write to a repository. Files that look like they hold a secret (`.env`, keys,
wallets) are left out, and what looks like a secret in other files is masked. That is a second line and not a promise: a repository should hold no secrets.

**What it needs:** a small machine with Oracle Linux 10 (2 cores and 16 GB are enough) with two disks of its own, `/data` and `/scratch`; a name that points to it, with ports 80 and 443 open; an API key from the [Claude Console](https://platform.claude.com),
where you should also set a limit for the month and turn off web fetch and web search under *Capabilities*, as a second lock; and for private repositories one [fine-grained token](https://github.com/settings/personal-access-tokens) of GitHub for each owner, with *Contents: Read-only* and nothing more. These tokens expire: projects stay as they are then, until you type in new ones.

```bash
git clone https://github.com/wcoekaer/pandemonium.git && cd pandemonium
sudo mkdir -p /etc/aipm && sudo cp aipm/deploy/aipm.example.yaml /etc/aipm/aipm.yaml     # then edit it: the name, and the projects
sudo aipm/deploy/install.sh                  # again after each update
sudo aipm/deploy/office.sh                   # LibreOffice, to turn slides and documents into PDFs
sudo /opt/aipm/bin/aipm key anthropic        # asks for the key, and does not show it
sudo /opt/aipm/bin/aipm key github OWNER
```

At home, name it in `config.yaml`, as you would type it after `ssh`, for a user who may use `sudo` there: `aipm: admin@pm.example.com`. After a restart of the console, *AI-PM* is in Settings.
Without the console, `sudo /opt/aipm/bin/aipm people add "Robin" --projects Shop,Shop-iOS` does the same.

What is asked, and what Claude reads for it, goes to Anthropic under the terms of your API key. Claude Opus 5.6, which is set at first, is only available to organizations that let Anthropic keep requests for 30 days;
`model` in `aipm.yaml` takes another one.

## How it is built

AI-PM is a program of its own for a machine of its own, and shares only `hush.py`, `util.js` and `markdown.js` with the console. The console is for one person who may do everything, so a visitor
in it would be one mistake away from a shell. Rejected: a role in the console (the reason above), a container next to it (the same machine, and the same keys within reach), and a service of
somebody else (the source would have to go there).

- **Four accounts that do not trust each other.** `keeper.py` fetches and is the only one with the tokens of GitHub. `relay.py` has the API key. `runner.py` starts Claude Code and is the only one that can
  read the projects. `site.py` talks to the internet, and can read neither. Two Unix sockets connect them, each open to one group. systemd takes everything else away from each of them. One thing the website is
  trusted with: it tells the runner whose question it is and which projects that person has. Whoever broke into the website could ask about all projects there, but still change none, and reach no key.
- **Read-only is a property of the machine.** The keeper writes each version of a project into a new folder and turns a link; the runner's account has no right to write there. Around Claude Code is bubblewrap, with
  only the projects of the person who asks, bound read-only, an empty folder to work in, no network, and no further namespaces. So Claude Code may use all its tools without asking, and a repository
  that tells it to do something else finds nothing to do it with. `CLAUDE.md` files, hooks and tool servers of the projects are not loaded.
- **The relay** knows the form of what Claude Code sends, and refuses everything else: `KEYS`, `BLOCKS`, `BETAS`. A list of what is forbidden was not enough, because a tool that works on Anthropic's side, such as fetching a page, can
  be defined in `tools`, but also in the middle of a message, and that would be a way out. What is sent on is the checked request written anew. When a new version of Claude Code sends something new, the relay says so in its log, and
  the lists have to grow. The sandbox has a key that is good for nothing.
- **What it costs** is counted in the relay, from what the model says it used, because everything in the sandbox can be told to lie or to end early. Each question gets a socket of its own with its own budget. Before a request goes out, the most it
  can cost is held back, and its answer may only be as long as there is money for. The website writes the whole budget of a question down when it begins and gives the rest back at the end, so nothing is lost when a part is stopped.
- **Access is looked at all the time**: at each request, before each message to an open page, and once a second for questions that are being answered. When somebody's list gets shorter, conversations that saw more cannot go on, because Claude would
  remember. Whoever is removed is out even when the disk is full, and what they asked and got is deleted.
- **Files that Claude made** are not trusted, because a repository may have told Claude what to put in them. Pages are shown in a frame without an origin, under a policy without any address, and **no script runs in them**: WebRTC is a way out of a browser that
  no policy closes. A page that is downloaded is packed into the same kind of frame. Drawings (SVG) are treated like pages, other pictures and PDFs are shown as such, and everything else is only a download.
  Links in answers show their whole address before they open. Symbolic links in the folder are not followed.
- **One question cannot take everything.** What a sandbox writes is on `/scratch`, away from the results and the list of people. The kernel counts memory and processes for each question apart, and calls that nothing here needs (such as `io_uring` and `bpf`)
  are closed. A person can have one question fewer than `at_once` at the same time, 20 open pages and 20 sign-ins.
- **Tokens** are kept as a hash. They come after the `#` of a link, which no server sees, and the page removes them from the address at once. The console asks for them over ssh and keeps no copy; nobody can make one from
  outside, and no key for scripts can.
- **The stage** is the idea of the page: not a list of messages, but the projects themselves, and an answer as an article next to them, with the question as its headline. Each world gets the same list and the same events
  (`world.js`), and only draws. Three use WebGL; without it, Skyline is shown, which needs none. When a picture takes too long, the next ones are coarser. Who asked their computer for less movement gets a still picture.

What is where in this folder:

| | |
|---|---|
| `keeper.py`, `relay.py`, `runner.py`, `site.py` | the four services |
| `screen.py`, `people.py`, `shelf.py`, `config.py` | what is masked, who may come in, what was made for them, the settings |
| `web/` | the pages of the visitor |
| `sandbox/` | what Claude finds around it |
| `deploy/` | the installer for the machine, and an example of its settings |
| `console.py`, `console.js` | the part in Pandemonium: Settings, *AI-PM*. It is not copied to the machine |

`console.py` says which requests it answers and which of them work from outside; the rules for that are in `pandemonium/modules.py`. To do without AI-PM, leave `aipm` out of `config.yaml`: nothing of it is loaded then. The
folder can also be deleted, with `tests/test_aipm_*.py`.
