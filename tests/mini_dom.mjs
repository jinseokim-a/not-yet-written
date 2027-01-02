// 서버가 만든 HTML에 src/client/app.js를 얹어 돌려 보는 작은 DOM. 브라우저 없이 동작을 확인할 때만 쓴다.
// app.js가 쓰는 기능만 있고, 배치·스타일은 다루지 않는다.
import { Script, createContext } from 'node:vm';
import { readClient, unescape } from './render_helpers.mjs';

const VOID = new Set(['meta', 'link', 'input', 'img', 'br', 'hr']);
const RAW = new Set(['script', 'style']);

class TextNode {
  constructor(text) { this.textContent = text; }
}

const REFLECTED = ['id', 'className:class', 'href', 'src', 'alt', 'type', 'target', 'rel'];

class Element {
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.attrs = { ...attrs };
    this.childNodes = [];
    this.parentNode = null;
    this.listeners = {};
    this.checked = 'checked' in attrs;
    this.fieldValue = attrs.value ?? '';
    this.classList = {
      contains: (c) => this.className.split(/\s+/).includes(c),
      add: (c) => { if (!this.classList.contains(c)) this.className = `${this.className} ${c}`.trim(); },
    };
  }

  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  get hidden() { return 'hidden' in this.attrs; }
  set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get value() {
    if (this.tagName !== 'SELECT') return this.fieldValue;
    return this.fieldValue || this.querySelector('option').getAttribute('value');
  }
  set value(v) { this.fieldValue = v; }

  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get form() { return this.closest('form'); }
  get nextSibling() { const all = this.parentNode.childNodes; return all[all.indexOf(this) + 1] ?? null; }
  get nextElementSibling() { const all = this.parentNode.children; return all[all.indexOf(this) + 1] ?? null; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(t) { this.childNodes = String(t) === '' ? [] : [new TextNode(String(t))]; }
  appendChild(n) { return this.insertBefore(n, null); }
  insertBefore(n, ref) {
    n.parentNode = this;
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n);
    return n;
  }

  matches(selector) {
    return selector.split(',').some((s) => {
      const parts = s.trim().split(/\s+(?![^[]*\])/);
      if (!this.matchesOne(parts.pop())) return false;
      let up = this.parentNode;
      while (parts.length && up) {
        if (up.matchesOne(parts.at(-1))) parts.pop();
        up = up.parentNode;
      }
      return !parts.length;
    });
  }
  matchesOne(simple) {
    return (simple.match(/^\w+|#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) || []).every((p) => {
      if (p[0] === '#') return this.id === p.slice(1);
      if (p[0] === '.') return this.classList.contains(p.slice(1));
      if (p[0] !== '[') return this.tagName === p.toUpperCase();
      const [, key, value] = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(p);
      return value === undefined ? key in this.attrs : this.attrs[key] === value;
    });
  }
  closest(selector) {
    let el = this;
    while (el && !el.matches(selector)) el = el.parentNode;
    return el;
  }
  querySelectorAll(selector) {
    return this.children.flatMap((c) => [...(c.matches(selector) ? [c] : []), ...c.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }

  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  fire(type) {
    const event = { type, target: this, preventDefault() {} };
    for (let el = this; el; el = el.parentNode) for (const fn of el.listeners[type] || []) fn(event);
  }
  click() {
    if (this.attrs.type === 'checkbox') { this.checked = !this.checked; this.fire('change'); }
    this.fire('click');
  }
  pick(value) { this.value = value; this.fire('change'); }
  focus() {}
  select() {}
}
for (const pair of REFLECTED) {
  const [prop, name = prop] = pair.split(':');
  Object.defineProperty(Element.prototype, prop, {
    get() { return this.attrs[name] ?? ''; },
    set(v) { this.attrs[name] = String(v); },
  });
}

function parse(html) {
  const root = new Element('#document');
  let at = root;
  const token = /<!doctype[^>]*>|<\/(\w+)>|<(\w+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*>|[^<]+/gi;
  for (let m = token.exec(html); m; m = token.exec(html)) {
    const [whole, close, open, attrText] = m;
    if (close) {
      // 닫는 표시가 어긋나면 화면 구조가 깨진 것이다.
      if (at.tagName !== close.toUpperCase()) throw new Error(`<${at.tagName}> 안에서 </${close}>`);
      at = at.parentNode;
    } else if (open) {
      const attrs = Object.fromEntries([...attrText.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1], unescape(a[2] ?? '')]));
      const el = at.appendChild(new Element(open, attrs));
      if (RAW.has(open)) {
        const end = html.indexOf(`</${open}>`, token.lastIndex);
        el.textContent = html.slice(token.lastIndex, end);
        token.lastIndex = end + open.length + 3;
      } else if (!VOID.has(open)) at = el;
    } else if (whole[0] !== '<') at.appendChild(new TextNode(unescape(whole)));
  }
  if (at !== root) throw new Error(`닫히지 않은 <${at.tagName}>`);
  return root;
}

export const settle = () => new Promise((resolve) => { setImmediate(resolve); });

// store는 여러 화면이 함께 쓰는 localStorage 값이다. clipboard가 false면 복사를 거절한다.
export function openPage(html, {
  store = {}, pathname = '/', now = Date.now(), clipboard = true, fetch = () => new Promise(() => {}),
} = {}) {
  const document = parse(html);
  const byId = (id) => document.querySelector(`#${id}`);
  Object.assign(document, {
    readyState: 'complete',
    getElementById: byId,
    createElement: (tag) => new Element(tag),
    createTextNode: (text) => new TextNode(text),
  });
  const copied = [];
  const moved = [];
  const timers = [];
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const window = {
    document, URL, Date: FixedDate, fetch, console,
    location: { pathname, search: '', href: pathname, replace: (to) => moved.push(to) },
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    navigator: {
      clipboard: {
        writeText: async (text) => {
          if (!clipboard) throw new Error('거절');
          copied.push(text);
        },
      },
    },
    setTimeout: (fn, ms) => timers.push({ fn, ms, on: true }),
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].on = false; },
  };
  window.window = window;
  new Script(readClient('app.js')).runInContext(createContext(window));
  return {
    byId,
    all: (selector) => document.querySelectorAll(selector),
    copied, moved, store,
    // 기다리는 시간이 ms인 타이머를 지금 부른다.
    runTimers: (ms) => timers.filter((t) => t.on && t.ms === ms).forEach((t) => { t.on = false; t.fn(); }),
  };
}
