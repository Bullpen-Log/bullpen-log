/* 아주 작은 가짜 DOM — react-dom/client 가 쓰는 만큼만(가이드 재생기 렌더 시험 전용 · FIRST-EXERCISE-GUIDE r2). 브라우저 · jsdom 이 아니다 */
class Node {
  constructor(doc, type, name) { this.ownerDocument = doc; this.nodeType = type; this.nodeName = name; this.childNodes = []; this.parentNode = null; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return p.childNodes[i + 1] ?? null; }
  appendChild(n) { if (n.parentNode) n.parentNode.removeChild(n); this.childNodes.push(n); n.parentNode = this; return n; }
  insertBefore(n, ref) { if (!ref) return this.appendChild(n); if (n.parentNode) n.parentNode.removeChild(n); const i = this.childNodes.indexOf(ref); this.childNodes.splice(i, 0, n); n.parentNode = this; return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  addEventListener() {} removeEventListener() {}
  get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes = []; if (v !== '' && v != null) this.appendChild(this.ownerDocument.createTextNode(String(v))); }
}
class Element extends Node {
  constructor(doc, tag) { super(doc, 1, tag.toUpperCase()); this.tagName = tag.toUpperCase(); this.localName = tag; this.attributes = {}; this.style = { setProperty() {}, removeProperty() {} }; this.namespaceURI = 'http://www.w3.org/1999/xhtml'; }
  setAttribute(k, v) { this.attributes[k] = String(v); } getAttribute(k) { return this.attributes[k] ?? null; } removeAttribute(k) { delete this.attributes[k]; } hasAttribute(k) { return k in this.attributes; }
  get innerHTML() { return ''; } set innerHTML(v) {}
}
class Text extends Node { constructor(doc, v) { super(doc, 3, '#text'); this.nodeValue = v; } get data() { return this.nodeValue; } set data(v) { this.nodeValue = v; } }
class Doc extends Node {
  constructor() { super(null, 9, '#document'); this.ownerDocument = this; this.documentElement = new Element(this, 'html'); this.body = new Element(this, 'body'); this.activeElement = this.body; this.defaultView = globalThis; }
  createElement(t) { return new Element(this, t); } createElementNS(ns, t) { return new Element(this, t); } createTextNode(v) { return new Text(this, v); } createComment(v) { const c = new Node(this, 8, '#comment'); c.nodeValue = v; return c; }
}
export function installFakeDom() {
  const doc = new Doc();
  globalThis.document = doc;
  globalThis.window = globalThis;
  globalThis.HTMLIFrameElement = class {};
  globalThis.Node = Node; globalThis.Element = Element;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  return doc;
}
export const textOf = (n) => n.textContent;
export function find(n, pred, out = []) { if (n.nodeType === 1 && pred(n)) out.push(n); for (const c of n.childNodes) find(c, pred, out); return out; }
