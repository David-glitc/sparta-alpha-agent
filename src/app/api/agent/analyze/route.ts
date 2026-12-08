import { NextRequest, NextResponse } from "next/server";
import { runCatalystAnalysis, type AgentMode } from "@/lib/catalyst-engine";

export const dynamic = "force-dynamic";

const VALID_MODES = new Set<AgentMode>(["why_moved", "pool_scout", "due_diligence"]);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      query?: unknown;
      tokenId?: unknown;
      mode?: unknown;
    };

    const rawMode = typeof body.mode === "string" ? body.mode : "why_moved";
    const mode: AgentMode = VALID_MODES.has(rawMode as AgentMode)
      ? (rawMode as AgentMode)
      : "why_moved";

    const query = typeof body.query === "string" ? body.query.slice(0, 300) : undefined;
    const tokenId = typeof body.tokenId === "string" ? body.tokenId.slice(0, 120) : undefined;

    const report = await runCatalystAnalysis({ query, tokenId, mode });
    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Agent analysis failed";
    return NextResponse.json(
      { error: message, attribution: "Data by CoinGecko API" },
      { status: 500 }
    );
  }
}
