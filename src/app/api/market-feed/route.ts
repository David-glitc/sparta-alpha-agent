import { NextResponse } from "next/server";
import { fetchAllCoinGeckoFeeds } from "@/lib/coingecko-agent";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const bundle = await fetchAllCoinGeckoFeeds();
    return NextResponse.json(bundle, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch CoinGecko feeds";
    return NextResponse.json(
      { error: message, attribution: "Data by CoinGecko API" },
      { status: 500 }
    );
  }
}
