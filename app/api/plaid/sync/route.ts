import { syncAll, errorMessage } from "@/lib/plaid";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    return Response.json({ ok: true, results: await syncAll() });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 500 });
  }
}
