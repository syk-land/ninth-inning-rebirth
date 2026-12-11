import { register } from "node:module";

// Weekly and its menu dependency import cloud features that this offline test never calls.
const offlineCloudHook = `
  export function resolve(specifier, context, nextResolve) {
    const exports = {
      "../cloud/auth.js": "isSignedIn, isAnonymousUser, linkAnonToGoogle, signOutCloud",
      "../cloud/cloudSave.js": "saveToCloud, loadFromCloud, getCloudSaveMeta, deleteFromCloud",
    }[specifier];
    if (!exports) return nextResolve(specifier, context);
    const source = "export const " + exports.split(", ").map(name => name + " = () => false").join(", ");
    return { url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true };
  }
`;
register("data:text/javascript," + encodeURIComponent(offlineCloudHook));

export class MockElement extends EventTarget {
  constructor(tag, dataset = {}) {
    super();
    this.tagName = tag.toUpperCase();
    this.dataset = dataset;
    this.children = [];
    this.style = {};
    this.classList = { add() {}, remove() {}, toggle() {} };
    this.open = false;
  }
  get rows() { return this.children.flatMap(section => section.children); }
  get firstChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children.at(-1); }
  get isConnected() { return this === body || Boolean(this.parentElement?.isConnected); }
  set innerHTML(value) { this.replaceChildren(); this.html = value; }
  setAttribute() {}
  appendChild(node) {
    node.remove();
    node.parentElement = this;
    this.children.push(node);
    return node;
  }
  insertBefore(node, reference) {
    if (reference == null) return this.appendChild(node);
    if (!this.children.includes(reference)) {
      throw new DOMException("The reference node is not a child of this parent.", "NotFoundError");
    }
    if (node === reference) return node;
    node.remove();
    node.parentElement = this;
    this.children.splice(this.children.indexOf(reference), 0, node);
    return node;
  }
  append(...nodes) { nodes.forEach(node => this.appendChild(node)); }
  prepend(node) { this.insertBefore(node, this.firstChild); }
  removeChild(node) { node.remove(); }
  replaceChildren(...nodes) {
    for (const child of [...this.children]) child.remove();
    this.append(...nodes);
  }
  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatchEvent(new Event("close")); }
  click() { this.dispatchEvent(new Event("click", { cancelable: true })); }
  querySelectorAll(selector) {
    const direct = selector.startsWith(":scope > ");
    if (direct) selector = selector.slice(9);
    const matches = node => {
      if (selector.startsWith("#")) return node.id === selector.slice(1);
      if (selector.startsWith(".")) return (node.className ?? "").split(" ").includes(selector.slice(1));
      if (selector === "dialog[open]") return node.tagName === "DIALOG" && node.open;
      const data = selector.match(/^\[data-([\w-]+)(?:=['"]([^'"]+)['"])?\]$/);
      if (data) {
        const key = data[1].replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
        return data[2] === undefined ? key in node.dataset : data[2] === node.dataset[key];
      }
      return node.tagName === selector.toUpperCase();
    };
    if (direct) return this.children.filter(matches);
    return this.children.flatMap(node => [
      ...(matches(node) ? [node] : []),
      ...node.querySelectorAll(selector),
    ]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

export const body = new MockElement("body");
globalThis.document = {
  body,
  createElement: tag => new MockElement(tag),
  createElementNS: (_, tag) => new MockElement(tag),
  querySelector: selector => body.querySelector(selector),
};
globalThis.window = new EventTarget();
