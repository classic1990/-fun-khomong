// Shared loader for the classic (non-module) browser scripts in public/js.
// Uses node:vm instead of eval(): top-level `function` declarations become
// properties of the sandbox global — the same semantics as <script> tags.
// `const`/`let` stay in the context's shared lexical scope (visible to other
// scripts loaded into the same context, like real classic scripts).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export function readJs(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

// Minimal browser-ish sandbox. Override per test via `overrides` or by
// assigning on the returned context (ctx.fetch = ..., ctx.trips = ...).
export function makeBrowserSandbox(overrides = {}) {
  const store = new Map();
  const el = () => ({
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    appendChild() {},
    setAttribute() {},
    getContext: () => null,
    value: '',
    textContent: '',
    innerHTML: '',
  });
  const sandbox = {
    console,
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
      clear: () => store.clear(),
      _store: store,
    },
    document: {
      body: el(),
      head: el(),
      documentElement: el(),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: el,
      addEventListener() {},
    },
    MutationObserver: class { observe() {} disconnect() {} unobserve() {} },
    getComputedStyle: () => ({ display: 'block' }),
    Event: class { constructor(type, opts) { this.type = type; Object.assign(this, opts || {}); } },
    navigator: {},
    location: { pathname: '/', hash: '', origin: 'https://fun-khomong.web.app', reload() {} },
    history: { state: null, pushState() {}, replaceState() {}, back() {} },
    performance,
    requestAnimationFrame: cb => setTimeout(cb, 0),
    cancelAnimationFrame: id => clearTimeout(id),
    setTimeout, clearTimeout, setInterval, clearInterval,
    fetch: async () => { throw new Error('fetch not stubbed in this test'); },
    URL, Blob: class {}, atob, btoa, JSON, Math, Date,
    ...overrides,
  };
  // window === global object, like a classic script in a browser tab
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  return vm.createContext(sandbox);
}

export function loadScript(ctx, rel) {
  vm.runInContext(readJs(rel), ctx, { filename: rel });
  return ctx;
}
