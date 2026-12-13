import type { Store, Transaction } from "./types";
import { TRANSFER_CATEGORIES, INCOME_CATEGORY } from "./categories";

export interface TxnFilter {
  query?: string;
  category?: string;
  account_id?: string;
  start_date?: string;
  end_date?: string;
  min_amount?: number;
  max_amount?: number;
  include_transfers?: boolean;
}

export function filterTransactions(store: Store, f: TxnFilter): Transaction[] {
  const q = f.query?.toLowerCase().trim();
  return store.transactions.filter((t) => {
    if (f.start_date && t.date < f.start_date) return false;
    if (f.end_date && t.date > f.end_date) return false;
    if (f.account_id && t.accountId !== f.account_id) return false;
    if (f.category && t.category.toLowerCase() !== f.category.toLowerCase()) return false;
    if (!f.include_transfers && !f.category && TRANSFER_CATEGORIES.has(t.category)) return false;
    if (f.min_amount !== undefined && t.amount < f.min_amount) return false;
    if (f.max_amount !== undefined && t.amount > f.max_amount) return false;
    if (q && !`${t.merchant} ${t.name}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export type GroupBy = "category" | "merchant" | "month" | "account";

/** Net spending (outflow minus refunds), excluding income and transfers. */
export function spendingSummary(store: Store, groupBy: GroupBy, f: TxnFilter) {
  const acctName = new Map(store.accounts.map((a) => [a.id, a.name]));
  const groups = new Map<string, { total: number; count: number }>();
  let total = 0;
  for (const t of filterTransactions(store, { ...f, include_transfers: false })) {
    if (t.category === INCOME_CATEGORY || TRANSFER_CATEGORIES.has(t.category)) continue;
    const key =
      groupBy === "category" ? t.category : groupBy === "merchant" ? t.merchant : groupBy === "month" ? t.date.slice(0, 7) : acctName.get(t.accountId) ?? t.accountId;
    const g = groups.get(key) ?? { total: 0, count: 0 };
    g.total += t.amount;
    g.count += 1;
    groups.set(key, g);
    total += t.amount;
  }
  const rows = [...groups.entries()]
    .map(([key, g]) => ({ [groupBy]: key, total: round(g.total), count: g.count }))
    .sort((a, b) => (groupBy === "month" ? String(a.month).localeCompare(String(b.month)) : b.total - a.total));
  return { total_spending: round(total), groups: rows };
}

export function incomeTotal(store: Store, f: TxnFilter): number {
  return round(
    -filterTransactions(store, { ...f, category: INCOME_CATEGORY }).reduce((s, t) => s + t.amount, 0),
  );
}

export const round = (n: number) => Math.round(n * 100) / 100;
