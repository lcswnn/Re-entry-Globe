import { getFeed } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Shared caches keep each answer for 5 minutes, and up to 10 more while fetching a new one. If that fails, the last good one serves for a day. */
export async function GET() {
  try {
    return Response.json(await getFeed(new Date()), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600, stale-if-error=86400" },
    });
  } catch (e) {
    console.error("could not read the database:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Live data is unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
