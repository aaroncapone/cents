"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Account, Transaction, CategoryRule } from "@/lib/types";
import type { FlowGraph } from "@/lib/sankey";
import Sankey from "@/components/Sankey";
import Transactions from "@/components/Transactions";
import Chat from "@/components/Chat";
import ConnectBank from "@/components/ConnectBank";
import { usd } from "@/components/format";

type Data = {
  accounts: Account[];
  transactions: Transaction[];
  categories: string[];
  rules: CategoryRule[];
  items: { itemId: string; institution: string; lastSynced: string | null }[];
  plaid: { configured: boolean; env: string };
  hasDemo: boolean;
};

type RangeKey = "this" | "last" | "3m" | "ytd" | "all";
const RANGES: { key: RangeKey; label: string }[] = [
  { key: "this", label: "This month" },
  { key: "last", label: "Last month" },
  { key: "3m", label: "3 months" },
  { key: "ytd", label: "Year to date" },
  { key: "all", label: "All" },
];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function rangeDates(k: RangeKey): { start?: string; end?: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (k === "this") return { start: iso(new Date(y, m, 1)) };
  if (k === "last") return { start: iso(new Date(y, m - 1, 1)), end: iso(new Date(y, m, 0)) };
  if (k === "3m") return { start: iso(new Date(y, m - 2, 1)) };
  if (k === "ytd") return { start: iso(new Date(y, 0, 1)) };
  return {};
}

export default function Home() {
  const [data, setData] = useState<Data | null>(null);
  const [graph, setGraph] = useState<FlowGraph | null>(null);
  const [range, setRange] = useState<RangeKey>("3m");
  const [merchants, setMerchants] = useState(false);
  const [category, setCategory] = useState("");
  const [toast, setToast] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    fetch("/api/data").then((r) => r.json()).then(setData);
  }, [version]);

  useEffect(() => {
    const { start, end } = rangeDates(range);
    const p = new URLSearchParams();
    if (start) p.set("start", start);
    if (end) p.set("end", end);
    if (merchants) p.set("merchants", "1");
    fetch(`/api/flow?${p}`).then((r) => r.json()).then(setGraph);
  }, [range, merchants, version]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const rangeTxns = useMemo(() => {
    if (!data) return [];
    const { start, end } = rangeDates(range);
    return data.transactions.filter((t) => (!start || t.date >= start) && (!end || t.date <= end));
  }, [data, range]);

  async function changeCategory(id: string, cat: string, makeRule = false) {
    const res = await fetch("/api/transactions", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, category: cat, makeRule }) });
    const json = await res.json();
    refresh();
    const t = data?.transactions.find((x) => x.id === id);
    if (makeRule) setToast({ text: `Rule saved: ${t?.merchant} → ${cat}. Updated ${json.alsoUpdated} more.` });
    else if (t) setToast({ text: `${t.merchant} → ${cat}`, action: { label: `Always for ${t.merchant}`, run: () => changeCategory(id, cat, true) } });
  }

  if (!data) return <div className="main">Loading…</div>;

  return (
    <div className="app">
      <div className="main">
        <div className="topbar">
          <div className="brand">
            Cents<span>.</span>
          </div>
          <ConnectBank
            plaid={data.plaid}
            hasDemo={data.hasDemo}
            hasItems={data.items.length > 0}
            onChanged={(msg) => {
              refresh();
              if (msg) setToast({ text: msg });
            }}
          />
        </div>

        {data.hasDemo && (
          <div className="notice" style={{ marginBottom: 16 }}>
            Showing <strong>sample data</strong>.{" "}
            {data.plaid.configured ? "Connect a bank to add your own." : "Add Plaid keys to connect a real (or sandbox) bank."}
          </div>
        )}

        <div className="tiles">
          <div className="tile">
            <div className="label">Money in</div>
            <div className="value">{usd(graph?.totals.income ?? 0, false)}</div>
          </div>
          <div className="tile">
            <div className="label">Spent</div>
            <div className="value">{usd(graph?.totals.spending ?? 0, false)}</div>
          </div>
          <div className="tile">
            <div className="label">Net (in − spent)</div>
            <div className="value">{usd((graph?.totals.income ?? 0) - (graph?.totals.spending ?? 0), false)}</div>
          </div>
          <div className="tile">
            <div className="label">Accounts</div>
            <div className="value">{data.accounts.length}</div>
          </div>
        </div>

        <div className="card">
          <div className="row" style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0, marginRight: "auto" }}>Where your money goes</h2>
            <div className="seg">
              {RANGES.map((r) => (
                <button key={r.key} className={range === r.key ? "on" : ""} onClick={() => setRange(r.key)}>
                  {r.label}
                </button>
              ))}
            </div>
            <label className="row small">
              <input type="checkbox" checked={merchants} onChange={(e) => setMerchants(e.target.checked)} /> Show merchants
            </label>
          </div>
          {graph && <Sankey graph={graph} onSelectCategory={(c) => setCategory(c)} />}
          <p className="muted small" style={{ marginBottom: 0 }}>
            Income flows into your accounts, between them (card payments, savings), and out to spending categories. Hover for amounts; click a category to filter the
            list below.
          </p>
        </div>

        <div className="card">
          <h2>Accounts</h2>
          <table className="txns">
            <tbody>
              {data.accounts.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.name} {a.mask && <span className="muted">··{a.mask}</span>}
                    {a.source === "demo" && <span className="badge">sample</span>}
                  </td>
                  <td className="muted">{a.institution}</td>
                  <td className="muted">{a.subtype ?? a.type}</td>
                  <td className="amt">{a.balance === null ? "–" : usd(a.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Transactions
          transactions={rangeTxns}
          accounts={data.accounts}
          categories={data.categories}
          category={category}
          onCategoryFilter={setCategory}
          onChange={(id, c) => changeCategory(id, c)}
        />
      </div>

      <aside className="side">
        <Chat onDataChanged={refresh} />
      </aside>

      {toast && (
        <div className="toast">
          <span>{toast.text}</span>
          {toast.action && (
            <button
              onClick={() => {
                toast.action!.run();
                setToast(null);
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
