import "server-only";
import {
  fetchAllCoinGeckoFeeds,
  fetchTokenDueDiligence,
  normalizeTokenIdentifier,
  type DataCitation,
  type MarketToken,
  type SolanaDexPool,
  type TokenDueDiligence,
} from "./coingecko-agent";
import {
  fetchSpartaNews,
  fetchSpartaSolanaMarkets,
  type SpartaMarketItem,
  type SpartaNewsItem,
} from "./sparta-context";

export type AgentMode = "why_moved" | "pool_scout" | "due_diligence";

export interface CitedMetric {
  label: string;
  value: string;
  citationId: string;
}

export interface CatalystFinding {
  id: string;
  title: string;
  severity: "alpha" | "anomaly" | "info";
  detail: string;
  metrics: CitedMetric[];
}

export interface AnomalyFlag {
  entity: string;
  kind: "volume_to_liquidity" | "thin_liquidity" | "outsized_move";
  ratioOrChange: string;
  reason: string;
  citationId: string;
}

export interface SpartaMcpPayload {
  tool: "get_market_full_context" | "prepare_limit_order";
  endpoint: string;
  network: "solana-devnet";
  description: string;
  jsonRpcBody: Record<string, unknown>;
}

export interface CatalystReport {
  mode: AgentMode;
  query: string;
  generatedAt: string;
  attribution: "Data by CoinGecko API";
  headline: string;
  executiveSummary: string;
  findings: CatalystFinding[];
  anomalies: AnomalyFlag[];
  matchedNews: SpartaNewsItem[];
  matchedMarkets: SpartaMarketItem[];
  dueDiligence: TokenDueDiligence | null;
  executionPayloads: SpartaMcpPayload[];
  citations: DataCitation[];
}

function fmtUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (abs >= 1) return `$${value.toFixed(2)}`;
  if (abs >= 0.0001) return `$${value.toFixed(5)}`;
  return `$${value.toExponential(2)}`;
}

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

const TOKEN_KEYWORDS: Record<string, string[]> = {
  "paris-saint-germain-fan-token": ["psg", "paris", "ligue 1", "champions league", "ucl", "mbappe"],
  "fc-barcelona-fan-token": ["barca", "barcelona", "la liga", "champions league", "ucl", "messi"],
  "manchester-city-fan-token": ["man city", "manchester city", "city", "premier league", "guardiola", "haaland"],
  "ac-milan-fan-token": ["milan", "ac milan", "serie a", "champions league"],
  "inter-milan-fan-token": ["inter", "inter milan", "serie a", "champions league"],
  "juventus-fan-token": ["juventus", "juve", "serie a"],
  chiliz: ["chiliz", "chz", "fan token", "football", "premier league", "ucl", "uefa"],
  solana: ["solana", "sol", "jupiter", "raydium", "bonk", "dex"],
  "jupiter-exchange-solana": ["jupiter", "jup", "solana", "dex"],
  raydium: ["raydium", "ray", "solana", "dex"],
  bonk: ["bonk", "solana", "meme"],
};

function extractSearchTerms(query: string, tokenId?: string): string[] {
  const base = `${query} ${tokenId ?? ""}`.toLowerCase();
  const rawTokens = base
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !["the", "did", "why", "and", "for", "check", "top", "today", "move", "moved", "scout"].includes(w));

  const expanded = new Set<string>(rawTokens);
  for (const [id, kws] of Object.entries(TOKEN_KEYWORDS)) {
    if (base.includes(id) || kws.some((k) => base.includes(k))) {
      kws.forEach((k) => expanded.add(k));
    }
  }
  return Array.from(expanded);
}

function matchNews(news: SpartaNewsItem[], terms: string[]): SpartaNewsItem[] {
  if (news.length === 0) return [];
  const scored = news.map((item) => {
    const hay = `${item.headline} ${item.description} ${item.sport}`.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (hay.includes(t)) score += t.length >= 4 ? 2 : 1;
    }
    return { item, score };
  });

  const matched = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((s) => s.item);

  return matched.length > 0 ? matched : news.slice(0, 4);
}

function matchMarkets(markets: SpartaMarketItem[], terms: string[]): SpartaMarketItem[] {
  if (markets.length === 0) return [];
  const scored = markets.map((m) => {
    const hay = `${m.question} ${m.sport} ${m.league} ${m.id}`.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (hay.includes(t)) score += 2;
    }
    if (m.chain.toLowerCase() === "solana") score += 0.5;
    return { m, score };
  });

  const sorted = scored.sort((a, b) => b.score - a.score);
  const matched = sorted.filter((s) => s.score >= 2).slice(0, 5).map((s) => s.m);
  return matched.length > 0 ? matched : sorted.slice(0, 4).map((s) => s.m);
}

function detectAnomalies(tokens: MarketToken[], pools: SolanaDexPool[]): AnomalyFlag[] {
  const anomalies: AnomalyFlag[] = [];

  for (const pool of pools) {
    if (pool.volumeToLiquidityRatio !== null && pool.volumeToLiquidityRatio >= 2.0) {
      anomalies.push({
        entity: `${pool.name} (${pool.dexName})`,
        kind: "volume_to_liquidity",
        ratioOrChange: `${pool.volumeToLiquidityRatio.toFixed(2)}x Vol/Liq`,
        reason: `24h volume ${fmtUsd(pool.volume24hUsd)} exceeds reserve liquidity ${fmtUsd(pool.reserveUsd)} by ${pool.volumeToLiquidityRatio.toFixed(2)}x — elevated turnover / slippage risk.`,
        citationId: "CG-SOLANA-POOLS",
      });
    } else if (pool.reserveUsd > 0 && pool.reserveUsd < 50_000 && pool.volume24hUsd > 50_000) {
      anomalies.push({
        entity: `${pool.name} (${pool.dexName})`,
        kind: "thin_liquidity",
        ratioOrChange: `${fmtUsd(pool.reserveUsd)} Liq`,
        reason: `Thin pool reserve (${fmtUsd(pool.reserveUsd)}) against ${fmtUsd(pool.volume24hUsd)} 24h volume.`,
        citationId: "CG-SOLANA-POOLS",
      });
    }
  }

  for (const token of tokens) {
    if (token.priceChange24hPct !== null && Math.abs(token.priceChange24hPct) >= 5.0) {
      anomalies.push({
        entity: `${token.name} (${token.symbol})`,
        kind: "outsized_move",
        ratioOrChange: fmtPct(token.priceChange24hPct),
        reason: `24h move of ${fmtPct(token.priceChange24hPct)} on ${fmtUsd(token.volume24hUsd)} 24h volume (${fmtUsd(token.currentPrice)} spot).`,
        citationId: "CG-MARKETS",
      });
    }
  }

  return anomalies.slice(0, 8);
}

function buildSpartaPayloads(matchedMarkets: SpartaMarketItem[]): SpartaMcpPayload[] {
  const spartaMcpUrl =
    process.env.SPARTA_MCP_URL?.trim() || "https://sparta.kierkegaard.space/api/mcp";
  const topMarket = matchedMarkets[0];
  const marketId = topMarket?.id ?? "will-england-to-host-nations-league-finals-i-340j";
  const yesPrice = topMarket?.yesPrice ?? 0.5;
  const limitPrice = Number(Math.max(0.05, Math.min(0.95, yesPrice)).toFixed(2));

  return [
    {
      tool: "get_market_full_context",
      endpoint: spartaMcpUrl,
      network: "solana-devnet",
      description: `Fetch full live orderbook, odds, and Solana Devnet PM-AMM liquidity for "${topMarket?.question ?? marketId}".`,
      jsonRpcBody: {
        jsonrpc: "2.0",
        id: 101,
        method: "tools/call",
        params: {
          name: "get_market_full_context",
          arguments: {
            marketId,
          },
        },
      },
    },
    {
      tool: "prepare_limit_order",
      endpoint: spartaMcpUrl,
      network: "solana-devnet",
      description: `Prepare an unsigned Solana Devnet limit order payload (non-custodial, ready for wallet signature) on "${topMarket?.question ?? marketId}".`,
      jsonRpcBody: {
        jsonrpc: "2.0",
        id: 102,
        method: "tools/call",
        params: {
          name: "prepare_limit_order",
          arguments: {
            marketId,
            side: "YES",
            limitPrice,
            sizeUsd: 25,
            network: "solana-devnet",
          },
        },
      },
    },
  ];
}

export async function runCatalystAnalysis(input: {
  query?: string;
  tokenId?: string;
  mode?: AgentMode;
}): Promise<CatalystReport> {
  const mode: AgentMode = input.mode ?? "why_moved";
  const query =
    input.query?.trim() ||
    (mode === "pool_scout"
      ? "Scout top Solana DEX pools"
      : mode === "due_diligence"
        ? `Due diligence on ${input.tokenId || "solana"}`
        : "Why did sports fan tokens and Solana move today?");

  const [cgBundle, newsRes, marketsRes] = await Promise.all([
    fetchAllCoinGeckoFeeds(),
    fetchSpartaNews(),
    fetchSpartaSolanaMarkets(),
  ]);

  const citations: DataCitation[] = [
    ...cgBundle.citations,
    newsRes.citation,
    marketsRes.citation,
  ];

  // Determine target token for due diligence mode or explicit tokenId
  let dueDiligence: TokenDueDiligence | null = null;
  let ddTarget = input.tokenId?.trim();
  if (!ddTarget && mode === "due_diligence") {
    const firstMatch = cgBundle.tokens.find(
      (t) =>
        query.toLowerCase().includes(t.symbol.toLowerCase()) ||
        query.toLowerCase().includes(t.name.toLowerCase()) ||
        query.toLowerCase().includes(t.id.toLowerCase())
    );
    ddTarget = firstMatch?.id ?? "solana";
  }

  if (ddTarget) {
    const ddRes = await fetchTokenDueDiligence(normalizeTokenIdentifier(ddTarget));
    dueDiligence = ddRes.value;
    citations.push(ddRes.citation);
  }

  const terms = extractSearchTerms(query, ddTarget);
  const matchedNews = matchNews(newsRes.items, terms);
  const matchedMarkets = matchMarkets(marketsRes.items, terms);
  const anomalies = detectAnomalies(cgBundle.tokens, cgBundle.solanaPools);

  const fanTokens = cgBundle.tokens.filter((t) => t.category === "fan_token");
  const solTokens = cgBundle.tokens.filter((t) => t.category === "solana_ecosystem");

  const sortedFanByMove = [...fanTokens].sort(
    (a, b) => Math.abs(b.priceChange24hPct ?? 0) - Math.abs(a.priceChange24hPct ?? 0)
  );
  const sortedSolByMove = [...solTokens].sort(
    (a, b) => Math.abs(b.priceChange24hPct ?? 0) - Math.abs(a.priceChange24hPct ?? 0)
  );
  const topPoolsByVol = [...cgBundle.solanaPools].sort(
    (a, b) => b.volume24hUsd - a.volume24hUsd
  );

  const findings: CatalystFinding[] = [];
  let headline = "";
  let executiveSummary = "";

  if (mode === "pool_scout") {
    const leadPool = topPoolsByVol[0];
    const totalPoolVol = topPoolsByVol.reduce((acc, p) => acc + p.volume24hUsd, 0);
    const totalPoolLiq = topPoolsByVol.reduce((acc, p) => acc + p.reserveUsd, 0);
    const highTurnoverCount = topPoolsByVol.filter(
      (p) => (p.volumeToLiquidityRatio ?? 0) >= 2.0
    ).length;

    headline = leadPool
      ? `Solana DEX Pool Scout: ${leadPool.name} leads at ${fmtUsd(leadPool.volume24hUsd)} 24h vol`
      : "Solana DEX Pool Scout: Live Onchain Liquidity & Turnover Scan";

    executiveSummary = `Scanned ${topPoolsByVol.length} trending Solana DEX pools via CoinGecko Onchain API [CG-SOLANA-POOLS]. Aggregate 24h volume across top pools is ${fmtUsd(totalPoolVol)} against ${fmtUsd(totalPoolLiq)} reserve liquidity, with ${highTurnoverCount} pool(s) flagging >=2.0x volume-to-liquidity turnover anomalies.`;

    for (const pool of topPoolsByVol.slice(0, 4)) {
      const isAnomalous = (pool.volumeToLiquidityRatio ?? 0) >= 2.0;
      findings.push({
        id: `pool-${pool.poolAddress.slice(0, 8)}`,
        title: `${pool.name} on ${pool.dexName}`,
        severity: isAnomalous ? "anomaly" : "alpha",
        detail: `${pool.baseSymbol}/${pool.quoteSymbol} traded ${fmtUsd(pool.volume24hUsd)} over 24h with ${fmtUsd(pool.reserveUsd)} in pool reserves (${pool.volumeToLiquidityRatio !== null ? `${pool.volumeToLiquidityRatio.toFixed(2)}x` : "N/A"} Vol/Liq). 24h price change: ${fmtPct(pool.priceChange24hPct)}.`,
        metrics: [
          { label: "24h Vol", value: fmtUsd(pool.volume24hUsd), citationId: "CG-SOLANA-POOLS" },
          { label: "Liquidity", value: fmtUsd(pool.reserveUsd), citationId: "CG-SOLANA-POOLS" },
          {
            label: "Vol/Liq",
            value: pool.volumeToLiquidityRatio !== null ? `${pool.volumeToLiquidityRatio.toFixed(2)}x` : "N/A",
            citationId: "CG-SOLANA-POOLS",
          },
          { label: "24h Δ", value: fmtPct(pool.priceChange24hPct), citationId: "CG-SOLANA-POOLS" },
        ],
      });
    }
  } else if (mode === "due_diligence" && dueDiligence) {
    headline = `Token Due Diligence: ${dueDiligence.name} (${dueDiligence.symbol})`;
    executiveSummary = `Verified live CoinGecko metrics for ${dueDiligence.name} (${dueDiligence.symbol}) via ${dueDiligence.kind === "solana_onchain_token" ? "/onchain/networks/solana/tokens" : "/coins/{id}"} [CG-TOKEN-DD]. Spot price is ${fmtUsd(dueDiligence.priceUsd)} with 24h volume of ${fmtUsd(dueDiligence.volume24hUsd)}${dueDiligence.marketCapUsd ? ` and market cap ${fmtUsd(dueDiligence.marketCapUsd)}` : ""}. Cross-referenced against ${matchedNews.length} live SPARTA sports headlines and ${matchedMarkets.length} Solana Devnet markets.`;

    findings.push({
      id: "dd-core",
      title: `${dueDiligence.name} (${dueDiligence.symbol}) Core Valuation & Liquidity`,
      severity: "alpha",
      detail:
        dueDiligence.descriptionSnippet ||
        `On-chain Solana token ${dueDiligence.solanaAddress ?? dueDiligence.identifier} tracked across ${dueDiligence.topPoolsCount ?? 0} top DEX pools with ${fmtUsd(dueDiligence.totalReserveUsd)} aggregate reserve liquidity.`,
      metrics: [
        { label: "Spot Price", value: fmtUsd(dueDiligence.priceUsd), citationId: "CG-TOKEN-DD" },
        { label: "24h Volume", value: fmtUsd(dueDiligence.volume24hUsd), citationId: "CG-TOKEN-DD" },
        {
          label: dueDiligence.marketCapUsd ? "Market Cap" : "FDV",
          value: fmtUsd(dueDiligence.marketCapUsd ?? dueDiligence.fdvUsd),
          citationId: "CG-TOKEN-DD",
        },
        {
          label: dueDiligence.totalReserveUsd ? "Onchain Liq" : "24h Δ",
          value: dueDiligence.totalReserveUsd
            ? fmtUsd(dueDiligence.totalReserveUsd)
            : fmtPct(dueDiligence.priceChange24hPct),
          citationId: "CG-TOKEN-DD",
        },
      ],
    });

    const relatedPool = topPoolsByVol.find(
      (p) =>
        p.baseSymbol.toUpperCase() === dueDiligence.symbol.toUpperCase() ||
        (dueDiligence.solanaAddress && p.baseTokenAddress === dueDiligence.solanaAddress)
    );
    if (relatedPool) {
      findings.push({
        id: "dd-pool",
        title: `Active Solana DEX Pool: ${relatedPool.name}`,
        severity: (relatedPool.volumeToLiquidityRatio ?? 0) >= 2.0 ? "anomaly" : "info",
        detail: `Matched live Solana DEX pool on ${relatedPool.dexName} with ${fmtUsd(relatedPool.volume24hUsd)} 24h volume and ${fmtUsd(relatedPool.reserveUsd)} liquidity.`,
        metrics: [
          { label: "DEX", value: relatedPool.dexName, citationId: "CG-SOLANA-POOLS" },
          { label: "Pool Vol", value: fmtUsd(relatedPool.volume24hUsd), citationId: "CG-SOLANA-POOLS" },
          { label: "Pool Liq", value: fmtUsd(relatedPool.reserveUsd), citationId: "CG-SOLANA-POOLS" },
        ],
      });
    }
  } else {
    // "why_moved" mode
    const topFan = sortedFanByMove[0];
    const topSol = sortedSolByMove[0];
    const topPool = topPoolsByVol[0];

    headline = topFan
      ? `Catalyst Brief: ${topFan.symbol} (${fmtPct(topFan.priceChange24hPct)}) & ${topSol?.symbol ?? "SOL"} (${fmtPct(topSol?.priceChange24hPct)})`
      : "Why Did It Move? Sports Fan Tokens & Solana Catalyst Synthesis";

    executiveSummary = `Cross-referenced ${cgBundle.tokens.length} CoinGecko market assets [CG-MARKETS] and ${cgBundle.solanaPools.length} trending Solana DEX pools [CG-SOLANA-POOLS] against ${newsRes.items.length} live SPARTA sports headlines [SPARTA-NEWS] and ${marketsRes.items.length} Solana Devnet markets [SPARTA-SOLANA-MCP]. ${
      topFan
        ? `Largest fan-token mover is ${topFan.name} (${topFan.symbol}) at ${fmtUsd(topFan.currentPrice)} (${fmtPct(topFan.priceChange24hPct)} 24h, ${fmtUsd(topFan.volume24hUsd)} vol).`
        : ""
    } ${
      topSol
        ? `Top Solana ecosystem mover is ${topSol.name} (${topSol.symbol}) at ${fmtUsd(topSol.currentPrice)} (${fmtPct(topSol.priceChange24hPct)} 24h).`
        : ""
    }`;

    if (topFan) {
      findings.push({
        id: "why-fan-lead",
        title: `Sports Fan Token Lead Mover: ${topFan.name} (${topFan.symbol})`,
        severity: Math.abs(topFan.priceChange24hPct ?? 0) >= 5 ? "anomaly" : "alpha",
        detail: `${topFan.symbol} moved ${fmtPct(topFan.priceChange24hPct)} over 24h to ${fmtUsd(topFan.currentPrice)} on ${fmtUsd(topFan.volume24hUsd)} volume (MCap ${fmtUsd(topFan.marketCapUsd)}). Matched ${matchedNews.length} live sports catalyst headline(s) from SPARTA's 5-network news feed.`,
        metrics: [
          { label: "Spot", value: fmtUsd(topFan.currentPrice), citationId: "CG-MARKETS" },
          { label: "24h Δ", value: fmtPct(topFan.priceChange24hPct), citationId: "CG-MARKETS" },
          { label: "24h Vol", value: fmtUsd(topFan.volume24hUsd), citationId: "CG-MARKETS" },
          { label: "MCap", value: fmtUsd(topFan.marketCapUsd), citationId: "CG-MARKETS" },
        ],
      });
    }

    if (topSol) {
      findings.push({
        id: "why-sol-lead",
        title: `Solana Ecosystem Signal: ${topSol.name} (${topSol.symbol})`,
        severity: Math.abs(topSol.priceChange24hPct ?? 0) >= 5 ? "anomaly" : "alpha",
        detail: `${topSol.symbol} is trading at ${fmtUsd(topSol.currentPrice)} (${fmtPct(topSol.priceChange24hPct)} 24h) with ${fmtUsd(topSol.volume24hUsd)} 24h spot volume across global venues.`,
        metrics: [
          { label: "Spot", value: fmtUsd(topSol.currentPrice), citationId: "CG-MARKETS" },
          { label: "24h Δ", value: fmtPct(topSol.priceChange24hPct), citationId: "CG-MARKETS" },
          { label: "24h Vol", value: fmtUsd(topSol.volume24hUsd), citationId: "CG-MARKETS" },
        ],
      });
    }

    if (topPool) {
      findings.push({
        id: "why-dex-flow",
        title: `On-Chain Solana DEX Flow: ${topPool.name}`,
        severity: (topPool.volumeToLiquidityRatio ?? 0) >= 2.0 ? "anomaly" : "info",
        detail: `Top trending Solana pool ${topPool.name} (${topPool.dexName}) recorded ${fmtUsd(topPool.volume24hUsd)} in 24h DEX volume against ${fmtUsd(topPool.reserveUsd)} liquidity (${topPool.volumeToLiquidityRatio !== null ? `${topPool.volumeToLiquidityRatio.toFixed(2)}x` : "N/A"} Vol/Liq).`,
        metrics: [
          { label: "DEX Vol", value: fmtUsd(topPool.volume24hUsd), citationId: "CG-SOLANA-POOLS" },
          { label: "Reserve", value: fmtUsd(topPool.reserveUsd), citationId: "CG-SOLANA-POOLS" },
          {
            label: "Vol/Liq",
            value: topPool.volumeToLiquidityRatio !== null ? `${topPool.volumeToLiquidityRatio.toFixed(2)}x` : "N/A",
            citationId: "CG-SOLANA-POOLS",
          },
        ],
      });
    }

    const topTrend = cgBundle.trending.coins[0];
    if (topTrend) {
      findings.push({
        id: "why-cg-trending",
        title: `Global CoinGecko Search Momentum: ${topTrend.name} (${topTrend.symbol})`,
        severity: "info",
        detail: `CoinGecko global trending search is led by ${topTrend.name} (${topTrend.symbol})${topTrend.marketCapRank ? ` (Rank #${topTrend.marketCapRank})` : ""}, 24h change ${fmtPct(topTrend.priceChange24hPct)}.`,
        metrics: [
          { label: "Trending #1", value: topTrend.symbol, citationId: "CG-TRENDING" },
          { label: "24h Δ", value: fmtPct(topTrend.priceChange24hPct), citationId: "CG-TRENDING" },
        ],
      });
    }
  }

  return {
    mode,
    query,
    generatedAt: new Date().toISOString(),
    attribution: "Data by CoinGecko API",
    headline,
    executiveSummary,
    findings,
    anomalies,
    matchedNews,
    matchedMarkets,
    dueDiligence,
    executionPayloads: buildSpartaPayloads(matchedMarkets),
    citations,
  };
}
