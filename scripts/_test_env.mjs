// Test environment helper: in-memory localStorage polyfill & disk-backed MasterDB loader.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const store = new Map();

export function installTestGlobals() {
  if (!globalThis.localStorage) {
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(String(k), String(v)); },
      removeItem: (k) => { store.delete(k); },
      clear: () => { store.clear(); },
      get length() { return store.size; },
      key: (i) => Array.from(store.keys())[i] ?? null,
    };
  } else {
    globalThis.localStorage.clear();
  }
}

export function clearTestStorage() {
  store.clear();
}

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function nodeFetchJson(relUrl) {
  const cleanRel = relUrl.replace(/^\.\//, "");
  const absPath = path.join(REPO_ROOT, cleanRel);
  const raw = await fs.readFile(absPath, "utf8");
  return JSON.parse(raw);
}
