import { PlaidClient, PlaidEnvironment, PlaidError, type Plaid } from "plaid";
import type { Account, AccountType, PlaidItem, Store, Transaction } from "./types";
import { loadStore, saveStore, ruleCategoryFor } from "./store";
import { mapPlaidCategory } from "./categories";

export function plaidConfigured(): boolean {
  return Boolean(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET);
}

export function plaidEnv(): "sandbox" | "production" {
  return process.env.PLAID_ENV === "production" ? "production" : "sandbox";
}

/** Readable message for a Plaid or other error. Never includes credentials. */
export function errorMessage(err: unknown): string {
  if (err instanceof PlaidError) {
    const b = err.body as { error_code?: string; error_message?: string } | undefined;
    return b?.error_code ? `${b.error_code}: ${b.error_message ?? ""}` : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

let client: PlaidClient | null = null;
export function plaid(): PlaidClient {
  if (!plaidConfigured()) throw new Error("Plaid keys are not set. Add PLAID_CLIENT_ID and PLAID_SECRET to .env.local.");
  client ??= new PlaidClient({
    environment: plaidEnv() === "production" ? PlaidEnvironment.Production : PlaidEnvironment.Sandbox,
    clientId: process.env.PLAID_CLIENT_ID,
    secret: process.env.PLAID_SECRET,
  });
  return client;
}

export async function createLinkToken(): Promise<string> {
  const res = await plaid().link.createToken({
    client_name: "Cents",
    language: "en",
    country_codes: ["US"],
    user: { client_user_id: "cents-local-user" },
    products: ["transactions"],
    transactions: { days_requested: 730 },
  });
  return res.link_token;
}

/** Exchange a Link public token, save the Item, and pull its accounts + transactions. */
export async function addItem(publicToken: string, institution: string): Promise<PlaidItem> {
  const res = await plaid().item.exchangePublicToken({ public_token: publicToken });
  const item: PlaidItem = { itemId: res.item_id, accessToken: res.access_token, institution, cursor: null, lastSynced: null };
  const store = loadStore();
  store.items = store.items.filter((i) => i.itemId !== item.itemId);
  store.items.push(item);
  saveStore(store);
  await syncItem(item.itemId);
  return item;
}

function mapAccountType(t: string): AccountType {
  return (["depository", "credit", "loan", "investment"].includes(t) ? t : "other") as AccountType;
}

async function refreshAccounts(store: Store, item: PlaidItem) {
  const res = await plaid().accounts.get({ access_token: item.accessToken });
  for (const a of res.accounts) {
    const acct: Account = {
      id: a.account_id,
      name: a.official_name || a.name,
      mask: a.mask ?? undefined,
      type: mapAccountType(String(a.type)),
      subtype: a.subtype ? String(a.subtype) : undefined,
      institution: item.institution,
      balance: a.balances.current ?? null,
      source: "plaid",
      itemId: item.itemId,
    };
    const i = store.accounts.findIndex((x) => x.id === acct.id);
    if (i >= 0) store.accounts[i] = acct;
    else store.accounts.push(acct);
  }
}

function toTransaction(store: Store, t: Plaid.Transaction, existing?: Transaction): Transaction {
  const merchant = t.merchant_name || t.name;
  const base: Transaction = {
    id: t.transaction_id,
    accountId: t.account_id,
    date: t.date,
    name: t.name,
    merchant,
    amount: t.amount,
    category: mapPlaidCategory(t.personal_finance_category?.primary, t.personal_finance_category?.detailed),
    categorySource: "bank",
    pending: t.pending,
    source: "plaid",
  };
  // Keep a category the user or AI already chose; otherwise apply rules.
  if (existing && existing.categorySource !== "bank") {
    base.category = existing.category;
    base.categorySource = existing.categorySource;
  } else {
    const ruled = ruleCategoryFor(store, base);
    if (ruled) {
      base.category = ruled;
      base.categorySource = "rule";
    }
  }
  return base;
}

/** Runs /transactions/sync to completion for one Item. Returns counts. */
export async function syncItem(itemId: string): Promise<{ added: number; modified: number; removed: number }> {
  const store = loadStore();
  const item = store.items.find((i) => i.itemId === itemId);
  if (!item) throw new Error(`Unknown item ${itemId}`);
  await refreshAccounts(store, item);

  const startCursor = item.cursor;
  let attempt = 0;
  while (true) {
    try {
      let cursor = startCursor;
      const added: Plaid.Transaction[] = [];
      const modified: Plaid.Transaction[] = [];
      const removed: string[] = [];
      let hasMore = true;
      while (hasMore) {
        const res = await plaid().transactions.sync({ access_token: item.accessToken, cursor: cursor ?? undefined, count: 500 });
        added.push(...res.added);
        modified.push(...res.modified);
        removed.push(...res.removed.map((r) => r.transaction_id));
        hasMore = res.has_more;
        cursor = res.next_cursor;
      }
      const byId = new Map(store.transactions.map((t) => [t.id, t]));
      for (const t of [...added, ...modified]) byId.set(t.transaction_id, toTransaction(store, t, byId.get(t.transaction_id)));
      for (const id of removed) byId.delete(id);
      store.transactions = [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
      item.cursor = cursor;
      item.lastSynced = new Date().toISOString();
      saveStore(store);
      return { added: added.length, modified: modified.length, removed: removed.length };
    } catch (err) {
      // Plaid asks you to restart pagination from the first cursor if data changed mid-sync.
      if (attempt++ < 2 && errorMessage(err).includes("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION")) continue;
      throw err;
    }
  }
}

export async function syncAll() {
  const store = loadStore();
  const results: Record<string, unknown> = {};
  for (const item of store.items) results[item.institution] = await syncItem(item.itemId);
  return results;
}

/**
 * Sandbox only: create a test Item without opening Link (useful for a quick try).
 * user_transactions_dynamic gives realistic, changing transaction data.
 */
export async function createSandboxItem(): Promise<{ item: PlaidItem; counts: Awaited<ReturnType<typeof syncItem>> }> {
  if (plaidEnv() !== "sandbox") throw new Error("Quick sandbox connect only works with PLAID_ENV=sandbox");
  const pub = await plaid().sandbox.createPublicToken({
    institution_id: "ins_109508", // First Platypus Bank (sandbox)
    initial_products: ["transactions"],
    options: { override_username: "user_transactions_dynamic", override_password: "pass_good" },
  });
  const item = await addItem(pub.public_token, "First Platypus Bank (sandbox)");
  // Fresh sandbox items can take a few seconds before transactions are ready.
  let counts = { added: 0, modified: 0, removed: 0 };
  for (let i = 0; i < 6 && counts.added === 0; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    counts = await syncItem(item.itemId);
  }
  return { item, counts };
}

export function removeItem(itemId: string) {
  const store = loadStore();
  const item = store.items.find((i) => i.itemId === itemId);
  if (item) plaid().item.remove({ access_token: item.accessToken }).catch(() => {});
  const acctIds = new Set(store.accounts.filter((a) => a.itemId === itemId).map((a) => a.id));
  store.items = store.items.filter((i) => i.itemId !== itemId);
  store.accounts = store.accounts.filter((a) => !acctIds.has(a.id));
  store.transactions = store.transactions.filter((t) => !acctIds.has(t.accountId));
  saveStore(store);
}
