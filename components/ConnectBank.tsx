"use client";

import { useCallback, useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";

type Props = {
  plaid: { configured: boolean; env: string };
  hasDemo: boolean;
  hasItems: boolean;
  onChanged: (msg?: string) => void;
};

async function post(url: string, body?: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

export default function ConnectBank({ plaid, hasDemo, hasItems, onChanged }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState(false);

  const onSuccess = useCallback(
    async (public_token: string | null, metadata: { institution?: { name?: string } | null }) => {
      if (!public_token) return;
      setBusy("Importing transactions…");
      try {
        await post("/api/plaid/exchange", { public_token, institution: metadata.institution?.name });
        onChanged(`Connected ${metadata.institution?.name ?? "your bank"}.`);
      } catch (e) {
        onChanged(String(e));
      } finally {
        setBusy(null);
        setToken(null);
      }
    },
    [onChanged],
  );

  const { open, ready } = usePlaidLink({ token, onSuccess, onExit: () => setToken(null) });
  useEffect(() => {
    if (token && ready) open();
  }, [token, ready, open]);

  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(label);
    try {
      onChanged(await fn());
    } catch (e) {
      onChanged(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(null);
    }
  };

  if (!plaid.configured) {
    return (
      <div className="row" style={{ position: "relative" }}>
        <button className="primary" onClick={() => setShowSetup((s) => !s)}>
          Connect a bank
        </button>
        {showSetup && (
          <div className="card notice" style={{ position: "absolute", right: 0, top: 40, width: 380, zIndex: 10 }}>
            <strong>Plaid isn't set up yet.</strong> You're looking at sample data.
            <ol style={{ paddingLeft: 18 }}>
              <li>
                Get free sandbox keys at <code>dashboard.plaid.com</code> → Developers → Keys.
              </li>
              <li>
                Put them in <code>.env.local</code> as <code>PLAID_CLIENT_ID</code> and <code>PLAID_SECRET</code>.
              </li>
              <li>Restart <code>npm run dev</code>.</li>
            </ol>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="row">
      {busy && <span className="muted small">{busy}</span>}
      {hasDemo && hasItems && (
        <button disabled={!!busy} onClick={() => run("Removing…", async () => (await post("/api/demo", undefined, "DELETE"), "Sample data removed."))}>
          Remove sample data
        </button>
      )}
      {hasItems && (
        <button disabled={!!busy} onClick={() => run("Syncing…", async () => (await post("/api/plaid/sync"), "Synced with your banks."))}>
          Sync
        </button>
      )}
      {plaid.env === "sandbox" && (
        <button
          disabled={!!busy}
          title="Connects Plaid's First Platypus Bank test account without opening Link"
          onClick={() => run("Creating test bank (about 15 seconds)…", async () => {
            const r = await post("/api/plaid/sandbox");
            return `Connected ${r.institution}: ${r.counts.added} transactions.`;
          })}
        >
          Add test bank
        </button>
      )}
      <button
        className="primary"
        disabled={!!busy}
        onClick={() => run("Opening Plaid…", async () => (setToken((await post("/api/plaid/link-token")).link_token), ""))}
      >
        Connect a bank{plaid.env === "sandbox" ? " (sandbox)" : ""}
      </button>
    </div>
  );
}
