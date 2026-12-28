import { getScorecard } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Falls are scored a few times a month, so shared caches keep each answer for an hour. If a new one fails, the last good one serves for a week. */
export async function GET() {
  try {
    return Response.json(await getScorecard(), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=3600, stale-if-error=604800" },
    });
  } catch (e) {
    console.error("could not read the database:", e instanceof Error ? e.message : e);
    return Response.json({ error: "The scorecard is unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
