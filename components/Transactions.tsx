"use client";

import { useMemo, useState } from "react";
import type { Account, Transaction } from "@/lib/types";
import { categoryColorVar } from "@/lib/categories";
import { usd } from "./format";

const SOURCE_LABEL: Record<Transaction["categorySource"], string> = { bank: "", rule: "rule", user: "you", ai: "AI" };

export default function Transactions({
  transactions,
  accounts,
  categories,
  category,
  onCategoryFilter,
  onChange,
}: {
  transactions: Transaction[];
  accounts: Account[];
  categories: string[];
  category: string;
  onCategoryFilter: (c: string) => void;
  onChange: (id: string, category: string) => void;
}) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(100);
  const acct = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const rows = useMemo(() => {
    const ql = q.toLowerCase();
    return transactions.filter(
      (t) => (!category || t.category === category) && (!ql || `${t.merchant} ${t.name}`.toLowerCase().includes(ql)),
    );
  }, [transactions, q, category]);
  const sum = rows.reduce((s, t) => s + t.amount, 0);

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0, marginRight: "auto" }}>Transactions</h2>
        <input placeholder="Search merchant…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={category} onChange={(e) => onCategoryFilter(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>
        {rows.length} transactions · net {usd(sum)} out. Change a category from the dropdown; Cents will offer to remember it for that merchant.
      </p>
      <table className="txns">
        <thead>
          <tr>
            <th>Date</th>
            <th>Merchant</th>
            <th>Account</th>
            <th>Category</th>
            <th style={{ textAlign: "right" }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((t) => (
            <tr key={t.id}>
              <td className="muted">{t.date.slice(5)}</td>
              <td>
                <div>{t.merchant}</div>
                {t.name !== t.merchant && <div className="muted small">{t.name}</div>}
              </td>
              <td className="muted small">
                {acct.get(t.accountId)?.name ?? "?"}
                {acct.get(t.accountId)?.mask ? ` ··${acct.get(t.accountId)!.mask}` : ""}
              </td>
              <td>
                <span className="dot" style={{ background: categoryColorVar(t.category) }} />
                <select value={t.category} onChange={(e) => onChange(t.id, e.target.value)} aria-label={`Category for ${t.merchant}`}>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                {SOURCE_LABEL[t.categorySource] && <span className="badge">{SOURCE_LABEL[t.categorySource]}</span>}
                {t.pending && <span className="badge">pending</span>}
              </td>
              <td className={`amt ${t.amount < 0 ? "in" : ""}`}>{t.amount < 0 ? `+${usd(-t.amount)}` : usd(t.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > limit && (
        <p>
          <button onClick={() => setLimit(limit + 200)}>Show more</button>
        </p>
      )}
    </div>
  );
}
