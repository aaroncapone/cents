import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Store, Transaction } from "./types";
import { DEFAULT_CATEGORIES } from "./categories";
import { buildDemoData } from "./demo";

/**
 * A single JSON file on disk. Fine for one person's data; swap for SQLite/Postgres later.
 * The file holds Plaid access tokens, so it is git-ignored and must stay private.
 */
const DATA_FILE = process.env.CENTS_DATA_FILE ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "cents.json");

function emptyStore(): Store {
  return { accounts: [], transactions: [], rules: [], categories: [...DEFAULT_CATEGORIES], items: [] };
}

export function loadStore(): Store {
  if (!fs.existsSync(DATA_FILE)) {
    const store = emptyStore();
    const demo = buildDemoData();
    store.accounts.push(...demo.accounts);
    store.transactions.push(...demo.transactions);
    saveStore(store);
    return store;
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) as Store;
}

export function saveStore(store: Store): void {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

/** Load, mutate, save. All writes go through here. */
export function updateStore<T>(fn: (store: Store) => T): T {
  const store = loadStore();
  const result = fn(store);
  saveStore(store);
  return result;
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().slice(0, 8)}`;
}

/** Returns the category from the first matching user rule, if any. */
export function ruleCategoryFor(store: Store, txn: Pick<Transaction, "merchant" | "name">): string | null {
  const hay = `${txn.merchant} ${txn.name}`.toLowerCase();
  const rule = store.rules.find((r) => hay.includes(r.match.toLowerCase()));
  return rule ? rule.category : null;
}

export function ensureCategory(store: Store, category: string): void {
  if (!store.categories.includes(category)) store.categories.push(category);
}
