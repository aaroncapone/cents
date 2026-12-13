import { removeItem, errorMessage } from "@/lib/plaid";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request) {
  const { itemId } = (await req.json()) as { itemId: string };
  try {
    removeItem(itemId);
    return Response.json({ ok: true });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 500 });
  }
}
