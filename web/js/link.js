// One WebSocket for everything. It comes back by itself, and what was being watched goes on.
export class Link extends EventTarget {
  constructor() {
    super();
    this.up = false; this.count = 0; this.tries = 0; this.waiting = new Map(); this.rtt = 0;
    setInterval(() => this.ping(), 10000);
    // After sleep or a change of network the old connection looks open but is dead.
    for (const [who, what] of [[window, 'online'], [window, 'focus'], [document, 'visibilitychange']]) who.addEventListener(what, () => { if (!document.hidden) this.hurry(); });
  }

  tell(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  open() {
    clearTimeout(this.timer);
    this.wanted = true;
    const ws = this.ws = new WebSocket(`wss://${location.host}/ws`);
    const slow = setTimeout(() => ws.close(), 8000);
    ws.onmessage = e => {
      if (ws !== this.ws) return;
      const m = JSON.parse(e.data);
      if ('hello' in m) { clearTimeout(slow); this.up = true; this.tries = 0; this.tell('up', m.hello); this.ping(); }
      else if ('re' in m) { const w = this.waiting.get(m.re); this.waiting.delete(m.re); if (w) 'error' in m ? w.no(new Error(m.error)) : w.yes(m.ok); }
      else if ('state' in m) this.tell('state', m);
      else if ('news' in m) this.tell('news', m);
    };
    ws.onclose = e => { clearTimeout(slow); if (ws === this.ws) this.lost(e.code); };
  }

  async lost(code) {
    const was = this.up;
    this.up = false; this.ws = null;
    for (const w of this.waiting.values()) w.no(new Error('The connection was lost before the answer came.'));
    this.waiting.clear();
    if (was) this.tell('down');
    if (!this.wanted) return;
    if (code === 4401) return this.tell('out');
    try {
      const r = await fetch('/api/me', { cache: 'no-store' });
      if (r.status === 401 || r.status === 503) return this.tell('out');          // 503: the door to the outside was closed
    } catch { /* no network: try again */ }
    this.timer = setTimeout(() => this.open(), Math.min(400 * 1.6 ** this.tries++, 8000));
  }

  close() { this.wanted = false; clearTimeout(this.timer); const ws = this.ws; this.ws = null; this.up = false; ws?.close(); }

  hurry() {
    if (!this.wanted) return;
    if (this.up) this.ping(2500);
    else if (!this.ws) { this.tries = 0; this.open(); }
  }

  async ping(limit = 8000) {
    if (!this.up) return;
    const ws = this.ws, began = performance.now(), late = setTimeout(() => { if (ws === this.ws) { ws.onclose = null; ws.close(); this.lost(0); } }, limit);
    try { await this.ask('ping'); this.rtt = performance.now() - began; this.tell('rtt', this.rtt); } catch { /* lost() deals with it */ } finally { clearTimeout(late); }
  }

  ask(what, more) {
    return new Promise((yes, no) => {
      if (!this.up || this.ws?.readyState !== 1) return no(new Error('Not connected right now.'));
      const id = ++this.count;
      this.waiting.set(id, { yes, no });
      this.ws.send(JSON.stringify({ ...more, id, do: what }));
    });
  }
}
