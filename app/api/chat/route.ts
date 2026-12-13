import Anthropic from "@anthropic-ai/sdk";
import { tools, runTool, WRITE_TOOLS } from "@/lib/chat-tools";
import { loadStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = "claude-opus-5-5";
const MAX_STEPS = 12;

type Msg = Anthropic.Beta.BetaMessageParam;

function systemPrompt(): string {
  const s = loadStore();
  const today = new Date().toISOString().slice(0, 10);
  return [
    "You are Cents, a personal finance assistant inside the user's budgeting app.",
    "You answer questions about the user's own transactions and help categorize them, using the tools to read and change their data.",
    "Always get numbers from the tools; never estimate or invent transactions. When you give totals, say the date range they cover.",
    "Amounts: positive = money out (purchases), negative = money in. Report spending as positive dollars.",
    "Only change categories or create rules when the user asks you to. Before a bulk change of more than about 20 transactions, say what you'll change and ask to confirm.",
    "Keep answers short and scannable: a direct answer first, then a small table or list if it helps. Use $ with two decimals.",
    `Today is ${today}. The user has ${s.accounts.length} accounts and ${s.transactions.length} transactions` +
      (s.transactions.length ? `, from ${s.transactions.at(-1)!.date} to ${s.transactions[0].date}.` : "."),
  ].join("\n");
}

export async function POST(req: Request) {
  const body = (await req.json()) as { messages?: Msg[] };
  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return Response.json({ error: "messages required" }, { status: 400 });
  }
  const messages: Msg[] = body.messages;
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));
      let dataChanged = false;
      try {
        const client = new Anthropic();
        for (let step = 0; step < MAX_STEPS; step++) {
          const s = client.beta.messages.stream({
            model: MODEL,
            max_tokens: 64000,
            system: systemPrompt(),
            tools,
            messages,
            output_config: { effort: "medium" },
            // If a safety classifier declines, the API retries on a fallback model in the same call.
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
          });
          s.on("text", (delta) => send({ type: "text", delta }));
          const msg = await s.finalMessage();
          messages.push({ role: "assistant", content: msg.content });

          if (msg.stop_reason === "refusal") {
            send({ type: "text", delta: "\n\n_(I can't help with that request.)_" });
            break;
          }
          if (msg.stop_reason === "pause_turn") continue;

          const uses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
          if (uses.length === 0) break;
          if (msg.stop_reason === "max_tokens") throw new Error("Response was cut off (max_tokens).");

          const results: Anthropic.Beta.BetaToolResultBlockParam[] = uses.map((u) => {
            send({ type: "tool", name: u.name, input: u.input });
            try {
              const content = runTool(u.name, u.input);
              if (WRITE_TOOLS.has(u.name)) dataChanged = true;
              return { type: "tool_result", tool_use_id: u.id, content };
            } catch (err) {
              return { type: "tool_result", tool_use_id: u.id, is_error: true, content: err instanceof Error ? err.message : String(err) };
            }
          });
          messages.push({ role: "user", content: results });
        }
        send({ type: "done", messages, dataChanged });
      } catch (err) {
        let message = err instanceof Error ? err.message : String(err);
        if (err instanceof Anthropic.AuthenticationError || /api key|credentials|authentication/i.test(message)) {
          message = "Claude isn't set up yet. Run `ant auth login` or put ANTHROPIC_API_KEY in .env.local, then restart the app.";
        } else if (err instanceof Anthropic.RateLimitError) {
          message = "Claude is rate limited right now. Try again in a minute.";
        }
        send({ type: "error", message, dataChanged });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
