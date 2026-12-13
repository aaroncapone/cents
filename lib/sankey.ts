import type { Store } from "./types";
import { TRANSFER_CATEGORIES, INCOME_CATEGORY } from "./categories";
import { filterTransactions, round } from "./query";

export type FlowNodeKind = "income" | "account" | "category" | "merchant" | "leftover" | "external";
export interface FlowNode {
  id: string;
  label: string;
  kind: FlowNodeKind;
  category?: string;
}
export interface FlowLink {
  source: string;
  target: string;
  value: number;
}
export interface FlowGraph {
  nodes: FlowNode[];
  links: FlowLink[];
  totals: { income: number; spending: number; leftover: number };
}

/**
 * Builds the money-flow graph: income sources -> accounts -> (other accounts) -> categories [-> merchants].
 * Transfers between your own accounts become account -> account links, counted once (from the sending side).
 */
export function buildFlowGraph(
  store: Store,
  opts: { start_date?: string; end_date?: string; merchants?: boolean; maxMerchantsPerCategory?: number },
): FlowGraph {
  const txns = filterTransactions(store, { start_date: opts.start_date, end_date: opts.end_date, include_transfers: true });
  const acct = new Map(store.accounts.map((a) => [a.id, a]));
  const linkMap = new Map<string, number>();
  const addLink = (s: string, t: string, v: number) => {
    const k = `${s}\u0000${t}`;
    linkMap.set(k, (linkMap.get(k) ?? 0) + v);
  };
  const nodes = new Map<string, FlowNode>();
  const node = (n: FlowNode) => (nodes.has(n.id) ? nodes.get(n.id)! : (nodes.set(n.id, n), n));
  const acctNode = (id: string) => node({ id: `acct:${id}`, label: acct.get(id)?.name ?? "Unknown account", kind: "account" });

  const catSpend = new Map<string, Map<string, number>>(); // account -> category -> net
  const merchSpend = new Map<string, Map<string, number>>(); // category -> merchant -> net
  let income = 0;

  for (const t of txns) {
    if (TRANSFER_CATEGORIES.has(t.category)) {
      if (t.amount <= 0) continue; // count each transfer once, from the sending side
      const from = acctNode(t.accountId).id;
      const to =
        t.counterpartAccountId && acct.has(t.counterpartAccountId)
          ? acctNode(t.counterpartAccountId).id
          : node({ id: "ext:transfers", label: "Transfers & payments out", kind: "external" }).id;
      addLink(from, to, t.amount);
      continue;
    }
    if (t.category === INCOME_CATEGORY) {
      if (t.amount >= 0) continue;
      const src = node({ id: `inc:${t.merchant}`, label: t.merchant, kind: "income" }).id;
      addLink(src, acctNode(t.accountId).id, -t.amount);
      income += -t.amount;
      continue;
    }
    // Spending (refunds are negative and net against the category).
    const byCat = catSpend.get(t.accountId) ?? new Map<string, number>();
    byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount);
    catSpend.set(t.accountId, byCat);
    const byMerch = merchSpend.get(t.category) ?? new Map<string, number>();
    byMerch.set(t.merchant, (byMerch.get(t.merchant) ?? 0) + t.amount);
    merchSpend.set(t.category, byMerch);
  }

  let spending = 0;
  for (const [accountId, byCat] of catSpend) {
    for (const [cat, v] of byCat) {
      if (v <= 0) continue;
      const c = node({ id: `cat:${cat}`, label: cat, kind: "category", category: cat });
      addLink(acctNode(accountId).id, c.id, v);
      spending += v;
    }
  }

  if (opts.merchants) {
    const max = opts.maxMerchantsPerCategory ?? 5;
    for (const [cat, byMerch] of merchSpend) {
      if (!nodes.has(`cat:${cat}`)) continue;
      const sorted = [...byMerch.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
      let other = 0;
      sorted.forEach(([m, v], i) => {
        if (i < max) addLink(`cat:${cat}`, node({ id: `m:${cat}:${m}`, label: m, kind: "merchant", category: cat }).id, v);
        else other += v;
      });
      if (other > 0) addLink(`cat:${cat}`, node({ id: `m:${cat}:__other`, label: `Other ${cat}`, kind: "merchant", category: cat }).id, other);
    }
  }

  // Remove account<->account cycles by netting opposite directions.
  for (const [k, v] of linkMap) {
    const [s, t] = k.split("\u0000");
    const rk = `${t}\u0000${s}`;
    const rv = linkMap.get(rk);
    if (rv === undefined || !linkMap.has(k)) continue;
    if (v >= rv) {
      linkMap.set(k, v - rv);
      linkMap.delete(rk);
    } else {
      linkMap.set(rk, rv - v);
      linkMap.delete(k);
    }
  }

  // Money that came into an account but did not leave it -> "Left over".
  const inflow = new Map<string, number>();
  const outflow = new Map<string, number>();
  for (const [k, v] of linkMap) {
    const [s, t] = k.split("\u0000");
    outflow.set(s, (outflow.get(s) ?? 0) + v);
    inflow.set(t, (inflow.get(t) ?? 0) + v);
  }
  let leftover = 0;
  for (const n of nodes.values()) {
    if (n.kind !== "account") continue;
    const extra = (inflow.get(n.id) ?? 0) - (outflow.get(n.id) ?? 0);
    const isBank = acct.get(n.id.slice(5))?.type === "depository";
    // Spending on a card beyond what was paid off is borrowed money: show it as a source.
    if (!isBank && extra < -1) {
      addLink(node({ id: "borrowed", label: "Charged, not yet paid", kind: "external" }).id, n.id, -extra);
      continue;
    }
    // Only bank accounts "keep" money; extra paid into a card just pays down its balance.
    if (isBank && extra > 1) {
      addLink(n.id, node({ id: "leftover", label: "Left over / saved", kind: "leftover" }).id, extra);
      leftover += extra;
    }
  }

  const links = [...linkMap.entries()]
    .filter(([, v]) => v >= 0.5)
    .map(([k, v]) => {
      const [source, target] = k.split("\u0000");
      return { source, target, value: round(v) };
    });
  const used = new Set(links.flatMap((l) => [l.source, l.target]));
  return {
    nodes: [...nodes.values()].filter((n) => used.has(n.id)),
    links,
    totals: { income: round(income), spending: round(spending), leftover: round(leftover) },
  };
}
