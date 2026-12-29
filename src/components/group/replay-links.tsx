"use client";
import { useState, useEffect } from "react";
import { Play, Film, Video } from "lucide-react";
import { keyOf, type ReplayIndex, type Replay } from "@/lib/replay-index";
import type { PlayerStat } from "@/lib/types";
const player = "https://lolnj.cc/";
export function useReplays() {
  const [index, setIndex] = useState<ReplayIndex>({});
  useEffect(() => {
    const ac = new AbortController();
    fetch("/api/replays", { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : {}))
      .then(setIndex)
      .catch(() => {});
    return () => ac.abort();
  }, []);
  return index;
}
function href(game: string, slot: number, tab = "replay", time = 0) {
  return player + "?" + new URLSearchParams({ tab, game, pov: String(slot), t: String(time) });
}
export function ReplayLinks({
  game,
  replay,
  roster,
}: {
  game?: string;
  replay?: Replay;
  roster?: PlayerStat[];
}) {
  if (!game || !replay?.slots?.length) return null;
  const q = roster && typeof window !== "undefined" ? new URLSearchParams(location.search) : null;
  const inverted =
    roster?.length === 10 &&
    roster.every((p) => {
      const n = replay.players[keyOf(p)];
      return n && n > 5 === (p.team === "blue");
    });
  const slot = Number(q?.get("pov"));
  const at = Number(q?.get("t"));
  const time = at > 0 && at < 30000 ? at : 0;
  const resume = time > 0 && replay.slots.includes(slot);
  const viewer = resume ? roster?.find((p) => replay.players[keyOf(p)] === slot)?.champion : null;
  return (
    <>
      <div
        className="flex items-center gap-2 flex-wrap mt-3"
        onClick={(e) => {
          if ((e.target as Element).closest("a")) e.stopPropagation();
        }}
      >
        <a
          className="inline-flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-sm font-semibold px-4 min-h-11"
          href={href(game, resume ? slot : replay.slots[0], "replay", resume ? time : 0)}
        >
          <Play size={14} fill="currentColor" />
          {resume
            ? Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0") + " 이어보기"
            : "다시보기"}
        </a>
        {replay.highlights && (
          <a
            className="inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold px-3 min-h-11 bg-surface-3 text-ink hover:bg-surface-4"
            href={href(game, 0, "highlights")}
          >
            <Film size={15} />
            하이라이트
          </a>
        )}
        <span className="text-xs text-ink-subtle ml-auto">{replay.slots.length}개 시점</span>
      </div>
      {viewer && <p className="mt-2 text-xs text-ink-muted">{viewer} 시점부터 이어집니다.</p>}
      {inverted && (
        <p className="mt-2 text-xs text-ink-subtle">영상에서는 두 팀의 색상이 반대로 표시됩니다.</p>
      )}
    </>
  );
}
export function ViewLink({ game, replay, p }: { game?: string; replay?: Replay; p: PlayerStat }) {
  const slot = replay?.players[keyOf(p)];
  if (!game || !slot) return null;
  return (
    <a
      href={href(game, slot)}
      aria-label={p.nickname + " " + p.champion + " 시점 보기"}
      className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-white min-h-8"
    >
      <Video size={14} />
      시점 보기
    </a>
  );
}
