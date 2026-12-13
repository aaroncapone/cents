import { createLinkToken, errorMessage } from "@/lib/plaid";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    return Response.json({ link_token: await createLinkToken() });
  } catch (err) {
    return Response.json({ error: errorMessage(err) }, { status: 500 });
  }
}
