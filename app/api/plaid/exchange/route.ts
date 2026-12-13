import { addItem, errorMessage } from "@/lib/plaid";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { public_token, institution } = (await req.json()) as { public_token: string; institution?: string };
  try {
    const item = await addItem(public_token, institution ?? "Bank");
    return Response.json({ ok: true, institution: item.institution });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 500 });
  }
}
