import "server-only";
import type { DataCitation } from "./coingecko-agent";

export interface SpartaNewsItem {
  id: string;
  sport: string;
  source: string;
  headline: string;
  description: string;
  publishedAt: string;
  url: string;
}

export interface SpartaMarketItem {
  id: string;
  sport: string;
  league: string;
  venue: string;
  chain: string;
  question: string;
  yesPrice: number;
  noPrice: number;
  volume24hUsd: number;
  liquidityUsd: number;
}

const SPARTA_NEWS_URL =
  process.env.SPARTA_NEWS_URL?.trim() || "https://sparta.kierkegaard.space/api/news";
const SPARTA_MCP_URL =
  process.env.SPARTA_MCP_URL?.trim() || "https://sparta.kierkegaard.space/api/mcp";

const CACHE_TTL_MS = 45_000;

let newsCache: { items: SpartaNewsItem[]; fetchedAt: number; citation: DataCitation } | null =
  null;
let marketsCache: {
  items: SpartaMarketItem[];
  fetchedAt: number;
  citation: DataCitation;
} | null = null;

export async function fetchSpartaNews(): Promise<{
  items: SpartaNewsItem[];
  citation: DataCitation;
}> {
  const now = Date.now();
  if (newsCache && now - newsCache.fetchedAt < CACHE_TTL_MS) {
    return {
      items: newsCache.items,
      citation: { ...newsCache.citation, cached: true },
    };
  }

  const fetchedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);

  try {
    const res = await fetch(SPARTA_NEWS_URL, {
      headers: { Accept: "application/json", "User-Agent": "SPARTA-Alpha-Agent/1.0" },
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const json = (await res.json()) as { items?: SpartaNewsItem[] };
    const items = Array.isArray(json.items) ? json.items.slice(0, 40) : [];

    const citation: DataCitation = {
      id: "SPARTA-NEWS",
      source: "SPARTA Sports News",
      endpoint: SPARTA_NEWS_URL,
      fetchedAt,
      cached: false,
      attribution: "SPARTA 5-Network Live Sports Feed",
    };

    newsCache = { items, fetchedAt: now, citation };
    return { items, citation };
  } catch {
    return {
      items: newsCache?.items ?? [],
      citation: {
        id: "SPARTA-NEWS",
        source: "SPARTA Sports News",
        endpoint: SPARTA_NEWS_URL,
        fetchedAt,
        cached: Boolean(newsCache),
        attribution: "SPARTA 5-Network Live Sports Feed",
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSpartaSolanaMarkets(): Promise<{
  items: SpartaMarketItem[];
  citation: DataCitation;
}> {
  const now = Date.now();
  if (marketsCache && now - marketsCache.fetchedAt < CACHE_TTL_MS) {
    return {
      items: marketsCache.items,
      citation: { ...marketsCache.citation, cached: true },
    };
  }

  const fetchedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);

  try {
    const res = await fetch(SPARTA_MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "User-Agent": "SPARTA-Alpha-Agent/1.0",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "list_markets",
          arguments: {},
        },
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const rpc = (await res.json()) as {
      result?: { content?: Array<{ type?: string; text?: string }> };
    };
    const rawText = rpc.result?.content?.[0]?.text ?? "{}";
    const parsed = JSON.parse(rawText) as { markets?: SpartaMarketItem[] };
    const items = Array.isArray(parsed.markets) ? parsed.markets : [];

    const citation: DataCitation = {
      id: "SPARTA-SOLANA-MCP",
      source: "SPARTA Solana MCP",
      endpoint: `${SPARTA_MCP_URL} (tool: list_markets)`,
      fetchedAt,
      cached: false,
      attribution: "SPARTA Solana Devnet Prediction Markets",
    };

    marketsCache = { items, fetchedAt: now, citation };
    return { items, citation };
  } catch {
    return {
      items: marketsCache?.items ?? [],
      citation: {
        id: "SPARTA-SOLANA-MCP",
        source: "SPARTA Solana MCP",
        endpoint: `${SPARTA_MCP_URL} (tool: list_markets)`,
        fetchedAt,
        cached: Boolean(marketsCache),
        attribution: "SPARTA Solana Devnet Prediction Markets",
      },
    };
  } finally {
    clearTimeout(timer);
  }
}
