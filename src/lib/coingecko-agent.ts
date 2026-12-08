import "server-only";

export interface DataCitation {
  id: string;
  source: "CoinGecko API" | "SPARTA Sports News" | "SPARTA Solana MCP";
  endpoint: string;
  fetchedAt: string;
  tier?: "pro" | "demo" | "public" | "geckoterminal-onchain";
  cached: boolean;
  attribution: string;
}

export interface MarketToken {
  id: string;
  symbol: string;
  name: string;
  image: string;
  category: "fan_token" | "solana_ecosystem";
  currentPrice: number;
  priceChange24hPct: number | null;
  volume24hUsd: number;
  marketCapUsd: number;
  high24h: number | null;
  low24h: number | null;
  sparkline7d: number[];
  volumeToMcapRatio: number | null;
  lastUpdated: string;
}

export interface SolanaDexPool {
  poolAddress: string;
  name: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseTokenAddress: string | null;
  dexName: string;
  priceUsd: number | null;
  priceChange24hPct: number | null;
  volume24hUsd: number;
  reserveUsd: number;
  txCount24h: number | null;
  volumeToLiquidityRatio: number | null;
  poolCreatedAt: string | null;
}

export interface TrendingCoinItem {
  id: string;
  name: string;
  symbol: string;
  marketCapRank: number | null;
  priceUsd: number | null;
  priceChange24hPct: number | null;
  thumb: string;
}

export interface TrendingSearchData {
  coins: TrendingCoinItem[];
  categories: Array<{ id: number; name: string; marketCap1hChange: number | null }>;
}

export interface TokenDueDiligence {
  kind: "solana_onchain_token" | "coingecko_coin";
  identifier: string;
  name: string;
  symbol: string;
  priceUsd: number | null;
  priceChange24hPct: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  totalReserveUsd: number | null;
  coingeckoRank: number | null;
  categories: string[];
  homepage: string | null;
  descriptionSnippet: string | null;
  solanaAddress: string | null;
  topPoolsCount: number | null;
}

export interface CoinGeckoFeedBundle {
  tokens: MarketToken[];
  solanaPools: SolanaDexPool[];
  trending: TrendingSearchData;
  citations: DataCitation[];
  fetchedAt: string;
  attribution: "Data by CoinGecko API";
}

export const TRACKED_FAN_TOKEN_IDS = [
  "chiliz",
  "paris-saint-germain-fan-token",
  "fc-barcelona-fan-token",
  "manchester-city-fan-token",
  "ac-milan-fan-token",
  "inter-milan-fan-token",
  "juventus-fan-token",
] as const;

export const TRACKED_SOLANA_ECOSYSTEM_IDS = [
  "solana",
  "jupiter-exchange-solana",
  "raydium",
  "bonk",
] as const;

const FAN_TOKEN_SET = new Set<string>(TRACKED_FAN_TOKEN_IDS);

const CACHE_TTL_MS = 45_000;

interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  citation: DataCitation;
  refreshing?: Promise<void>;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();

function getCoinGeckoConfig() {
  const apiKey = process.env.COINGECKO_API_KEY?.trim() || "";
  const isPlaceholder =
    !apiKey || apiKey === "your_coingecko_api_key_here" || apiKey.startsWith("your_");
  const effectiveKey = isPlaceholder ? "" : apiKey;
  const isPro =
    effectiveKey.length > 0 &&
    (process.env.COINGECKO_API_TIER?.toLowerCase() === "pro" ||
      effectiveKey.startsWith("CG-Pro-") ||
      effectiveKey.startsWith("pro_"));

  const baseUrl = isPro
    ? "https://pro-api.coingecko.com/api/v3"
    : "https://api.coingecko.com/api/v3";

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "SPARTA-Alpha-Agent/1.0",
  };

  if (effectiveKey) {
    headers[isPro ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = effectiveKey;
  }

  const tier: DataCitation["tier"] = isPro
    ? "pro"
    : effectiveKey
      ? "demo"
      : "public";

  return { baseUrl, headers, tier, hasKey: Boolean(effectiveKey) };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 10_000
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function cachedSWR<T>(
  cacheKey: string,
  fetcher: () => Promise<{ value: T; citation: DataCitation }>
): Promise<{ value: T; citation: DataCitation }> {
  const now = Date.now();
  const existing = memoryCache.get(cacheKey) as CacheEntry<T> | undefined;

  if (existing) {
    const age = now - existing.fetchedAt;
    if (age < CACHE_TTL_MS) {
      return {
        value: existing.value,
        citation: { ...existing.citation, cached: true },
      };
    }

    // Stale-while-revalidate: trigger background refresh and serve stale immediately if under 5m
    if (age < CACHE_TTL_MS * 6) {
      if (!existing.refreshing) {
        existing.refreshing = fetcher()
          .then((fresh) => {
            memoryCache.set(cacheKey, {
              value: fresh.value,
              fetchedAt: Date.now(),
              citation: fresh.citation,
            });
          })
          .catch(() => {
            // Keep stale value on transient upstream failure
          })
          .finally(() => {
            const cur = memoryCache.get(cacheKey);
            if (cur) cur.refreshing = undefined;
          });
      }
      return {
        value: existing.value,
        citation: { ...existing.citation, cached: true },
      };
    }
  }

  const fresh = await fetcher();
  memoryCache.set(cacheKey, {
    value: fresh.value,
    fetchedAt: Date.now(),
    citation: fresh.citation,
  });
  return fresh;
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export async function fetchSportsAndSolanaMarkets(): Promise<{
  value: MarketToken[];
  citation: DataCitation;
}> {
  const ids = [...TRACKED_FAN_TOKEN_IDS, ...TRACKED_SOLANA_ECOSYSTEM_IDS].join(",");
  const endpointPath = `/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&sparkline=true&price_change_percentage=24h`;

  return cachedSWR("cg:markets", async () => {
    const { baseUrl, headers, tier } = getCoinGeckoConfig();
    const fetchedAt = new Date().toISOString();
    const res = await fetchJsonWithTimeout<Array<Record<string, unknown>>>(
      `${baseUrl}${endpointPath}`,
      headers
    );

    const rows = Array.isArray(res.data) ? res.data : [];
    const tokens: MarketToken[] = rows.map((row) => {
      const id = String(row.id ?? "");
      const currentPrice = toNumber(row.current_price) ?? 0;
      const volume24hUsd = toNumber(row.total_volume) ?? 0;
      const marketCapUsd = toNumber(row.market_cap) ?? 0;
      const sparklineObj = row.sparkline_in_7d as { price?: unknown[] } | undefined;
      const sparkline7d = Array.isArray(sparklineObj?.price)
        ? sparklineObj.price
            .map((p) => toNumber(p))
            .filter((n): n is number => n !== null)
        : [];

      return {
        id,
        symbol: String(row.symbol ?? "").toUpperCase(),
        name: String(row.name ?? id),
        image: String(row.image ?? ""),
        category: FAN_TOKEN_SET.has(id) ? "fan_token" : "solana_ecosystem",
        currentPrice,
        priceChange24hPct: toNumber(row.price_change_percentage_24h),
        volume24hUsd,
        marketCapUsd,
        high24h: toNumber(row.high_24h),
        low24h: toNumber(row.low_24h),
        sparkline7d,
        volumeToMcapRatio:
          marketCapUsd > 0 ? Number((volume24hUsd / marketCapUsd).toFixed(4)) : null,
        lastUpdated: String(row.last_updated ?? fetchedAt),
      };
    });

    return {
      value: tokens,
      citation: {
        id: "CG-MARKETS",
        source: "CoinGecko API",
        endpoint: "/coins/markets",
        fetchedAt,
        tier,
        cached: false,
        attribution: "Data by CoinGecko API",
      },
    };
  });
}

interface OnchainPoolRaw {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string;
    price_change_percentage?: { h24?: string };
    volume_usd?: { h24?: string };
    reserve_in_usd?: string;
    transactions?: { h24?: { buys?: number; sells?: number } };
    pool_created_at?: string;
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
  };
}

function parseOnchainPools(rawList: OnchainPoolRaw[]): SolanaDexPool[] {
  return rawList.slice(0, 15).map((item) => {
    const attrs = item.attributes ?? {};
    const name = String(attrs.name ?? "Unknown Pool");
    const [rawBase, rawQuote] = name.split("/").map((s) => s.trim());
    const baseSymbol = rawBase || "TOKEN";
    const quoteSymbol = (rawQuote || "SOL").split(" ")[0];

    const volume24hUsd = toNumber(attrs.volume_usd?.h24) ?? 0;
    const reserveUsd = toNumber(attrs.reserve_in_usd) ?? 0;
    const buys = toNumber(attrs.transactions?.h24?.buys) ?? 0;
    const sells = toNumber(attrs.transactions?.h24?.sells) ?? 0;
    const txCount24h = buys + sells > 0 ? buys + sells : null;

    const rawBaseId = item.relationships?.base_token?.data?.id ?? "";
    const baseTokenAddress = rawBaseId.includes("_")
      ? rawBaseId.split("_").slice(1).join("_")
      : rawBaseId || null;

    const dexId = item.relationships?.dex?.data?.id ?? "solana-dex";
    const poolAddress =
      attrs.address ||
      (item.id?.includes("_") ? item.id.split("_").slice(1).join("_") : item.id ?? "");

    return {
      poolAddress,
      name,
      baseSymbol,
      quoteSymbol,
      baseTokenAddress,
      dexName: dexId,
      priceUsd: toNumber(attrs.base_token_price_usd),
      priceChange24hPct: toNumber(attrs.price_change_percentage?.h24),
      volume24hUsd,
      reserveUsd,
      txCount24h,
      volumeToLiquidityRatio:
        reserveUsd > 0 ? Number((volume24hUsd / reserveUsd).toFixed(2)) : null,
      poolCreatedAt: attrs.pool_created_at ?? null,
    };
  });
}

export async function fetchSolanaTrendingPools(): Promise<{
  value: SolanaDexPool[];
  citation: DataCitation;
}> {
  const endpointPath = "/onchain/networks/solana/trending_pools";

  return cachedSWR("cg:solana-trending-pools", async () => {
    const { baseUrl, headers, tier, hasKey } = getCoinGeckoConfig();
    const fetchedAt = new Date().toISOString();

    // Primary: CoinGecko Onchain API (when key is configured or supported)
    if (hasKey) {
      const res = await fetchJsonWithTimeout<{ data?: OnchainPoolRaw[] }>(
        `${baseUrl}${endpointPath}`,
        headers
      );
      if (res.ok && Array.isArray(res.data?.data) && res.data.data.length > 0) {
        return {
          value: parseOnchainPools(res.data.data),
          citation: {
            id: "CG-SOLANA-POOLS",
            source: "CoinGecko API",
            endpoint: endpointPath,
            fetchedAt,
            tier,
            cached: false,
            attribution: "Data by CoinGecko API",
          },
        };
      }
    }

    // Fallback: CoinGecko GeckoTerminal public onchain endpoint (same underlying CoinGecko onchain dataset)
    const gtRes = await fetchJsonWithTimeout<{ data?: OnchainPoolRaw[] }>(
      "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools",
      {
        Accept: "application/json;version=20230302",
        "User-Agent": "SPARTA-Alpha-Agent/1.0",
      }
    );

    const pools = Array.isArray(gtRes.data?.data)
      ? parseOnchainPools(gtRes.data.data)
      : [];

    return {
      value: pools,
      citation: {
        id: "CG-SOLANA-POOLS",
        source: "CoinGecko API",
        endpoint: endpointPath,
        fetchedAt,
        tier: hasKey ? tier : "geckoterminal-onchain",
        cached: false,
        attribution: "Data by CoinGecko API",
      },
    };
  });
}

export async function fetchTrendingSearch(): Promise<{
  value: TrendingSearchData;
  citation: DataCitation;
}> {
  const endpointPath = "/search/trending";

  return cachedSWR("cg:search-trending", async () => {
    const { baseUrl, headers, tier } = getCoinGeckoConfig();
    const fetchedAt = new Date().toISOString();
    const res = await fetchJsonWithTimeout<{
      coins?: Array<{ item?: Record<string, unknown> }>;
      categories?: Array<Record<string, unknown>>;
    }>(`${baseUrl}${endpointPath}`, headers);

    const coins: TrendingCoinItem[] = (res.data?.coins ?? []).slice(0, 10).map((entry) => {
      const item = entry.item ?? {};
      const itemData = (item.data as Record<string, unknown> | undefined) ?? {};
      const pctMap =
        (itemData.price_change_percentage_24h as Record<string, unknown> | undefined) ?? {};
      return {
        id: String(item.id ?? ""),
        name: String(item.name ?? ""),
        symbol: String(item.symbol ?? "").toUpperCase(),
        marketCapRank: toNumber(item.market_cap_rank),
        priceUsd: toNumber(itemData.price),
        priceChange24hPct: toNumber(pctMap.usd),
        thumb: String(item.thumb ?? ""),
      };
    });

    const categories = (res.data?.categories ?? []).slice(0, 6).map((cat) => ({
      id: toNumber(cat.id) ?? 0,
      name: String(cat.name ?? ""),
      marketCap1hChange: toNumber(cat.market_cap_1h_change),
    }));

    return {
      value: { coins, categories },
      citation: {
        id: "CG-TRENDING",
        source: "CoinGecko API",
        endpoint: endpointPath,
        fetchedAt,
        tier,
        cached: false,
        attribution: "Data by CoinGecko API",
      },
    };
  });
}

const SOLANA_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const SYMBOL_TO_COINGECKO_ID: Record<string, string> = {
  SOL: "solana",
  JUP: "jupiter-exchange-solana",
  RAY: "raydium",
  BONK: "bonk",
  CHZ: "chiliz",
  PSG: "paris-saint-germain-fan-token",
  BAR: "fc-barcelona-fan-token",
  CITY: "manchester-city-fan-token",
  ACM: "ac-milan-fan-token",
  INTER: "inter-milan-fan-token",
  JUV: "juventus-fan-token",
  BTC: "bitcoin",
  ETH: "ethereum",
};

export function normalizeTokenIdentifier(raw: string): string {
  const trimmed = raw.trim();
  if (SOLANA_ADDRESS_RE.test(trimmed)) return trimmed;
  const upper = trimmed.toUpperCase();
  if (SYMBOL_TO_COINGECKO_ID[upper]) return SYMBOL_TO_COINGECKO_ID[upper];
  return trimmed.toLowerCase();
}

export async function fetchTokenDueDiligence(
  rawIdentifier: string
): Promise<{ value: TokenDueDiligence | null; citation: DataCitation }> {
  const identifier = normalizeTokenIdentifier(rawIdentifier);
  const isSolanaAddress = SOLANA_ADDRESS_RE.test(identifier);

  if (isSolanaAddress) {
    const endpointPath = `/onchain/networks/solana/tokens/${identifier}`;
    return cachedSWR(`cg:dd:sol:${identifier}`, async () => {
      const { baseUrl, headers, tier, hasKey } = getCoinGeckoConfig();
      const fetchedAt = new Date().toISOString();

      let payload: Record<string, unknown> | null = null;
      let usedTier: DataCitation["tier"] = tier;

      if (hasKey) {
        const res = await fetchJsonWithTimeout<{ data?: Record<string, unknown> }>(
          `${baseUrl}${endpointPath}`,
          headers
        );
        if (res.ok && res.data?.data) {
          payload = res.data.data;
        }
      }

      if (!payload) {
        const gtRes = await fetchJsonWithTimeout<{ data?: Record<string, unknown> }>(
          `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${identifier}`,
          {
            Accept: "application/json;version=20230302",
            "User-Agent": "SPARTA-Alpha-Agent/1.0",
          }
        );
        if (gtRes.ok && gtRes.data?.data) {
          payload = gtRes.data.data;
          usedTier = hasKey ? tier : "geckoterminal-onchain";
        }
      }

      if (!payload) {
        return {
          value: null,
          citation: {
            id: "CG-TOKEN-DD",
            source: "CoinGecko API",
            endpoint: endpointPath,
            fetchedAt,
            tier: usedTier,
            cached: false,
            attribution: "Data by CoinGecko API",
          },
        };
      }

      const attrs = (payload.attributes as Record<string, unknown> | undefined) ?? {};
      const volumeUsd = (attrs.volume_usd as Record<string, unknown> | undefined) ?? {};
      const rels = (payload.relationships as Record<string, unknown> | undefined) ?? {};
      const topPools = (rels.top_pools as { data?: unknown[] } | undefined)?.data;

      return {
        value: {
          kind: "solana_onchain_token",
          identifier,
          name: String(attrs.name ?? identifier),
          symbol: String(attrs.symbol ?? "").toUpperCase(),
          priceUsd: toNumber(attrs.price_usd),
          priceChange24hPct: null,
          volume24hUsd: toNumber(volumeUsd.h24),
          marketCapUsd: toNumber(attrs.market_cap_usd),
          fdvUsd: toNumber(attrs.fdv_usd),
          totalReserveUsd: toNumber(attrs.total_reserve_in_usd),
          coingeckoRank: null,
          categories: ["Solana Onchain Token"],
          homepage: null,
          descriptionSnippet: null,
          solanaAddress: identifier,
          topPoolsCount: Array.isArray(topPools) ? topPools.length : null,
        },
        citation: {
          id: "CG-TOKEN-DD",
          source: "CoinGecko API",
          endpoint: endpointPath,
          fetchedAt,
          tier: usedTier,
          cached: false,
          attribution: "Data by CoinGecko API",
        },
      };
    });
  }

  const endpointPath = `/coins/${encodeURIComponent(identifier)}`;
  return cachedSWR(`cg:dd:coin:${identifier}`, async () => {
    const { baseUrl, headers, tier } = getCoinGeckoConfig();
    const fetchedAt = new Date().toISOString();
    const res = await fetchJsonWithTimeout<Record<string, unknown>>(
      `${baseUrl}${endpointPath}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`,
      headers
    );

    if (!res.ok || !res.data) {
      return {
        value: null,
        citation: {
          id: "CG-TOKEN-DD",
          source: "CoinGecko API",
          endpoint: endpointPath,
          fetchedAt,
          tier,
          cached: false,
          attribution: "Data by CoinGecko API",
        },
      };
    }

    const d = res.data;
    const marketData = (d.market_data as Record<string, unknown> | undefined) ?? {};
    const curPrice = (marketData.current_price as Record<string, unknown> | undefined) ?? {};
    const totalVol = (marketData.total_volume as Record<string, unknown> | undefined) ?? {};
    const mcap = (marketData.market_cap as Record<string, unknown> | undefined) ?? {};
    const fdv = (marketData.fully_diluted_valuation as Record<string, unknown> | undefined) ?? {};
    const links = (d.links as { homepage?: string[] } | undefined) ?? {};
    const desc = (d.description as { en?: string } | undefined)?.en ?? "";
    const cleanDesc = desc.replace(/<[^>]+>/g, "").trim().slice(0, 280);
    const platforms = (d.platforms as Record<string, string> | undefined) ?? {};

    return {
      value: {
        kind: "coingecko_coin",
        identifier: String(d.id ?? identifier),
        name: String(d.name ?? identifier),
        symbol: String(d.symbol ?? "").toUpperCase(),
        priceUsd: toNumber(curPrice.usd),
        priceChange24hPct: toNumber(marketData.price_change_percentage_24h),
        volume24hUsd: toNumber(totalVol.usd),
        marketCapUsd: toNumber(mcap.usd),
        fdvUsd: toNumber(fdv.usd),
        totalReserveUsd: null,
        coingeckoRank: toNumber(d.market_cap_rank),
        categories: Array.isArray(d.categories)
          ? d.categories.map(String).filter(Boolean).slice(0, 5)
          : [],
        homepage: links.homepage?.[0] || null,
        descriptionSnippet: cleanDesc || null,
        solanaAddress: platforms.solana || null,
        topPoolsCount: null,
      },
      citation: {
        id: "CG-TOKEN-DD",
        source: "CoinGecko API",
        endpoint: endpointPath,
        fetchedAt,
        tier,
        cached: false,
        attribution: "Data by CoinGecko API",
      },
    };
  });
}

export async function fetchAllCoinGeckoFeeds(): Promise<CoinGeckoFeedBundle> {
  const [marketsRes, poolsRes, trendingRes] = await Promise.all([
    fetchSportsAndSolanaMarkets(),
    fetchSolanaTrendingPools(),
    fetchTrendingSearch(),
  ]);

  return {
    tokens: marketsRes.value,
    solanaPools: poolsRes.value,
    trending: trendingRes.value,
    citations: [marketsRes.citation, poolsRes.citation, trendingRes.citation],
    fetchedAt: new Date().toISOString(),
    attribution: "Data by CoinGecko API",
  };
}
