import { getSupabase } from "@/lib/supabase";
import { GROUP_NAME } from "@/lib/match-normalize";
import { NextResponse } from "next/server";
export async function GET(req: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const fallback = new URL("/group/main?tab=matches", req.url);
  if (!/^[1-9]\d{6,15}$/.test(gameId)) return NextResponse.redirect(fallback);
  const { data } = await getSupabase()
    .from("matches")
    .select("id")
    .eq("group_name", GROUP_NAME)
    .eq("game_id", gameId)
    .is("review_status", null)
    .maybeSingle();
  if (!data?.id) return NextResponse.redirect(fallback);
  const url = new URL("/group/main/match/" + encodeURIComponent(data.id), req.url);
  const search = new URL(req.url).searchParams;
  for (const key of ["t", "pov"])
    if (/^\d{1,5}(\.\d{1,2})?$/.test(search.get(key) ?? "")) url.searchParams.set(key, search.get(key)!);
  return NextResponse.redirect(url);
}
