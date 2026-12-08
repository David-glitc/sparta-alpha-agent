# SPARTA Alpha Agent

> **Superteam × CoinGecko Long Tail Hackathon — Track 2: AI Agents with CoinGecko Data**
>
> **Data by [CoinGecko API](https://www.coingecko.com/en/api)**

**SPARTA Alpha Agent** is a standalone, autonomous **"Why Did It Move?"** market intelligence and Solana trading-prep agent. It fuses **4 live CoinGecko API datasets** (Sports Fan Tokens, Solana Ecosystem spot markets, Solana On-Chain Trending DEX Pools, and single-token on-chain due diligence) with **live SPARTA 5-network sports news** and **SPARTA Solana Devnet prediction markets** to produce 100%-grounded, citation-traceable catalyst reports and ready-to-execute Solana Devnet MCP payloads.

---

## Architecture

```mermaid
flowchart LR
    UI["Dark-Mode Agent Console\n(Next.js 15 + React Query)"] -->|/api/market-feed| CG["Server-Side CoinGecko Engine\n(45s SWR Cache, Zero Client Key Exposure)"]
    UI -->|/api/agent/analyze| Engine["Grounded Catalyst Synthesis Engine"]
    ExtAgent["External AI Agents\n(Claude Desktop / Cursor)"] -->|/api/mcp\nStreamable HTTP MCP| Engine

    CG -->|/coins/markets| CGAPI["CoinGecko API\n(Pro / Demo)"]
    CG -->|/onchain/networks/solana/trending_pools| CGAPI
    CG -->|/search/trending| CGAPI
    CG -->|/onchain/networks/solana/tokens/address\nor /coins/id| CGAPI

    Engine --> CG
    Engine -->|5-Network Live Headlines| SpartaNews["SPARTA Sports News API"]
    Engine -->|list_markets JSON-RPC| SpartaMCP["SPARTA Solana Devnet MCP"]
    Engine -->|Outputs| Report["Traceable Catalyst Report\n+ Vol/Liq Anomaly Flags\n+ Solana Devnet MCP Payloads"]
```

---

## How CoinGecko API is used

All CoinGecko API traffic is routed strictly through the server-side engine (`src/lib/coingecko-agent.ts`) using `process.env.COINGECKO_API_KEY` (never exposed to the browser) with a 45-second in-memory Stale-While-Revalidate (SWR) cache and automatic support for both **CoinGecko Pro** (`pro-api.coingecko.com`) and **CoinGecko Demo / Public** (`api.coingecko.com`).

1. **Sports Fan Tokens & Solana Ecosystem Markets (`/coins/markets`)**
   - Tracks 11 core tokens in parallel: `CHZ`, `PSG`, `BAR`, `CITY`, `ACM`, `INTER`, `JUV` (Sports Fan Tokens) + `SOL`, `JUP`, `RAY`, `BONK` (Solana Ecosystem).
   - Pulls spot USD price, 24h percentage change, 24h trading volume, market cap, 24h high/low, and 7-day sparkline arrays.
2. **Solana On-Chain Trending DEX Pools (`/onchain/networks/solana/trending_pools`)**
   - Pulls live Solana DEX pools (Raydium, Orca, Meteora, PumpSwap, etc.) with pool address, base/quote symbols, base token mint address, 24h USD volume, reserve liquidity USD, 24h price change, and transaction counts.
   - Computes real-time `Volume / Liquidity` ratios to flag turnover anomalies (`>= 2.0x Vol/Liq`) and thin-liquidity risks (`< $50K` reserve).
3. **Global Market & Trending Search (`/search/trending`)**
   - Captures global CoinGecko search momentum and trending categories to contextualize broader market risk appetite.
4. **Single-Token Due Diligence (`/onchain/networks/solana/tokens/{address}` & `/coins/{id}`)**
   - Automatically detects Solana base58 mint addresses (32–44 chars) and queries CoinGecko's Solana on-chain token endpoint; for CoinGecko IDs or tickers (`SOL`, `JUP`, `PSG`, `CHZ`), queries `/coins/{id}`.
5. **100% Grounded Citation Audit Trail & Attribution**
   - Every metric surfaced in the UI and MCP responses carries a `[CG-*]` citation badge tied to the exact CoinGecko API endpoint path and UTC fetch timestamp, plus prominent **`Data by CoinGecko API`** attribution linking to `https://www.coingecko.com/en/api`.

---

## How Solana is used

1. **Live Solana On-Chain DEX Telemetry:** Continuously scouts trending Solana DEX pools via CoinGecko's Solana on-chain endpoints, surfacing reserve liquidity, pool addresses, base mint addresses, and anomalous volume-to-liquidity turnover ratios.
2. **Solana Mint-Address Due Diligence:** Users and external AI agents can paste any Solana SPL mint address (or click **Due Diligence** on any pool row) to inspect live Solana on-chain reserves, FDV, and 24h DEX volume.
3. **SPARTA Solana Devnet Prediction Markets Cross-Referencing:** Queries live Solana Devnet sports prediction markets from SPARTA's public MCP (`https://sparta.kierkegaard.space/api/mcp`, `list_markets`) to correlate fan-token and Solana ecosystem moves with active on-chain sports markets.
4. **Non-Custodial Solana Devnet Trading-Prep Payloads:** Every catalyst synthesis outputs copy-ready SPARTA MCP JSON-RPC tool payloads (`get_market_full_context` and `prepare_limit_order` targeting `solana-devnet`) so traders or downstream execution agents can inspect orderbooks and prepare unsigned Solana transactions safely.

---

## Setup Steps

### 1. Clone & Install
```bash
git clone <your-repo-url>
cd sparta-alpha-agent
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and add your CoinGecko API key:
```bash
cp .env.example .env.local
```

```env
COINGECKO_API_KEY=your_coingecko_api_key_here
COINGECKO_API_TIER=demo
```

> **Security Note:** `.env*` files are gitignored. `COINGECKO_API_KEY` is only read on the server (`import "server-only"`) and is never bundled into client JavaScript.

### 3. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to launch the **SPARTA Alpha Agent** console.

### 4. Typecheck & Production Build
```bash
npx tsc --noEmit
npm run build
npm start
```

---

## Standalone MCP Server (`/api/mcp`)

SPARTA Alpha Agent exposes a Streamable HTTP **Model Context Protocol (MCP)** server at `/api/mcp` with 4 grounded CoinGecko tools:

| Tool | Description |
| --- | --- |
| `coingecko_solana_pool_scout` | Scouts live trending Solana DEX pools with 24h volume, reserve liquidity, and `Vol/Liq` anomaly filters. |
| `coingecko_why_did_it_move` | Cross-references CoinGecko market/DEX moves with live SPARTA sports news & Solana Devnet markets. |
| `coingecko_fan_token_screener` | Screens Sports Fan Tokens (`CHZ`, `PSG`, `BAR`, `CITY`, `ACM`, `INTER`, `JUV`) & Solana ecosystem tokens (`SOL`, `JUP`, `RAY`, `BONK`). |
| `coingecko_token_due_diligence` | Runs single-token due diligence by CoinGecko ID, symbol, or Solana SPL mint address. |

### Claude Desktop / Cursor MCP Config
```json
{
  "mcpServers": {
    "sparta-alpha-agent": {
      "url": "http://localhost:3000/api/mcp",
      "transport": "http"
    }
  }
}
```

### Quick `curl` Test
```bash
# List available MCP tools
curl -s -X POST http://localhost:3000/api/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# Scout anomalous Solana DEX pools
curl -s -X POST http://localhost:3000/api/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"coingecko_solana_pool_scout","arguments":{"onlyAnomalies":true}}}'
```

---

## Attribution

All cryptocurrency prices, market caps, trading volumes, sparklines, trending search data, and Solana on-chain DEX pool metrics are **Data by [CoinGecko API](https://www.coingecko.com/en/api)**.
