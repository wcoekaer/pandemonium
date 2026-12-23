// The conversations: each is loaded once, followed while someone looks at it, and kept for a while after that.
const KEEP = 12;

export class Talk extends EventTarget {
  constructor(link, machine, id) {
    super();
    Object.assign(this, { link, machine, id, key: machine + '/' + id, list: [], at: new Map(), users: 0, more: false, start: null, loaded: false, error: '', version: 0 });
  }

  changed(what) { this.version++; this.dispatchEvent(new CustomEvent('change', { detail: what })); }

  async watch() {
    try {
      const got = await this.link.ask('watch', { machine: this.machine, session: this.id });
      this.fresh(got);
      this.error = ''; this.tries = 0;
    } catch (e) {
      this.error = e.message;
      if ((this.tries = (this.tries || 0) + 1) < 5) setTimeout(() => { if (this.users && this.error) this.watch(); }, 1500);
    }
    this.loaded = true;
    this.changed('all');
  }

  // The newest part, after opening or coming back. What was scrolled back to stays when the two overlap.
  fresh(got) {
    const first = got.entries[0], i = first ? this.at.get(first.id) : undefined;
    if (i === undefined) { this.list = []; this.more = !!got.more; this.start = null; }
    else this.list = this.list.slice(0, i);
    this.list.push(...got.entries.map(e => ({ ...e, v: this.version + 1 })));
    this.index();
  }

  index() { this.at = new Map(this.list.map((e, i) => [e.id, i])); }

  news(entries) {
    for (const e of entries) {
      e.v = this.version + 1;
      const i = this.at.get(e.id);
      if (i !== undefined) this.list[i] = e;
      else { this.at.set(e.id, this.list.length); this.list.push(e); }
    }
    this.changed('news');
  }

  async older() {
    if (!this.more || this.fetching || !this.list.length) return;
    this.fetching = true;
    try {
      const got = await this.link.ask('older', { machine: this.machine, session: this.id, before: this.list[0].id, start: this.start });
      this.start = got.start ?? null; this.more = got.more;
      this.list.unshift(...got.entries.filter(e => !this.at.has(e.id)).map(e => ({ ...e, v: this.version + 1 })));
      this.index();
      this.changed('older');
    } catch { /* the next scroll tries again */ } finally { this.fetching = false; }
  }
}

export class Talks {
  constructor(link) {
    this.link = link; this.all = new Map();
    link.addEventListener('news', ({ detail: m }) => {
      const t = this.all.get(m.machine + '/' + m.news);
      if (!t) return;
      if (m.again) { t.fresh(m); t.changed('all'); } else t.news(m.entries);
    });
    link.addEventListener('up', () => { for (const t of this.all.values()) if (t.users) t.watch(); });
  }

  open(machine, id) {
    const key = machine + '/' + id;
    let t = this.all.get(key);
    if (!t) this.all.set(key, t = new Talk(this.link, machine, id));
    else { this.all.delete(key); this.all.set(key, t); }        // the last used at the end
    if (t.users++ === 0) t.watch();
    for (const [k, old] of this.all) if (this.all.size > KEEP && !old.users) this.all.delete(k);
    return t;
  }

  close(t) {
    if (--t.users === 0) this.link.ask('leave', { machine: t.machine, session: t.id }).catch(() => {});
  }
}
