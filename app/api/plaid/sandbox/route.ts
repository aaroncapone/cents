import { createSandboxItem, errorMessage } from "@/lib/plaid";

export const dynamic = "force-dynamic";

/** Sandbox shortcut: connect a Plaid test bank without opening Link. */
export async function POST() {
  try {
    const { item, counts } = await createSandboxItem();
    return Response.json({ ok: true, institution: item.institution, counts });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 500 });
  }
}
