"""Finds words in everything that was said, in conversations of any age.

Runs as a program of its own with low priority, so that nothing else has to wait: python -c SOURCE < {"words": [...], "files": [...]}
"""

SOURCE = r'''
import json,os,sys,time
q=json.load(sys.stdin);words=[w.lower() for w in q["words"]];end=time.time()+q["seconds"];found=[];back=0;full=True
os.nice(10)
def said(d):
    """(who, text, id) of a line, when it holds something that was said."""
    m=d.get("message") or {};p=d.get("payload") or {};k=d.get("type")
    if k in("user","assistant") and not d.get("isMeta"):
        c=m.get("content");t=c if isinstance(c,str) else "\n".join(b.get("text") or "" for b in c or [] if isinstance(b,dict) and b.get("type")=="text")
        return ("you" if k=="user" else "agent"),t,d.get("uuid") or ""
    if k=="response_item" and p.get("type")=="message" and p.get("role") in("user","assistant"):
        return ("you" if p["role"]=="user" else "agent"),"\n".join(str(b.get("text") or "") for b in p.get("content") or [] if isinstance(b,dict)),str(p.get("id") or "")
    return None
for path,sid,tool in q["files"]:
    if time.time()>end: full=False;break
    hits=[]
    try:
        at=os.path.getmtime(path)
        with open(path,"rb") as f:
            for raw in f:
                if not(b'"type":"text"' in raw or b'"type":"user"' in raw and b'"content":"' in raw or b'"response_item"' in raw[:200] and b'"message"' in raw[:400]) or len(raw)>2000000: continue
                low=raw.lower()
                if not all(w.isascii() and json.dumps(w)[1:-1].encode() in low or not w.isascii() for w in words): continue
                try: s=said(json.loads(raw))
                except (ValueError,AttributeError,TypeError): continue
                if not s: continue
                t=s[1].lower()
                if not s[1].lstrip().startswith("<") and all(w in t for w in words):
                    i=min(t.find(w) for w in words);a=max(0,i-90)
                    hits.append({"who":s[0],"id":s[2],**({"wide":s[1][max(0,i-4000):i+4000]} if q.get("wide") else {}),"text":("\u2026" if a else "")+" ".join(s[1][a:a+260].split())})
                if time.time()>end: full=False;break
    except OSError: continue
    back=at
    if hits: found.append({"id":sid,"tool":tool,"last":at,"count":len(hits),"hits":hits[-3:][::-1]})
    if len(found)>=q["most"]: full=False;break
print(json.dumps({"found":found,"back":back,"full":full}))
'''
