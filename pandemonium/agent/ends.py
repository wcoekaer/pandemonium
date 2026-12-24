"""Loose ends: what sessions left behind in the git folders where they worked.

Two programs of their own do the looking, with low priority and a time limit, so that a huge repository or a busy machine holds nothing up:
- SCAN reads transcripts: which files a session changed, which commits it made, and how the last tests ended that it saw itself;
- GIT asks git what is not committed and not pushed. It only looks: no lock, no hook, no filter of a repository runs, nothing is fetched, nothing written.
"""

import asyncio
import json
import os
import signal
import sys
import time

from . import claude as claude_
from . import text as T
from .mux import Refused

DAYS = 21                           # how far back sessions count
SCANNING, ASKING, EACH = 30, 45, 8  # seconds for the transcripts, for all repositories, and for one

SCAN = r'''
import glob,json,os,re,signal,sys,time
q=json.load(sys.stdin);end=time.time()+q["seconds"];os.nice(15);signal.alarm(int(q["seconds"])+10);oldest=time.time()-q["days"]*86400
'''
# How to see that a command runs tests, and how they ended. trail.py uses it as well.
JUDGE = r'''W=r"""(?:[A-Za-z_]\w*=(?:"[^"\n]*"|'[^'\n]*'|(?!["'])[^\s;&|]*)|env|time|nice|command|exec|npx|bunx|timeout(?:\s+-\S+)*\s+\d+\w?|uv\s+run|poetry\s+run|pipenv\s+run|bundle\s+exec|pnpm\s+exec|yarn\s+exec|xvfb-run|perl\s+-e\s+'[^'\n]*')\s+"""
R=r"""[^;&|\n]*"""
P=(r"(?:py\.?test|tox|nox|jest|vitest|mocha|ctest|phpunit|rspec|bats)(?![\w./-])"+R, r"python[\d.]*\s+(?:-[A-Za-z]\s+)*-m\s+(?:pytest|unittest)\b"+R, r"(?:go|cargo|swift|dotnet|deno|mix)\s+(?:test|nextest)\b"+R,
   r"(?:npm|pnpm|yarn|bun)\s+(?:(?:run|-s|--\S+)\s+)*(?:test|check|e2e)[\w:.-]*"+R, r"g?make\s+(?:-C\s*\S+\s+|-(?!C)\S+\s+|\w+=\S+\s+)*(?:test|check|verify)[\w-]*"+R, r"playwright\s+test\b"+R, r"node\s+--test\b"+R,
   r"mvnw?\b"+R+r"\b(?:test|verify)\b"+R, r"gradlew?\b"+R+r"(?:\b|:)(?:test|check)\w*"+R, r"xcodebuild\b"+R+r"\btest(?:-without-building)?\b"+R)
RUN=re.compile(r"(?:^|[;&|(\n])\s*(?:"+W+r")*((?:[\w.~/-]*/)?(?:"+"|".join(P)+"))")
COMMIT=re.compile(r"\bgit\b[^;&|\n]*\b(?:commit|merge|cherry-pick|revert|rebase|am)\b")
HASH=re.compile(r"^\[[^\]\n]{1,150} ([0-9a-f]{7,40})\] ",re.M)
BAD=[re.compile(x,re.M) for x in (r"^.*\b([1-9]\d*) (?:failed|errors?)\b.*?(?: in [\d.]+s.*)?$",r"^(?:FAIL\b|--- FAIL|panic: |not ok ).*$",r"^test result: FAILED.*$",r"^FAILED \(.*\)$",r"^# fail [1-9]\d*$",r"^.*\*\* TEST FAILED \*\*.*$",r"^.*, with [1-9]\d* failures?\b.*$",
     r"^.*BUILD FAIL(?:ED|URE).*$",r"^.*\b[1-9]\d* tests? failed out of \d+.*$",r"^\d+ examples?, [1-9]\d* failures?.*$",r"^(?:FAILURES!|Tests: .*Failures: [1-9]).*$")]
GOOD=[re.compile(x,re.M) for x in (r"^.*\b[1-9]\d* passed\b.*$",r"^ok\s+\S+.*$",r"^test result: ok\..*$",r"^OK(?: \(.*\))?$",r"^# pass [1-9]\d*$",r"^.*\*\* TEST SUCCEEDED \*\*.*$",r"^.*\btests?, with 0 failures\b.*$",r"^.*BUILD SUCCESS(?:FUL)?\b.*$",
     r"^.*100% tests passed.*$",r"^[1-9]\d* examples?, 0 failures.*$")]
def stamp(t):
    import calendar
    m=re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)",str(t or ""));return calendar.timegm(tuple(int(x) for x in m.groups())+(0,0,0)) if m else 0
def bare(c):
    """A command without the texts in it: what stands in a heredoc or in a long quote was not run. Cut, because the patterns here take long with endless ones."""
    c=re.sub(r"<<-?[ \t]*(['\"]?)(\w+)\1.*?(?:^[ \t]*\2[ \t]*$|\Z)"," ",c[:8000],flags=re.S|re.M)
    return re.sub(r"\"[^\"]*\n[^\"]*\"|'[^']*\n[^']*'","''",c)[:4000]
def place(c,cwd):
    m=re.match(r"\s*cd\s+(\"[^\"\n]+\"|'[^'\n]+'|[^\s;&|]+)\s*(?:&&|;|\n)",c);d=cwd
    if m: d=os.path.join(cwd,os.path.expanduser(m.group(1).strip("\"'")))
    m=re.search(r"\bmake\s+(?:-\S+\s+)*-C\s*([^\s;&|]+)",c)
    if m: d=os.path.join(d,os.path.expanduser(m.group(1).strip("\"'")))
    return os.path.normpath(d) if d.startswith("/") else ""
def judged(out,code,c):
    """failed, passed or unknown, and the line that says so. Only what the output and the exit code leave no doubt about."""
    t="\n".join(x[:2000] for x in re.sub(r"\x1b\[[0-9;?]*[A-Za-z]","",out[-30000:]).split("\n"))
    for kind,some in (("failed",BAD),("passed",GOOD)):
        hit=[m for r in some for m in r.finditer(t)]
        if hit:
            line=" ".join(max(hit,key=lambda m:m.start()).group(0).strip("= ").split())[:140]
            if kind=="passed" and code!=0: return ("failed" if not re.search(r"[;|\n]|&&",re.sub(r"^\s*cd\s+[^;&|\n]+&&","",c)) and 0<(code or 0)<124 else "unknown"),line
            return kind,line
    c=re.sub(r"^\s*cd\s+[^;&|\n]+&&","",c.strip())
    if code==0 and not re.search(r"[;|\n]",c): return "passed",""
    if code is not None and 0<code<124 and not re.search(r"[;|\n]|&&",c): return "failed",""
    return "unknown",""
'''
SCAN += JUDGE + r'''class File:
    def __init__(s,old): s.pos,s.edits,s.made,s.hashes,s.tests,s.cwds,s.pend=old.get("pos",0),{},[],{},{},{},old.get("pend") or {}
    def ran(s,c,cwd,began,at,out,code,seen=True):
        b=bare(c);d=place(b,cwd);m=RUN.search(b)
        if m and d and seen:
            state,line=judged(out,code,b)
            if d not in s.tests or s.tests[d]["at"]<=at: s.tests[d]={"state":state,"at":at,"command":re.sub(r"\s*\d?[<>]+\s*$",""," ".join(m.group(1).split()))[:140],"said":line}
        if d and COMMIT.search(b) and code in(0,None):
            s.made.append([d,began,at])
            for h in HASH.findall(out[:20000]): s.hashes[h]=at
    def claude(s,raw):
        if not(b'"tool_use"' in raw or s.pend and b'"tool_result"' in raw): return
        d=json.loads(raw);at=stamp(d.get("timestamp"));cwd=str(d.get("cwd") or "");c=(d.get("message") or {}).get("content")
        if cwd: s.cwds[cwd]=max(at,s.cwds.get(cwd,0))
        for b in c if isinstance(c,list) else []:
            if not isinstance(b,dict): continue
            g=b.get("input") if isinstance(b.get("input"),dict) else {}
            if b.get("type")=="tool_use" and b.get("name") in("Edit","Write","MultiEdit","NotebookEdit"):
                p=str(g.get("file_path") or g.get("notebook_path") or "")
                if p.startswith("/"): s.edits[os.path.normpath(p)]=at
            elif b.get("type")=="tool_use" and b.get("name")=="Bash":
                k=str(g.get("command") or "");n=bare(k)
                d2=place(n,cwd)
                if d2 and d2!=cwd: s.cwds[d2]=max(at,s.cwds.get(d2,0))
                if (RUN.search(n) or COMMIT.search(n)) and not g.get("run_in_background"): s.pend[str(b.get("id"))]=[k[:20000],cwd,at];s.pend=dict(list(s.pend.items())[-40:])
            elif b.get("type")=="tool_result" and str(b.get("tool_use_id")) in s.pend:
                k,cwd2,began=s.pend.pop(str(b["tool_use_id"]));x=b.get("content");out=x if isinstance(x,str) else "\n".join(str(y.get("text") or "") for y in x or [] if isinstance(y,dict))
                r=d.get("toolUseResult") if isinstance(d.get("toolUseResult"),dict) else {};m=re.match(r"(?:Error: )?Exit code (\d+)",out)
                code=int(m.group(1)) if m else None if b.get("is_error") or r.get("interrupted") else 0
                if r.get("backgroundTaskId") or "running in background with ID" in out[:300]: continue
                s.ran(k,cwd2,began,at,out,code,bool(m) or not b.get("is_error"))
    def codex(s,raw):
        h=raw[:400]
        if b'"turn_context"' in h or b'"session_meta"' in h:
            d=json.loads(raw);c=str((d.get("payload") or {}).get("cwd") or "")
            if c: s.cwds[c]=max(stamp(d.get("timestamp")),s.cwds.get(c,0))
            return
        if b'"item_completed"' not in h and b'_end"' not in h: return
        d=json.loads(raw);at=stamp(d.get("timestamp"));p=d.get("payload") or {};i=p.get("item") if isinstance(p.get("item"),dict) else p;k=i.get("type")
        if k in("FileChange","patch_apply_end") and i.get("status")!="failed" and i.get("success") is not False:
            for f in i.get("changes") or {}:
                if str(f).startswith("/"): s.edits[os.path.normpath(str(f))]=at
        elif k in("CommandExecution","exec_command_end"):
            c=i.get("command");c=str(c[-1]) if isinstance(c,list) and c else str(c or "");cwd=str(i.get("cwd") or "");e=i.get("exit_code")
            began=p["started_at_ms"]/1000 if isinstance(p.get("started_at_ms"),(int,float)) else at-60
            if cwd: s.cwds[cwd]=max(at,s.cwds.get(cwd,0))
            s.ran(c,cwd,began,at,str(i.get("aggregated_output") or ""),e if isinstance(e,int) else None)
files=[]
for root in q["claude"]:
    files+=[(p,os.path.basename(p)[:-6],"claude") for p in glob.glob(os.path.join(root,"*","*.jsonl"))]
    files+=[(p,os.path.relpath(p,root).split(os.sep)[1],"claude") for p in glob.glob(os.path.join(root,"*","*","subagents","**","agent-*.jsonl"),recursive=True)]
for root in q["codex"]: files+=[(p,p[-42:-6],"codex") for p in glob.glob(os.path.join(root,"**","rollout-*.jsonl"),recursive=True)]
seen=[]
for p,sid,tool in files:
    try: t=os.stat(p)
    except OSError: continue
    if t.st_mtime>oldest: seen.append((t.st_mtime,p,sid,tool,t.st_size))
seen.sort(reverse=True);late=False
print(json.dumps({"there":[x[1] for x in seen[:2000]]}))
for at,p,sid,tool,size in seen[:2000]:
    old=q["known"].get(p) or {}
    if old.get("pos",0)>size: old={}
    if old.get("pos",0)==size: continue
    if p in q["stuck"]: late=True;continue
    if time.time()>end: late=True;break
    print(json.dumps({"began":p}),flush=True)
    f=File(old)
    try:
        with open(p,"rb") as h:
            h.seek(f.pos)
            for raw in h:
                if not raw.endswith(b"\n"): break
                f.pos+=len(raw)
                if len(raw)<8000000:
                    try: (f.claude if tool=="claude" else f.codex)(raw)
                    except (ValueError,TypeError,AttributeError,KeyError): pass
                if time.time()>end: late=True;break
    except OSError:
        print(json.dumps({"began":""}),flush=True)
        continue
    print(json.dumps({"file":p,"new":not old,"id":sid,"tool":tool,"last":at,"pos":f.pos,"edits":f.edits,"made":f.made[-200:],"hashes":f.hashes,"tests":f.tests,"cwds":f.cwds,"pend":f.pend}),flush=True)
print(json.dumps({"late":late}))
'''

GIT = r'''
import json,os,re,signal,subprocess,sys,time
q=json.load(sys.stdin);end=time.time()+q["seconds"];os.nice(15);home=q["home"];mac=sys.platform=="darwin";now=None
def over(*_):
    if now and now.poll() is None: now.kill()
    os._exit(1)
signal.signal(signal.SIGALRM,over);signal.signal(signal.SIGTERM,over);signal.alarm(int(q["seconds"])+10)
KEEP=[os.path.join(home,x) for x in("Documents","Desktop","Downloads","Library","Movies","Music","Pictures")]+["/Volumes","/Network"] if mac else ["/proc","/sys","/dev"]
def private(p): return any(p==k or p.startswith(k+"/") for k in KEEP)       # macOS asks before a program may look there
def real(p):
    """The path without links, or None when it leads somewhere private. It never looks into such a place to find out."""
    left=[x for x in p.split("/") if x and x!="."][::-1];at="";links=0
    while left:
        x=left.pop()
        if x=="..": at=at.rpartition("/")[0];continue                      # of where a link has led, not of its name
        at+="/"+x
        if private(at): return None
        try: to=os.readlink(at)
        except OSError: continue
        except ValueError: return None                                     # a name that no file can have
        links+=1
        if links>40: return None
        at="" if to.startswith("/") else at.rpartition("/")[0]
        left+=[y for y in to.split("/") if y and y!="."][::-1]
    return at or "/"
def leads(g):
    """Whether a .git is there that leads to no private place, also when it only names the folder where the repository is."""
    if real(g) is None: return None
    if os.path.isdir(g): return True
    if not os.path.isfile(g): return False
    try:
        with open(g,"rb") as f: said=f.read(5000).decode("utf-8","surrogateescape")
    except OSError: return None
    return True if not said.startswith("gitdir:") or real(os.path.join(os.path.dirname(g),said[7:].strip())) else None
def odd(root):
    """Why git should not even read the settings of a repository: it would open what they name, also where macOS asks you first."""
    g=os.path.join(root,".git")
    if os.path.isfile(g):
        with open(g,"rb") as f: g=real(os.path.join(root,f.read(5000).decode("utf-8","surrogateescape")[7:].strip()))
    elif not os.path.lexists(os.path.join(g,"HEAD")): return "Its .git is not complete, so I do not look."      # git would look elsewhere
    dirs=[g];c=os.path.join(g or "/","commondir")
    if g and os.path.lexists(c):
        if real(c) is None: return "Its settings lead somewhere else, so I do not look."
        if os.path.isfile(c):
            with open(c,"rb") as f: dirs.append(real(os.path.join(g,f.read(5000).decode("utf-8","surrogateescape").strip())))
    for d in dirs:
        if d is None or os.path.isdir(d) and any(real(os.path.join(d,x)) is None for x in os.listdir(d)): return "Its settings lead somewhere else, so I do not look."
        for x in("config","config.worktree","info/exclude","info/attributes","objects/info/alternates"):
            at=os.path.join(d,x)
            if not os.path.lexists(at): continue
            if real(at) is None or not os.path.isfile(at): return "Its settings lead somewhere else, so I do not look."
            if x.startswith("info"): continue
            with open(at,"rb") as f: said=f.read(4000001)
            if len(said)>4000000: return "Its settings are too long, so I do not look."
            if x.startswith("config") and re.search(rb"(?i)\[\s*include",said): return "Its settings include another file, so I do not look."
            if x.startswith("objects") and any(real(os.path.join(d,"objects",y.decode("utf-8","surrogateescape"))) is None for y in said.split(b"\n") if y.strip()): return "Its history is somewhere else, so I do not look."
    return ""
tops={}
def top(p):
    """The folder of the repository that a folder belongs to, or None."""
    way=[];at=p
    while at.strip("/"):
        if at in tops: found=tops[at];break
        way.append(at);there=leads(os.path.join(at,".git"))
        if there is not False: found=at if there else None;break
        at=os.path.dirname(at)
    else: found=None
    if found==home: found=None                                             # settings kept in git: looking would mean all of the home folder
    for x in way: tops[x]=found
    return found
class Late(Exception): pass
class No(Exception): pass
ENV={"PATH":os.environ.get("PATH","/usr/bin:/bin"),"HOME":home,"LC_ALL":"C","GIT_OPTIONAL_LOCKS":"0","GIT_TERMINAL_PROMPT":"0","GIT_NO_LAZY_FETCH":"1","GIT_ALLOW_PROTOCOL":"none","GIT_SSH_COMMAND":"false","GIT_ASKPASS":"false","GIT_PAGER":"cat","GIT_EDITOR":"false"}
FIXED=["-c","core.fsmonitor=false","-c","core.hooksPath=/dev/null","-c","log.showSignature=false","-c","gc.auto=0","-c","maintenance.auto=false"]
def git(root,*args,ok=(0,),until=0,more=()):
    global now
    left=min(until,end)-time.time()
    if left<=0: raise Late
    now=subprocess.Popen(["git","-C",root,*FIXED,*more,*args],env=ENV,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    try: out,err=now.communicate(timeout=left)
    except subprocess.TimeoutExpired:
        now.kill();now.communicate();raise Late
    if now.returncode not in ok: raise No(" ".join(err.decode("utf-8","replace").split())[:200] or "git ended with an error")
    return out.decode("utf-8","replace") if now.returncode==0 else ""
def look(root,first,looked):
    until=time.time()+q["each"];r={"repo":root};why=odd(root)
    if why: raise No(why)
    named=[git(root,"config","--path","--get",k,ok=(0,1),until=until).strip("\n") for k in("core.excludesFile","core.attributesFile")]          # a tilde is worked out by git
    if any(n and real(os.path.join(root,n)) is None for n in named): raise No("Its settings lead somewhere else, so I do not look.")
    config=[x.partition("\n") for x in git(root,"config","--null","--get-regexp",r"^(filter\..*\..*|remote\..*\.url)$",ok=(0,1),until=until).split("\0") if x]
    names={k[7:k.rindex(".")] for k,_,_ in config if k.startswith("filter.")}
    if any("=" in n or "\n" in n or "\ufffd" in n for n in names): raise No("It has an odd filter, so I do not look.")
    more=[y for n in sorted(names) for x in("clean=","smudge=","process=","required=false") for y in("-c","filter.%s.%s"%(n,x))]      # a filter is a program, and some write
    where=git(root,"rev-parse","--path-format=absolute","--show-toplevel","--git-common-dir",until=until).splitlines()
    if real(where[0])!=root: raise No("Its files are somewhere else.")
    common=where[1]
    text=git(root,"status","--porcelain=v2","--branch","-z","--no-renames","--no-ahead-behind","--untracked-files=normal","--ignore-submodules=dirty",until=until,more=more)
    files=[];r["branch"]="";head=""
    for x in text.split("\0"):
        if x.startswith("# branch.head "): r["branch"]=x[14:]
        elif x.startswith("# branch.oid "): head=x[13:]
        elif x[:2]=="1 ": files.append(x.split(" ",8)[8])
        elif x[:2]=="u ": files.append(x.split(" ",10)[10])
        elif x[:2]=="? ": files.append(x[2:])
    aged=[]
    for f in files[:3000]:
        try: at=int(os.lstat(os.path.join(root,f)).st_mtime)
        except OSError: at=0
        aged.append([f,at])
    aged.sort(key=lambda x:-x[1]);known=[a for _,a in aged if a]
    r.update(files=len(files),names=aged[:80],newest=max(known,default=0),oldest=min(known,default=0),remote=any(k.startswith("remote.") for k,_,_ in config),commits=0,last=[],branches=[])
    if head and head!="(initial)" and r["remote"]:
        r["commits"]=int(git(root,"rev-list","--count","HEAD","--not","--remotes","--",until=until) or 0)
        if r["commits"]: r["last"]=[x.split("\x1f",2) for x in git(root,"log","--no-show-signature","--no-color","--format=%H%x1f%ct%x1f%s","-n","30","HEAD","--not","--remotes","--",until=until).split("\n") if x.count("\x1f")>=2]
        if common not in first:
            first.add(common)
            try:
                for x in git(root,"for-each-ref","--sort=-committerdate","--count=25","--format=%(refname)%1f%(committerdate:unix)%1f%(worktreepath)","refs/heads",until=until).split("\n"):
                    if x.count("\x1f")<2: continue
                    ref,at,used=x.split("\x1f",2)
                    if used and real(used) in looked or not at.isdigit() or time.time()-int(at)>30*86400 or len(r["branches"])>=6: continue
                    n=int(git(root,"rev-list","--count",ref,"--not","--remotes","HEAD","--",until=until) or 0)
                    if n: r["branches"].append([ref[11:],n,int(at)])
            except (No,ValueError): pass
    return r
places,order={},[]
for p in q["places"]:
    at=real(p) if p.startswith("/") else None
    while at and len(at)>1 and not os.path.isdir(at): at=os.path.dirname(at)
    places[p]=top(at) if at else None
    if places[p] and places[p] not in order: order.append(places[p])
order.sort(key=lambda r:q["last"].get(r,0))                                # those that had to wait come first now
print(json.dumps({"tops":places,"real":{p:real(p) for p in q["files"]}}),flush=True);first=set();late=False
for root in order[:q["most"]]:
    if time.time()>end: late=True;break
    try: r=look(root,first,set(order[:q["most"]]))
    except Late: r={"repo":root,"trouble":"It took too long."}
    except No as e:
        if "not a git repository" in str(e): continue                       # a worktree whose repository is gone
        r={"repo":root,"trouble":"It belongs to another user, so git does not look." if "dubious ownership" in str(e) else str(e)}
    except (OSError,ValueError,IndexError) as e: r={"repo":root,"trouble":"I cannot read it (%s)."%type(e).__name__}
    print(json.dumps(r),flush=True)
print(json.dumps({"late":late or len(order)>q["most"]}))
'''


async def program(source, given, seconds):
    """Runs one of the two and returns what it said, also when it did not finish. It ends with everything it started."""
    p = await asyncio.create_subprocess_exec(sys.executable or "python3", "-c", source, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
                                             start_new_session=True, limit=64 << 20)
    out = []

    async def listen():
        p.stdin.write(json.dumps(given).encode())
        await p.stdin.drain()
        p.stdin.close()
        while True:
            line = await p.stdout.readline()
            if not line:
                return
            out.append(json.loads(line))
    try:
        await asyncio.wait_for(listen(), seconds)
    except (asyncio.TimeoutError, ValueError, OSError):
        out.append({"late": True})
    else:
        if not out or "late" not in out[-1]:
            out.append({"late": True, "broken": True})      # it ended before it was done
    finally:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        await p.wait()
    return out


class Ends:
    def __init__(self, home, scan=SCANNING, ask=ASKING, each=EACH):
        self.home, self.scanning, self.asking, self.each = home, scan, ask, each
        self.known = {}                     # transcript -> what was found in it so far
        self.repos, self.last = {}, {}      # repository -> what git said, and when it was asked
        self.stuck = set()                  # transcripts that did not come to an end; without them, the others get their turn
        self.busy = asyncio.Lock()

    async def read(self, claude, codex):
        """Goes on with the transcripts where it stopped the last time. Returns whether there is more to read."""
        late, began = False, ""
        for d in await program(SCAN, {"stuck": sorted(self.stuck), "claude": claude, "codex": codex, "days": DAYS, "seconds": self.scanning, "known": {p: {"pos": f["pos"], "pend": f["pend"]} for p, f in self.known.items()}}, self.scanning + 12):
            if "there" in d:
                there = set(d["there"])
                self.known = {p: f for p, f in self.known.items() if p in there}
            elif "began" in d:
                began = d["began"]
            elif "file" in d:
                began = ""
                self.add(d)
            late = late or bool(d.get("late"))
        if began:
            self.stuck.add(began)
        return late

    def add(self, d):
        f = self.known.get(d["file"])
        if not f or d["new"]:
            f = self.known[d["file"]] = {"edits": {}, "made": [], "hashes": {}, "tests": {}, "cwds": {}}
        f.update(id=d["id"], tool=d["tool"], last=d["last"], pos=d["pos"], pend=d["pend"], made=(f["made"] + d["made"])[-200:])
        f["edits"] = dict(sorted({**f["edits"], **d["edits"]}.items(), key=lambda x: x[1])[-500:])
        f["hashes"] = dict(list({**f["hashes"], **d["hashes"]}.items())[-300:])
        f["cwds"] = {k: max(v, f["cwds"].get(k, 0)) for k, v in {**f["cwds"], **d["cwds"]}.items()}
        f["tests"].update(d["tests"])

    async def git(self, places, files=(), seconds=None, most=40):
        """What git says about the repositories these folders belong to: ({folder: repository}, {file: without links}, [repository], late)."""
        tops, real, repos, late = {}, {}, [], False
        seconds = seconds or self.asking
        for d in await program(GIT, {"places": list(places), "files": list(files), "home": self.home, "seconds": seconds, "each": self.each, "most": most, "last": self.last if most > 1 else {}}, seconds + 12):
            if "tops" in d:
                tops, real = d["tops"], d["real"]
            elif "repo" in d:
                repos.append(d)
            else:
                late = late or bool(d.get("late"))
                if d.get("broken"):
                    raise Refused("Looking ended with an error, so this is not known.")
        return tops, real, repos, late

    async def one(self, folder):
        """The state of the repository of one folder, or None."""
        folder = os.path.expanduser(str(folder))
        repos = (await self.git([folder], seconds=10, most=1))[2]
        return dict(repos[0], folder=T.short(repos[0]["repo"])) if repos else None

    async def look(self, claude, codex, live, path):
        """Everything: `live` are the open sessions, `path` finds the transcript of a closed Claude session."""
        if self.busy.locked():
            raise Refused("It is looking already.")
        async with self.busy:
            late = await self.read(claude, codex)
            used = {}                                       # folder -> when somebody was there last
            for f in self.known.values():
                for d, at in list(f["cwds"].items()) + [(os.path.dirname(e), at) for e, at in f["edits"].items()] + [(d, t["at"]) for d, t in f["tests"].items()]:
                    used[d] = max(at, used.get(d, 0))
            for s in live.values():
                if s.get("cwd"):
                    used[s["cwd"]] = max(s.get("last") or 0, used.get(s["cwd"], 0))
            oldest = time.time() - DAYS * 86400
            places = [d for d, at in sorted(used.items(), key=lambda x: -x[1]) if at > oldest][:3000]
            files = list(dict.fromkeys(e for f in self.known.values() for e in f["edits"]))[-6000:]
            tops, real, repos, more = await self.git(places, files)
            there = {t for t in tops.values() if t}
            self.repos = {k: r for k, r in dict(self.repos, **{r["repo"]: r for r in repos}).items() if k in there}         # those that were not looked at this time stay as they were
            self.last = {k: t for k, t in dict(self.last, **{r["repo"]: time.time() for r in repos}).items() if k in there}
            out, more = [], more and len(self.last) < len(there)
            for r in map(dict, self.repos.values()):
                r["folder"] = T.short(r["repo"])
                r["name"] = T.repo(r["repo"])
                r["tests"] = self.tests(r["repo"], tops)
                r["who"] = [] if r.get("trouble") else self.who(r, tops, real)
                out.append(r)
            names = await asyncio.get_running_loop().run_in_executor(None, self.names, {w["id"]: w["tool"] for r in out for w in r["who"]}, dict(live), path)
            for r in out:
                r["who"] = [dict(w, title=names.get(w["id"], "")) for w in r["who"]]
            return {"repos": out, "late": late or more, "at": int(time.time())}

    def tests(self, repo, tops):
        """The last result of a test that a session saw in this repository, or None."""
        found = [dict(t, session=f["id"]) for f in self.known.values() for d, t in f["tests"].items() if tops.get(d) == repo]
        return max(found, key=lambda t: t["at"], default=None)

    def who(self, r, tops, real):
        """The sessions that left this: they changed the files, or made the commits. `sure` is false when it only fits the time."""
        root = r["repo"] + "/"
        open_, folders = {root + n for n, _ in r["names"] if not n.endswith("/")}, tuple(root + n for n, _ in r["names"] if n.endswith("/"))
        found = {}
        for f in self.known.values():
            mine = {real.get(e) or e: at for e, at in f["edits"].items()}
            files = {e: at for e, at in mine.items() if e in open_ or folders and e.startswith(folders)}
            made = [(d, a, b) for d, a, b in f["made"] if tops.get(d) == r["repo"]]
            commits = [int(at) for h, at, _ in r["last"] if any(h.startswith(x) for x in f["hashes"]) or any(a - 2 <= int(at) <= b + 2 for _, a, b in made)]
            if files or commits:
                w = found.setdefault(f["id"], {"id": f["id"], "tool": f["tool"], "files": 0, "commits": 0, "at": 0, "sure": True})
                w["files"], w["commits"] = w["files"] + len(files), w["commits"] + len(commits)
                w["at"] = max([w["at"]] + list(files.values()) + commits)
        if not found and (r["files"] and r["newest"] or r["last"]):
            at = r["newest"] or int(r["last"][0][1])
            near = {}                                       # whoever was in there then or since, the closest first
            for f in self.known.values():
                last = max((t for d, t in f["cwds"].items() if tops.get(d) == r["repo"]), default=0)
                if last > at - 1800 and last > near.get(f["id"], (0,))[0]:
                    near[f["id"]] = (last, f["tool"])
            return [{"id": i, "tool": tool, "files": 0, "commits": 0, "at": last, "sure": False} for i, (last, tool) in sorted(near.items(), key=lambda x: abs(x[1][0] - at))[:2]]
        return sorted(found.values(), key=lambda w: -w["at"])[:4]

    @staticmethod
    def names(ids, live, path):
        out = {}
        for sid, tool in list(ids.items())[:80]:
            if sid in live:
                out[sid] = live[sid]["title"]
            elif tool == "claude":
                p = path(sid)
                out[sid] = ((claude_.glance(p) if p else None) or {}).get("title", "")
        return out
