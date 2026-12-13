import { updateStore } from "@/lib/store";
import { buildDemoData } from "@/lib/demo";

export const dynamic = "force-dynamic";

/** Remove the sample data (e.g. once a real bank is connected). */
export async function DELETE() {
  updateStore((s) => {
    s.accounts = s.accounts.filter((a) => a.source !== "demo");
    s.transactions = s.transactions.filter((t) => t.source !== "demo");
  });
  return Response.json({ ok: true });
}

/** Put the sample data back. */
export async function POST() {
  updateStore((s) => {
    s.accounts = s.accounts.filter((a) => a.source !== "demo");
    s.transactions = s.transactions.filter((t) => t.source !== "demo");
    const d = buildDemoData();
    s.accounts.push(...d.accounts);
    s.transactions.push(...d.transactions);
    s.transactions.sort((a, b) => b.date.localeCompare(a.date));
  });
  return Response.json({ ok: true });
}
