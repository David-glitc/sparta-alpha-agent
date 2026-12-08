import { NextRequest, NextResponse } from "next/server";
import {
  fetchSolanaTrendingPools,
  fetchSportsAndSolanaMarkets,
  fetchTokenDueDiligence,
  normalizeTokenIdentifier,
} from "@/lib/coingecko-agent";
import { runCatalystAnalysis } from "@/lib/catalyst-engine";

export const dynamic = "force-dynamic";

const SERVER_INFO = {
  name: "sparta-alpha-agent-mcp",
  version: "1.0.0",
  attribution: "Data by CoinGecko API",
};

const MCP_TOOLS = [
  {
    name: "coingecko_solana_pool_scout",
    description:
      "Scout live trending Solana DEX pools from CoinGecko Onchain API with 24h volume, reserve liquidity, volume-to-liquidity anomaly ratios, and DEX attribution. Data by CoinGecko API.",
    inputSchema: {
      type: "object",
      properties: {
        minVolumeUsd: {
          type: "number",
          description: "Optional minimum 24h USD volume filter (default: 0)",
        },
        onlyAnomalies: {
          type: "boolean",
          description: "If true, return only pools with Vol/Liq >= 2.0x or thin liquidity",
        },
      },
    },
  },
  {
    name: "coingecko_why_did_it_move",
    description:
      "Synthesize a 100%-grounded 'Why Did It Move?' catalyst report cross-referencing live CoinGecko market & Solana DEX pool data with SPARTA 5-network sports news and Solana Devnet prediction markets. Outputs traceable citations and ready-to-execute SPARTA MCP payloads. Data by CoinGecko API.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Natural language question, e.g. 'Why did sports fan tokens move today?' or 'Check SOL/JUP liquidity & catalysts'",
        },
        tokenId: {
          type: "string",
          description: "Optional CoinGecko ID, symbol (e.g. PSG, CHZ, SOL, JUP), or Solana mint address",
        },
      },
    },
  },
  {
    name: "coingecko_fan_token_screener",
    description:
      "Screen live Sports Fan Tokens (CHZ, PSG, BAR, CITY, ACM, INTER, JUV) and Solana Ecosystem tokens (SOL, JUP, RAY, BONK) from CoinGecko /coins/markets with 24h price change, volume, market cap, and Vol/MCap ratio. Data by CoinGecko API.",
    inputSchema: {
      type: "object",
      properties: {
        category: {
          type: "string",
          enum: ["all", "fan_token", "solana_ecosystem"],
          description: "Filter by token category (default: all)",
        },
        sortBy: {
          type: "string",
          enum: ["abs_change_24h", "volume_24h", "market_cap"],
          description: "Sort order (default: abs_change_24h)",
        },
      },
    },
  },
  {
    name: "coingecko_token_due_diligence",
    description:
      "Run single-token due diligence using CoinGecko /onchain/networks/solana/tokens/{address} (for Solana mint addresses) or /coins/{id} (for CoinGecko IDs or symbols like SOL, JUP, PSG, CHZ), cross-referenced with SPARTA Solana Devnet markets. Data by CoinGecko API.",
    inputSchema: {
      type: "object",
      required: ["token"],
      properties: {
        token: {
          type: "string",
          description: "CoinGecko coin ID, ticker symbol (SOL, JUP, PSG, CHZ), or Solana mint address",
        },
      },
    },
  },
] as const;

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function rpcOk(id: string | number | null | undefined, result: unknown) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    },
    { status: 200 }
  );
}

function rpcError(
  id: string | number | null | undefined,
  code: number,
  message: string
) {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message },
    },
    { status: 200 }
  );
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    protocol: "Model Context Protocol (Streamable HTTP JSON-RPC 2.0)",
    server: SERVER_INFO,
    attribution: "Data by CoinGecko API",
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

export async function POST(req: NextRequest) {
  let body: JsonRpcRequest;
  try {
    body = (await req.json()) as JsonRpcRequest;
  } catch {
    return rpcError(null, -32700, "Parse error: invalid JSON body");
  }

  const { id, method, params } = body;

  if (method === "initialize") {
    return rpcOk(id, {
      protocolVersion: "2024-11-05",
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    });
  }

  if (method === "notifications/initialized" || method === "ping") {
    return rpcOk(id, {});
  }

  if (method === "tools/list") {
    return rpcOk(id, { tools: MCP_TOOLS });
  }

  if (method === "tools/call") {
    const toolName = typeof params?.name === "string" ? params.name : "";
    const args = (params?.arguments as Record<string, unknown> | undefined) ?? {};

    try {
      if (toolName === "coingecko_solana_pool_scout") {
        const minVolumeUsd =
          typeof args.minVolumeUsd === "number" ? args.minVolumeUsd : 0;
        const onlyAnomalies = Boolean(args.onlyAnomalies);

        const { value: pools, citation } = await fetchSolanaTrendingPools();
        const filtered = pools.filter((p) => {
          if (p.volume24hUsd < minVolumeUsd) return false;
          if (onlyAnomalies) {
            return (
              (p.volumeToLiquidityRatio !== null && p.volumeToLiquidityRatio >= 2.0) ||
              (p.reserveUsd > 0 && p.reserveUsd < 50_000)
            );
          }
          return true;
        });

        return rpcOk(id, {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  attribution: "Data by CoinGecko API",
                  citation,
                  count: filtered.length,
                  pools: filtered,
                },
                null,
                2
              ),
            },
          ],
        });
      }

      if (toolName === "coingecko_why_did_it_move") {
        const query =
          typeof args.query === "string"
            ? args.query
            : "Why did sports fan tokens and Solana move today?";
        const tokenId =
          typeof args.tokenId === "string" ? args.tokenId : undefined;
        const report = await runCatalystAnalysis({
          query,
          tokenId,
          mode: "why_moved",
        });

        return rpcOk(id, {
          content: [
            {
              type: "text",
              text: JSON.stringify(report, null, 2),
            },
          ],
        });
      }

      if (toolName === "coingecko_fan_token_screener") {
        const category =
          typeof args.category === "string" ? args.category : "all";
        const sortBy =
          typeof args.sortBy === "string" ? args.sortBy : "abs_change_24h";

        const { value: tokens, citation } = await fetchSportsAndSolanaMarkets();
        const filtered =
          category === "all"
            ? tokens
            : tokens.filter((t) => t.category === category);

        const sorted = [...filtered].sort((a, b) => {
          if (sortBy === "volume_24h") return b.volume24hUsd - a.volume24hUsd;
          if (sortBy === "market_cap") return b.marketCapUsd - a.marketCapUsd;
          return (
            Math.abs(b.priceChange24hPct ?? 0) - Math.abs(a.priceChange24hPct ?? 0)
          );
        });

        return rpcOk(id, {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  attribution: "Data by CoinGecko API",
                  citation,
                  count: sorted.length,
                  tokens: sorted.map(({ sparkline7d: _s, ...rest }) => rest),
                },
                null,
                2
              ),
            },
          ],
        });
      }

      if (toolName === "coingecko_token_due_diligence") {
        const rawToken =
          typeof args.token === "string" && args.token.trim()
            ? args.token.trim()
            : "solana";
        const normalized = normalizeTokenIdentifier(rawToken);
        const [ddRes, report] = await Promise.all([
          fetchTokenDueDiligence(normalized),
          runCatalystAnalysis({
            tokenId: normalized,
            query: `Due diligence on ${rawToken}`,
            mode: "due_diligence",
          }),
        ]);

        return rpcOk(id, {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  attribution: "Data by CoinGecko API",
                  dueDiligence: ddRes.value,
                  citation: ddRes.citation,
                  matchedMarkets: report.matchedMarkets,
                  executionPayloads: report.executionPayloads,
                },
                null,
                2
              ),
            },
          ],
        });
      }

      return rpcError(id, -32602, `Unknown tool: ${toolName}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Tool execution failed";
      return rpcError(id, -32603, message);
    }
  }

  return rpcError(id, -32601, `Method not found: ${String(method)}`);
}
