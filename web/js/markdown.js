// Turns the Markdown that agents write into DOM nodes. No HTML is ever parsed from it.
import { h } from './util.js';

const INLINE = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([^_]+?)__|(?<![\w*])\*([^*\n]+?)\*(?![\w*])|(?<![\w_])_([^_\n]+?)_(?![\w_])|~~([^~]+?)~~|\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>`"')\]]*[^\s<>`"')\].,;:!?])/g;

export function inline(text) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1]) out.push(h('code', null, m[2].trim() || m[2]));
    else if (m[3] ?? m[4]) out.push(h('strong', null, inline(m[3] ?? m[4])));
    else if (m[5] ?? m[6]) out.push(h('em', null, inline(m[5] ?? m[6])));
    else if (m[7]) out.push(h('del', null, inline(m[7])));
    else out.push(m[10] ? anchor(m[10], [m[10]]) : anchor(m[9], inline(m[8])));
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

function anchor(url, label) {
  return /^(https?:\/\/|mailto:)/i.test(url) ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, label) : h('code', { title: url }, label);
}

const cells = row => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));

export function markdown(text) {
  const lines = String(text).replace(/\r/g, '').split('\n'), out = [];
  let i = 0;
  const lists = /^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/;
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) { i++; continue; }
    if ((m = line.match(/^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*)/))) {
      const body = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(m[2]); i++) body.push(lines[i].startsWith(m[1]) ? lines[i].slice(m[1].length) : lines[i]);
      i++;
      out.push(code(body.join('\n'), m[3]));
    } else if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      out.push(h('h' + Math.min(6, m[1].length + 2), null, inline(m[2].replace(/\s+#+$/, ''))));
      i++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push(h('hr')); i++;
    } else if (/^\s*>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      out.push(h('blockquote', null, markdown(body.join('\n'))));
    } else if (line.includes('|') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1] || '')) {
      const head = cells(line), rows = [];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) rows.push(cells(lines[i]));
      out.push(h('div', { class: 'table', tabindex: '0' }, h('table', null, h('thead', null, h('tr', null, head.map(c => h('th', null, inline(c))))),
        h('tbody', null, rows.map(r => h('tr', null, head.map((_, k) => h('td', null, inline(r[k] || '')))))))));
    } else if (lists.test(line)) {
      const block = [];
      while (i < lines.length && (lists.test(lines[i]) || /^\s+\S/.test(lines[i]) || (!lines[i].trim() && (lists.test(lines[i + 1] || '') || /^\s{2,}\S/.test(lines[i + 1] || ''))))) block.push(lines[i++]);
      out.push(...list(block, lists));
    } else {
      const body = [line];
      for (i++; i < lines.length && lines[i].trim() && !/^\s*(`{3,}|~{3,}|#{1,6}\s|>)/.test(lines[i]) && !lists.test(lines[i]) && !/^\s*\|?\s*:?-{2,}:?\s*\|/.test(lines[i + 1] || ''); i++) body.push(lines[i]);
      out.push(h('p', null, body.flatMap((b, k) => k ? [h('br'), ...inline(b)] : inline(b))));
    }
  }
  return out;
}

function list(block, pattern) {
  const base = block[0].match(pattern)[1].length, out = [];
  let items = [], numbered = null;
  const flush = () => { if (items.length) out.push(h(numbered ? 'ol' : 'ul', numbered ? { start: String(numbered) } : null, items.map(x => h('li', null, item(x))))); items = []; };
  for (const line of block) {
    const m = line.match(pattern);
    if (m && m[1].length <= base + 1) {
      const n = parseInt(m[2]) || null;
      if (items.length && !!n !== !!numbered) flush();
      if (!items.length) numbered = n;
      items.push([m[3]]);
    } else if (items.length) items.at(-1).push(line.replace(new RegExp(`^\\s{0,${base + 3}}`), ''));
  }
  flush();
  return out;
}

function item(lines) {
  const m = lines[0].match(/^\[([ xX])\]\s+(.*)$/);
  if (m) lines[0] = m[2];
  const nodes = markdown(lines.join('\n'));
  const first = nodes[0]?.tagName === 'P' ? [...nodes.shift().childNodes] : [];
  return [m && h('span', { class: 'check', 'aria-label': m[1] === ' ' ? 'open' : 'done' }, m[1] === ' ' ? '☐ ' : '☑ '), ...first, ...nodes];
}

export function code(text, language) {
  const copy = h('button', { class: 'copy', onclick: () => navigator.clipboard?.writeText(text).then(() => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy'; }, 1500); }) }, 'Copy');
  return h('div', { class: 'code' }, h('div', { class: 'f' }, h('span', null, language || 'text'), copy), h('pre', { tabindex: '0' }, text));
}
