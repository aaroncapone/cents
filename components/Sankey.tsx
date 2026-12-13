"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { sankey, sankeyLinkHorizontal, sankeyJustify, type SankeyNode, type SankeyLink } from "d3-sankey";
import type { FlowGraph, FlowNode } from "@/lib/sankey";
import { categoryColorVar } from "@/lib/categories";
import { usd } from "./format";

type N = SankeyNode<FlowNode, object>;
type L = SankeyLink<FlowNode, object>;

function nodeColor(n: FlowNode): string {
  if (n.kind === "income") return "var(--node-income)";
  if (n.kind === "account") return "var(--node-account)";
  if (n.kind === "leftover" || n.kind === "external") return "var(--node-leftover)";
  return categoryColorVar(n.category ?? n.label);
}

export default function Sankey({ graph, onSelectCategory }: { graph: FlowGraph; onSelectCategory?: (c: string) => void }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<{ x: number; y: number; text: string; key: string } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const labelW = Math.min(180, width * 0.2);

  const layout = useMemo(() => {
    if (graph.links.length === 0) return null;
    // Height grows with the busiest column so labels don't collide.
    const perColumn = new Map<string, number>();
    for (const n of graph.nodes) perColumn.set(n.kind, (perColumn.get(n.kind) ?? 0) + 1);
    const busiest = Math.max(...perColumn.values());
    const height = Math.max(420, busiest * 36 + 40);
    const gen = sankey<FlowNode, object>()
      .nodeId((d) => d.id)
      .nodeAlign(sankeyJustify)
      .nodeWidth(12)
      .nodePadding(20)
      .extent([
        [labelW, 8],
        [width - labelW, height - 8],
      ]);
    const g = gen({ nodes: graph.nodes.map((n) => ({ ...n })), links: graph.links.map((l) => ({ ...l })) });
    return { ...g, height };
  }, [graph, width, labelW]);

  const total = graph.totals.spending || 1;

  return (
    <div className="sankey-wrap" ref={wrapRef} onMouseLeave={() => setHover(null)}>
      {!layout ? (
        <p className="muted">No transactions in this date range.</p>
      ) : (
        <svg
          width={width}
          height={layout.height}
          role="img"
          aria-label="Money flow from income through accounts to spending categories"
          style={{ overflow: "visible" }}
        >
          <g>
            {(layout.links as L[]).map((l, i) => {
              const s = l.source as N;
              const t = l.target as N;
              const key = `${s.id}->${t.id}`;
              const colored = t.kind === "category" || t.kind === "merchant";
              const active = hover?.key === key;
              return (
                <path
                  key={key + i}
                  d={sankeyLinkHorizontal()(l) ?? undefined}
                  fill="none"
                  stroke={colored ? nodeColor(t) : "var(--link-neutral)"}
                  strokeOpacity={active ? 0.75 : colored ? 0.38 : 0.45}
                  strokeWidth={Math.max(1, l.width ?? 1)}
                  onMouseMove={(e) => {
                    const r = wrapRef.current!.getBoundingClientRect();
                    const share = t.kind === "category" || t.kind === "merchant" ? ` · ${((l.value / total) * 100).toFixed(1)}% of spending` : "";
                    setHover({ key, x: e.clientX - r.left, y: e.clientY - r.top, text: `${s.label} → ${t.label}: ${usd(l.value)}${share}` });
                  }}
                />
              );
            })}
          </g>
          {(layout.nodes as N[]).map((n) => {
            const x0 = n.x0 ?? 0;
            const x1 = n.x1 ?? 0;
            const y0 = n.y0 ?? 0;
            const h = Math.max(2, (n.y1 ?? 0) - y0);
            const firstColumn = (n.depth ?? 0) === 0;
            const clickable = n.kind === "category" && onSelectCategory;
            return (
              <g
                key={n.id}
                style={{ cursor: clickable ? "pointer" : "default" }}
                onClick={() => clickable && onSelectCategory!(n.label)}
                onMouseMove={(e) => {
                  const r = wrapRef.current!.getBoundingClientRect();
                  setHover({ key: n.id, x: e.clientX - r.left, y: e.clientY - r.top, text: `${n.label}: ${usd(n.value ?? 0)}${clickable ? " · click to filter" : ""}` });
                }}
              >
                <rect x={x0} y={y0} width={x1 - x0} height={h} rx={3} fill={nodeColor(n)} />
                {(
                  <text
                    x={firstColumn ? x0 - 6 : x1 + 6}
                    y={y0 + h / 2}
                    dy="0.35em"
                    textAnchor={firstColumn ? "end" : "start"}
                  >
                    {n.label.length > 26 ? n.label.slice(0, 25) + "…" : n.label}{" "}
                    <tspan className="amt">{usd(n.value ?? 0, false)}</tspan>
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hover && (
        <div className="tooltip" style={{ left: Math.min(hover.x + 12, width - 260), top: hover.y + 12 }}>
          {hover.text}
        </div>
      )}
    </div>
  );
}
