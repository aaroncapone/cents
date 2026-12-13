import { updateStore, ensureCategory, newId } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Set the category of one transaction; optionally save a rule for its merchant. */
export async function PATCH(req: Request) {
  const { id, category, makeRule } = (await req.json()) as { id: string; category: string; makeRule?: boolean };
  if (!id || !category) return Response.json({ error: "id and category required" }, { status: 400 });
  const res = updateStore((s) => {
    const t = s.transactions.find((x) => x.id === id);
    if (!t) return null;
    ensureCategory(s, category);
    t.category = category;
    t.categorySource = "user";
    let alsoUpdated = 0;
    if (makeRule && t.merchant) {
      s.rules = s.rules.filter((r) => r.match.toLowerCase() !== t.merchant.toLowerCase());
      s.rules.push({ id: newId("rule"), match: t.merchant, category, createdAt: new Date().toISOString() });
      for (const o of s.transactions)
        if (o.id !== t.id && o.merchant.toLowerCase() === t.merchant.toLowerCase() && o.categorySource !== "user") {
          o.category = category;
          o.categorySource = "rule";
          alsoUpdated++;
        }
    }
    return { alsoUpdated };
  });
  if (!res) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ ok: true, ...res });
}
