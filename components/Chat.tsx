"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Full API conversation (including tool calls) is kept so each turn has its context. */
type ApiMessage = { role: "user" | "assistant"; content: unknown };
type Shown = { role: "user" | "assistant" | "error"; text: string; tools: string[] };

const TOOL_LABEL: Record<string, string> = {
  list_accounts: "Looked at accounts",
  list_categories: "Checked categories",
  search_transactions: "Searched transactions",
  spending_summary: "Totaled spending",
  set_category: "Recategorized",
  add_category_rule: "Saved a rule",
};

const SUGGESTIONS = [
  "How much did I spend on dining last month?",
  "What were my top 5 merchants in the last 3 months?",
  "Look at my transactions in 'Other' and categorize them.",
  "Which subscriptions am I paying for, and what do they cost per year?",
];

export default function Chat({ onDataChanged }: { onDataChanged: () => void }) {
  const [api, setApi] = useState<ApiMessage[]>([]);
  const [shown, setShown] = useState<Shown[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [shown]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setInput("");
    setBusy(true);
    const next = [...api, { role: "user" as const, content: text }];
    setShown((s) => [...s, { role: "user", text, tools: [] }, { role: "assistant", text: "", tools: [] }]);
    const patchLast = (fn: (m: Shown) => Shown) => setShown((s) => [...s.slice(0, -1), fn(s[s.length - 1])]);

    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: next }) });
      if (!res.body) throw new Error(`Chat failed (${res.status})`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === "text") patchLast((m) => ({ ...m, text: m.text + ev.delta }));
          else if (ev.type === "tool") patchLast((m) => ({ ...m, tools: [...m.tools, TOOL_LABEL[ev.name] ?? ev.name] }));
          else if (ev.type === "done") {
            setApi(ev.messages);
            if (ev.dataChanged) onDataChanged();
          } else if (ev.type === "error") {
            patchLast((m) => (m.text ? m : { role: "error", text: ev.message, tools: m.tools }));
            if (ev.dataChanged) onDataChanged();
          }
        }
      }
    } catch (err) {
      patchLast(() => ({ role: "error", text: String(err), tools: [] }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="chat-head">
        <span>Ask Cents</span>
        {shown.length > 0 && (
          <button className="link small" onClick={() => (setApi([]), setShown([]))} disabled={busy}>
            New chat
          </button>
        )}
      </div>
      <div className="chat-log" ref={logRef}>
        {shown.length === 0 && (
          <div className="suggestions">
            <p className="muted" style={{ margin: "0 0 4px" }}>
              Ask about your spending, or have Claude clean up categories for you.
            </p>
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {shown.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.tools.length > 0 && (
              <div>
                {m.tools.map((t, j) => (
                  <span key={j} className="toolchip">
                    {t}
                  </span>
                ))}
              </div>
            )}
            {m.role === "assistant" ? (
              m.text ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown> : busy && i === shown.length - 1 ? <span className="muted">Thinking…</span> : null
            ) : (
              m.text
            )}
          </div>
        ))}
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          value={input}
          placeholder="e.g. How much went to groceries in November?"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button className="primary" disabled={busy || !input.trim()}>
          Send
        </button>
      </form>
    </>
  );
}
