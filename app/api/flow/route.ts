import { loadStore } from "@/lib/store";
import { buildFlowGraph } from "@/lib/sankey";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const graph = buildFlowGraph(loadStore(), {
    start_date: u.searchParams.get("start") ?? undefined,
    end_date: u.searchParams.get("end") ?? undefined,
    merchants: u.searchParams.get("merchants") === "1",
  });
  return Response.json(graph);
}
