"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Flame,
  Layers,
  Newspaper,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type AgentMode = "why_moved" | "pool_scout" | "due_diligence";

interface DataCitation {
  id: string;
  source: string;
  endpoint: string;
  fetchedAt: string;
  tier?: string;
  cached: boolean;
  attribution: string;
}

interface MarketToken {
  id: string;
  symbol: string;
  name: string;
  image: string;
  category: "fan_token" | "solana_ecosystem";
  currentPrice: number;
  priceChange24hPct: number | null;
  volume24hUsd: number;
  marketCapUsd: number;
  sparkline7d: number[];
  volumeToMcapRatio: number | null;
  lastUpdated: string;
}

interface SolanaDexPool {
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
}

interface TrendingCoinItem {
  id: string;
  name: string;
  symbol: string;
  marketCapRank: number | null;
  priceUsd: number | null;
  priceChange24hPct: number | null;
  thumb: string;
}

interface FeedResponse {
  tokens: MarketToken[];
  solanaPools: SolanaDexPool[];
  trending: {
    coins: TrendingCoinItem[];
    categories: Array<{ id: number; name: string; marketCap1hChange: number | null }>;
  };
  citations: DataCitation[];
  fetchedAt: string;
  attribution: string;
}

interface CitedMetric {
  label: string;
  value: string;
  citationId: string;
}

interface CatalystFinding {
  id: string;
  title: string;
  severity: "alpha" | "anomaly" | "info";
  detail: string;
  metrics: CitedMetric[];
}

interface AnomalyFlag {
  entity: string;
  kind: string;
  ratioOrChange: string;
  reason: string;
  citationId: string;
}

interface SpartaNewsItem {
  id: string;
  sport: string;
  source: string;
  headline: string;
  description: string;
  publishedAt: string;
  url: string;
}

interface SpartaMarketItem {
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

interface SpartaMcpPayload {
  tool: "get_market_full_context" | "prepare_limit_order";
  endpoint: string;
  network: string;
  description: string;
  jsonRpcBody: Record<string, unknown>;
}

interface CatalystReport {
  mode: AgentMode;
  query: string;
  generatedAt: string;
  attribution: string;
  headline: string;
  executiveSummary: string;
  findings: CatalystFinding[];
  anomalies: AnomalyFlag[];
  matchedNews: SpartaNewsItem[];
  matchedMarkets: SpartaMarketItem[];
  executionPayloads: SpartaMcpPayload[];
  citations: DataCitation[];
}

const QUICK_PROMPTS: Array<{ label: string; query: string; mode: AgentMode; tokenId?: string }> = [
  {
    label: "Scout top Solana DEX pools",
    query: "Scout top Solana DEX pools and flag anomalous Vol/Liq ratios",
    mode: "pool_scout",
  },
  {
    label: "Why did sports fan tokens move today?",
    query: "Why did sports fan tokens move today?",
    mode: "why_moved",
  },
  {
    label: "Check SOL/JUP liquidity & catalysts",
    query: "Check SOL and JUP liquidity, onchain pools, and Solana catalysts",
    mode: "due_diligence",
    tokenId: "jupiter-exchange-solana",
  },
];

function fmtUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  if (abs >= 1) return `$${value.toFixed(2)}`;
  if (abs >= 0.0001) return `$${value.toFixed(5)}`;
  return `$${value.toExponential(2)}`;
}

function fmtPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function Sparkline({ data, positive }: { data: number[]; positive: boolean }) {
  if (!data || data.length < 2) {
    return <div className="h-7 w-20 rounded bg-slate-800/40" />;
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 88;
  const height = 28;
  const step = Math.max(1, Math.floor(data.length / 28));
  const sampled = data.filter((_, i) => i % step === 0);

  const points = sampled
    .map((v, idx) => {
      const x = (idx / Math.max(1, sampled.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={width} height={height} className="overflow-visible">
      <polyline
        fill="none"
        stroke={positive ? "#10B981" : "#F43F5E"}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function CoinGeckoBadge({ compact = false }: { compact?: boolean }) {
  return (
    <a
      href="https://www.coingecko.com/en/api"
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 transition hover:border-emerald-400/60 hover:bg-emerald-500/20"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      <span>{compact ? "CoinGecko API" : "Data by CoinGecko API"}</span>
      <ExternalLink className="h-3 w-3 opacity-75" />
    </a>
  );
}

export function AlphaAgentConsole() {
  const [mode, setMode] = useState<AgentMode>("why_moved");
  const [query, setQuery] = useState("Why did sports fan tokens move today?");
  const [tokenFilter, setTokenFilter] = useState<"all" | "fan_token" | "solana_ecosystem">("all");
  const [citationsOpen, setCitationsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [origin, setOrigin] = useState("http://localhost:3000");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const feedQuery = useQuery<FeedResponse>({
    queryKey: ["coingecko-feed"],
    queryFn: async () => {
      const res = await fetch("/api/market-feed");
      if (!res.ok) throw new Error("Failed to load live CoinGecko feed");
      return res.json();
    },
    refetchInterval: 45_000,
  });

  const analyzeMutation = useMutation<
    CatalystReport,
    Error,
    { query: string; mode: AgentMode; tokenId?: string }
  >({
    mutationFn: async (payload) => {
      const res = await fetch("/api/agent/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Agent synthesis failed");
      return res.json();
    },
  });

  // Auto-run initial synthesis once on mount so user immediately sees grounded output
  useEffect(() => {
    analyzeMutation.mutate({
      query: "Why did sports fan tokens move today?",
      mode: "why_moved",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allCitations = useMemo(() => {
    const map = new Map<string, DataCitation>();
    for (const c of feedQuery.data?.citations ?? []) map.set(c.id, c);
    for (const c of analyzeMutation.data?.citations ?? []) map.set(c.id, c);
    return Array.from(map.values());
  }, [feedQuery.data, analyzeMutation.data]);

  const filteredTokens = useMemo(() => {
    const list = feedQuery.data?.tokens ?? [];
    if (tokenFilter === "all") return list;
    return list.filter((t) => t.category === tokenFilter);
  }, [feedQuery.data, tokenFilter]);

  const mcpConfigJson = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            "sparta-alpha-agent": {
              url: `${origin}/api/mcp`,
              transport: "http",
            },
          },
        },
        null,
        2
      ),
    [origin]
  );

  function copyText(id: string, text: string) {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  function handleRunSubmit(e: React.FormEvent) {
    e.preventDefault();
    analyzeMutation.mutate({ query, mode });
  }

  function handleInspectToken(tokenId: string, displayName: string) {
    setMode("due_diligence");
    const q = `Due diligence on ${displayName} (${tokenId})`;
    setQuery(q);
    analyzeMutation.mutate({ query: q, mode: "due_diligence", tokenId });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const report = analyzeMutation.data;

  return (
    <div className="min-h-screen bg-[#07090F] text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#1B2436] bg-[#07090F]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-white">
                  SPARTA Alpha Agent
                </h1>
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  Solana + CoinGecko
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Autonomous &ldquo;Why Did It Move?&rdquo; Sports &amp; Solana On-Chain Catalyst Agent
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <CoinGeckoBadge />
            <button
              type="button"
              onClick={() => setCitationsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B2436] bg-[#0D111C] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-[#131928]"
            >
              <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
              <span>Citations ({allCitations.length})</span>
            </button>
            <button
              type="button"
              onClick={() => feedQuery.refetch()}
              disabled={feedQuery.isFetching}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B2436] bg-[#0D111C] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-[#131928] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-emerald-400 ${feedQuery.isFetching ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Agent Prompt Bar */}
        <section className="rounded-2xl border border-[#1B2436] bg-[#0D111C] p-5 shadow-xl shadow-black/30">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "why_moved", label: "Why Did It Move?", icon: Sparkles },
                  { id: "pool_scout", label: "Solana DEX Pool Scout", icon: Layers },
                  { id: "due_diligence", label: "Token Due Diligence", icon: Search },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    mode === id
                      ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border border-transparent bg-[#07090F] text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-500">
              100% Grounded Synthesis &bull; Zero Hallucinated Numbers &bull; Server-Side CoinGecko Keys
            </span>
          </div>

          <form onSubmit={handleRunSubmit} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Terminal className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask why a fan token or Solana DEX pool moved, or enter a Solana mint address..."
                className="w-full rounded-xl border border-[#1B2436] bg-[#07090F] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-500/50"
              />
            </div>
            <button
              type="submit"
              disabled={analyzeMutation.isPending}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {analyzeMutation.isPending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Synthesizing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Run Agent</span>
                </>
              )}
            </button>
          </form>

          {/* 1-Click Quick Runs */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Quick runs:
            </span>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                onClick={() => {
                  setMode(qp.mode);
                  setQuery(qp.query);
                  analyzeMutation.mutate({
                    query: qp.query,
                    mode: qp.mode,
                    tokenId: qp.tokenId,
                  });
                }}
                className="rounded-full border border-[#1B2436] bg-[#07090F] px-3 py-1 text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
              >
                {qp.label}
              </button>
            ))}
          </div>
        </section>

        {/* Grounded Catalyst Report */}
        {report && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 8 cols: Synthesis + Findings + Anomalies */}
            <div className="space-y-4 rounded-2xl border border-[#1B2436] bg-[#0D111C] p-5 lg:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1B2436] pb-4">
                <div>
                  <div className="mb-1 flex items-center gap-2">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      {report.mode.replace("_", " ")}
                    </span>
                    <span className="text-xs text-slate-500">
                      {new Date(report.generatedAt).toUTCString()}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-white">{report.headline}</h2>
                </div>
                <CoinGeckoBadge compact />
              </div>

              <p className="text-sm leading-relaxed text-slate-300">
                {report.executiveSummary}
              </p>

              {/* Findings Cards */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {report.findings.map((finding) => (
                  <div
                    key={finding.id}
                    className="rounded-xl border border-[#1B2436] bg-[#07090F] p-4"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white">{finding.title}</h3>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          finding.severity === "anomaly"
                            ? "bg-amber-500/15 text-amber-300"
                            : finding.severity === "alpha"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-cyan-500/15 text-cyan-300"
                        }`}
                      >
                        {finding.severity}
                      </span>
                    </div>
                    <p className="mb-3 text-xs leading-relaxed text-slate-400">
                      {finding.detail}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {finding.metrics.map((m, idx) => (
                        <button
                          key={`${finding.id}-${idx}`}
                          type="button"
                          onClick={() => setCitationsOpen(true)}
                          className="rounded-lg border border-[#1B2436] bg-[#0D111C] px-2.5 py-1 text-left transition hover:border-emerald-500/40"
                          title={`Cited from ${m.citationId}`}
                        >
                          <div className="text-[10px] text-slate-500">
                            {m.label}{" "}
                            <span className="text-emerald-400/80">[{m.citationId}]</span>
                          </div>
                          <div className="text-xs font-semibold text-slate-100">{m.value}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Anomaly Flags */}
              {report.anomalies.length > 0 && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4">
                  <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <ShieldAlert className="h-4 w-4" />
                    <span>Detected Liquidity &amp; Volatility Anomalies ({report.anomalies.length})</span>
                  </div>
                  <div className="space-y-2">
                    {report.anomalies.slice(0, 4).map((a, idx) => (
                      <div
                        key={idx}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#07090F]/80 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">{a.entity}</span>
                          <span className="mx-2 text-amber-300">{a.ratioOrChange}</span>
                          <span className="text-slate-400">{a.reason}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCitationsOpen(true)}
                          className="text-[10px] font-mono text-emerald-400 hover:underline"
                        >
                          [{a.citationId}]
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right 4 cols: SPARTA News + Solana Devnet MCP Execution Payloads */}
            <div className="space-y-4 lg:col-span-4">
              {/* Matched Sports Catalysts */}
              <div className="rounded-2xl border border-[#1B2436] bg-[#0D111C] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                    <Newspaper className="h-4 w-4" />
                    <span>Live SPARTA Sports Catalysts</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">[SPARTA-NEWS]</span>
                </div>
                <div className="space-y-2.5">
                  {report.matchedNews.slice(0, 4).map((item) => (
                    <a
                      key={item.id}
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-xl border border-[#1B2436] bg-[#07090F] p-3 transition hover:border-cyan-500/40"
                    >
                      <div className="mb-1 flex items-center justify-between text-[10px] text-slate-500">
                        <span>
                          {item.source} &bull; {item.sport}
                        </span>
                        <ArrowUpRight className="h-3 w-3 text-slate-400" />
                      </div>
                      <div className="text-xs font-medium leading-snug text-slate-200">
                        {item.headline}
                      </div>
                    </a>
                  ))}
                  {report.matchedNews.length === 0 && (
                    <p className="text-xs text-slate-500">No live headlines matched.</p>
                  )}
                </div>
              </div>

              {/* Ready-to-Execute SPARTA Solana Devnet MCP Payloads */}
              <div className="rounded-2xl border border-[#1B2436] bg-[#0D111C] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    <Terminal className="h-4 w-4" />
                    <span>SPARTA Solana Devnet Payloads</span>
                  </div>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                    MCP Ready
                  </span>
                </div>
                <div className="space-y-3">
                  {report.executionPayloads.map((pl) => {
                    const serialized = JSON.stringify(pl.jsonRpcBody, null, 2);
                    return (
                      <div
                        key={pl.tool}
                        className="rounded-xl border border-[#1B2436] bg-[#07090F] p-3"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <code className="text-xs font-semibold text-cyan-300">
                            {pl.tool}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyText(pl.tool, serialized)}
                            className="inline-flex items-center gap-1 rounded border border-[#1B2436] bg-[#0D111C] px-2 py-0.5 text-[10px] text-slate-300 hover:border-slate-500"
                          >
                            {copiedId === pl.tool ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copy JSON</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="mb-2 text-[11px] text-slate-400">{pl.description}</p>
                        <pre className="max-h-32 overflow-auto rounded-lg bg-[#0B0F19] p-2 text-[10px] text-slate-300">
                          {serialized}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Solana On-Chain Trending DEX Pools Table */}
        <section className="rounded-2xl border border-[#1B2436] bg-[#0D111C] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-400" />
                <h2 className="text-base font-semibold text-white">
                  Solana On-Chain Trending DEX Pools
                </h2>
              </div>
              <p className="text-xs text-slate-400">
                Live CoinGecko Onchain DEX telemetry &bull; flags pools with Vol/Liq &ge; 2.0x
              </p>
            </div>
            <CoinGeckoBadge />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#1B2436] text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="pb-2.5 pr-4">Pool</th>
                  <th className="pb-2.5 pr-4">DEX</th>
                  <th className="pb-2.5 pr-4 text-right">Price USD</th>
                  <th className="pb-2.5 pr-4 text-right">24h Δ</th>
                  <th className="pb-2.5 pr-4 text-right">24h Volume</th>
                  <th className="pb-2.5 pr-4 text-right">Reserve Liq</th>
                  <th className="pb-2.5 pr-4 text-right">Vol / Liq</th>
                  <th className="pb-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#151D2E]">
                {(feedQuery.data?.solanaPools ?? []).slice(0, 10).map((pool) => {
                  const isHighTurnover = (pool.volumeToLiquidityRatio ?? 0) >= 2.0;
                  const pct = pool.priceChange24hPct ?? 0;
                  return (
                    <tr
                      key={pool.poolAddress || pool.name}
                      className="transition hover:bg-[#131928]/60"
                    >
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-white">{pool.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {pool.poolAddress
                            ? `${pool.poolAddress.slice(0, 6)}...${pool.poolAddress.slice(-4)}`
                            : "solana"}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded border border-[#1B2436] bg-[#07090F] px-2 py-0.5 text-[11px] text-slate-300">
                          {pool.dexName}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-slate-200">
                        {fmtUsd(pool.priceUsd)}
                      </td>
                      <td
                        className={`py-3 pr-4 text-right font-mono font-medium ${
                          pct >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {fmtPct(pool.priceChange24hPct)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-slate-200">
                        {fmtUsd(pool.volume24hUsd)}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-slate-300">
                        {fmtUsd(pool.reserveUsd)}
                      </td>
                      <td className="py-3 pr-4 text-right">
                        {pool.volumeToLiquidityRatio !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              isHighTurnover
                                ? "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                                : "bg-slate-800/80 text-slate-300"
                            }`}
                          >
                            {isHighTurnover && <AlertTriangle className="h-3 w-3" />}
                            {pool.volumeToLiquidityRatio.toFixed(2)}x
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            handleInspectToken(
                              pool.baseTokenAddress || pool.baseSymbol,
                              pool.baseSymbol
                            )
                          }
                          className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-300 transition hover:bg-cyan-500/20"
                        >
                          Due Diligence
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {feedQuery.isLoading && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      Loading live Solana DEX pools from CoinGecko Onchain API...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Sports Fan Tokens & Solana Ecosystem Movers */}
        <section className="rounded-2xl border border-[#1B2436] bg-[#0D111C] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-emerald-400" />
                <h2 className="text-base font-semibold text-white">
                  Sports Fan Tokens &amp; Solana Ecosystem Movers
                </h2>
              </div>
              <p className="text-xs text-slate-400">
                CHZ, PSG, BAR, CITY, ACM, INTER, JUV + SOL, JUP, RAY, BONK with 7d sparklines
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "all", label: "All (11)" },
                  { id: "fan_token", label: "Sports Fan Tokens" },
                  { id: "solana_ecosystem", label: "Solana Ecosystem" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTokenFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    tokenFilter === tab.id
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-[#07090F] text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              <CoinGeckoBadge compact />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTokens.map((t) => {
              const positive = (t.priceChange24hPct ?? 0) >= 0;
              return (
                <div
                  key={t.id}
                  className="flex flex-col justify-between rounded-xl border border-[#1B2436] bg-[#07090F] p-4 transition hover:border-slate-600"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      {t.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={t.image}
                          alt={t.symbol}
                          className="h-7 w-7 rounded-full bg-slate-800"
                        />
                      ) : (
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold">
                          {t.symbol}
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-white">{t.symbol}</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] uppercase text-slate-400">
                            {t.category === "fan_token" ? "Fan Token" : "Solana"}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">{t.name}</div>
                      </div>
                    </div>
                    <Sparkline data={t.sparkline7d} positive={positive} />
                  </div>

                  <div className="mt-4 flex items-end justify-between border-t border-[#151D2E] pt-3">
                    <div>
                      <div className="font-mono text-sm font-semibold text-white">
                        {fmtUsd(t.currentPrice)}
                      </div>
                      <div
                        className={`font-mono text-xs font-medium ${
                          positive ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {fmtPct(t.priceChange24hPct)} (24h)
                      </div>
                    </div>
                    <div className="text-right text-[11px] text-slate-400">
                      <div>Vol {fmtUsd(t.volume24hUsd)}</div>
                      <div>MCap {fmtUsd(t.marketCapUsd)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleInspectToken(t.id, t.symbol)}
                      className="rounded-lg border border-[#1B2436] bg-[#0D111C] px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300"
                    >
                      Analyze
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom Row: Global Trending + Standalone MCP Server Config Card */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* CoinGecko Global Trending Search */}
          <div className="rounded-2xl border border-[#1B2436] bg-[#0D111C] p-5 lg:col-span-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                CoinGecko Global Trending Search
              </h2>
              <CoinGeckoBadge compact />
            </div>
            <div className="flex flex-wrap gap-2">
              {(feedQuery.data?.trending.coins ?? []).map((coin) => (
                <button
                  key={coin.id}
                  type="button"
                  onClick={() => handleInspectToken(coin.id, coin.symbol)}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#1B2436] bg-[#07090F] px-3 py-2 text-xs transition hover:border-emerald-500/40"
                >
                  {coin.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={coin.thumb}
                      alt={coin.symbol}
                      className="h-4 w-4 rounded-full"
                    />
                  )}
                  <span className="font-semibold text-white">{coin.symbol}</span>
                  <span
                    className={`font-mono text-[11px] ${
                      (coin.priceChange24hPct ?? 0) >= 0
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }`}
                  >
                    {fmtPct(coin.priceChange24hPct)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Standalone MCP Server Config Card */}
          <div className="rounded-2xl border border-[#1B2436] bg-[#0D111C] p-5 lg:col-span-6">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Connect External AI Agents via MCP
                </h2>
                <p className="text-xs text-slate-400">
                  Streamable HTTP MCP at <code className="text-cyan-300">/api/mcp</code> &bull; 4 CoinGecko tools
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText("mcp-config", mcpConfigJson)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B2436] bg-[#07090F] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40"
              >
                {copiedId === "mcp-config" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied Config</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy MCP Config</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-[#1B2436] bg-[#07090F] p-3 text-[11px] text-slate-300">
              {mcpConfigJson}
            </pre>
            <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-400">
              <span className="rounded bg-[#07090F] px-2 py-0.5">coingecko_solana_pool_scout</span>
              <span className="rounded bg-[#07090F] px-2 py-0.5">coingecko_why_did_it_move</span>
              <span className="rounded bg-[#07090F] px-2 py-0.5">coingecko_fan_token_screener</span>
              <span className="rounded bg-[#07090F] px-2 py-0.5">coingecko_token_due_diligence</span>
            </div>
          </div>
        </section>
      </main>

      {/* Footer Attribution */}
      <footer className="mt-10 border-t border-[#1B2436] bg-[#07090F] py-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-slate-300">SPARTA Alpha Agent</span>
            <span>&bull;</span>
            <span>Superteam &times; CoinGecko Long Tail Hackathon (Track 2: AI Agents)</span>
          </div>
          <div className="flex items-center gap-3">
            <CoinGeckoBadge />
          </div>
        </div>
      </footer>

      {/* Traceable Data Citations Drawer */}
      {citationsOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-md flex-col border-l border-[#1B2436] bg-[#0D111C] p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-[#1B2436] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Traceable Data Citations
                </h3>
                <p className="text-xs text-slate-400">
                  Every number in the report maps to a live endpoint below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCitationsOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto pr-1">
              {allCitations.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[#1B2436] bg-[#07090F] p-3.5 text-xs"
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-mono font-semibold text-emerald-400">
                      [{c.id}]
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {c.cached ? "45s SWR Cache" : "Live Fetch"}
                    </span>
                  </div>
                  <div className="font-medium text-white">{c.source}</div>
                  <div className="mt-1 break-all font-mono text-[11px] text-cyan-300">
                    {c.endpoint}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
                    <span>{c.attribution}</span>
                    <span>{new Date(c.fetchedAt).toISOString()}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 border-t border-[#1B2436] pt-3">
              <CoinGeckoBadge />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
