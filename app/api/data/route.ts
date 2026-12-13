import { loadStore } from "@/lib/store";
import { plaidConfigured, plaidEnv } from "@/lib/plaid";

export const dynamic = "force-dynamic";

/** Everything the dashboard needs, minus secrets. */
export async function GET() {
  const s = loadStore();
  return Response.json({
    accounts: s.accounts,
    transactions: s.transactions,
    categories: s.categories,
    rules: s.rules,
    items: s.items.map(({ itemId, institution, lastSynced }) => ({ itemId, institution, lastSynced })),
    plaid: { configured: plaidConfigured(), env: plaidEnv() },
    hasDemo: s.accounts.some((a) => a.source === "demo"),
  });
}
