// The arithmetic of the replay, without a page: what was open at a time, and how quiet times are shortened.
const GAP = 240;

// The sessions at a time, and the messages of the minutes before it. Moves forward cheaply; going back starts over.
export class Tape {
  constructor({ since, until, start, notes }) {
    Object.assign(this, { since, until, start, notes, axis: [0] });
    const times = [since, ...notes.map(n => n.at), until];
    for (let i = 1; i < times.length; i++) this.axis.push(this.axis[i - 1] + Math.min(GAP, Math.max(0, times[i] - times[i - 1])));
    this.times = times; this.length = this.axis.at(-1) || 1;
    this.rewind();
  }
  rewind() { this.i = 0; this.open = new Map(Object.entries(this.start).map(([k, s]) => [k, { ...s, since: s.at }])); this.links = []; }
  // The time that belongs to a place between 0 and 1.
  when(place) {
    const x = place * this.length; let i = 1;
    while (i < this.axis.length - 1 && this.axis[i] < x) i++;
    const part = this.axis[i] - this.axis[i - 1];
    return part ? this.times[i - 1] + (this.times[i] - this.times[i - 1]) * (x - this.axis[i - 1]) / part : this.times[i];
  }
  to(at) {
    if (this.i && at < this.notes[this.i - 1].at) this.rewind();
    for (; this.i < this.notes.length && this.notes[this.i].at <= at; this.i++) {
      const n = this.notes[this.i];
      if (n.k === 's') { const o = this.open.get(n.s); this.open.set(n.s, { st: n.st || 'turn', t: n.t || '', p: n.p || '', o: n.o || o?.o || 'claude', say: n.say || '', at: n.at, since: o && o.st === n.st ? o.since : n.at }); }
      else if (n.k === 'x') this.open.delete(n.s);
      else if (n.k === 'm') this.links.push(n);
    }
    this.links = this.links.filter(l => at - l.at < 900);
    return this;
  }
}
