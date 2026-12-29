import { parseReplays } from "@/lib/replay-index";
// One shared server-side lookup. The records remain usable if video storage is down.
export async function GET() {
  try {
    const res = await fetch("https://lolnj.cc/knu/replay-index.json", {
      next: { revalidate: 120 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error("no catalog");
    const index = parseReplays(await res.json());
    return Response.json(index, { headers: { "Cache-Control": "public, max-age=60, s-maxage=120" } });
  } catch {
    return Response.json({}, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
