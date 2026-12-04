"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FlaskConical, Swords, Crown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ChampionIcon } from "@/components/ui/champion-icon";
import { getChampionSplashUrl } from "@/lib/champions";
import { rememberListPosition } from "@/lib/list-position";
import { LANE_LABEL } from "@/lib/profile";
import {
  buildFeatured, buildRivalries, FEATURED_GROUPS, rivalryHref, MOMENTUM_GAMES, type Rivalry, type RivalryTitle, type RivalGame,
} from "@/lib/rivalry";
import type { Group, Lane, PlayerStat } from "@/lib/types";

const LANES: (Lane | "all")[] = ["all", "top", "jungle", "mid", "adc", "support"];

/** 실험실 딱지 (탭·페이지 공용) */
export function LabBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-0.5 rounded border border-ace/40 bg-ace/10 px-1 py-px text-[10px] font-semibold leading-none text-ace ${className}`}>
      <FlaskConical size={10} aria-hidden="true" />실험실
    </span>
  );
}

/** 챔피언 일러스트를 어둡게 깐 배경 (불러오지 못하면 배경색만) */
export function SplashBg({ champion, side }: { champion: string | null; side: "left" | "right" }) {
  const url = champion ? getChampionSplashUrl(champion) : null;
  if (!url) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 w-1/2 bg-cover bg-center opacity-35"
      style={{
        [side]: 0,
        backgroundImage: `url("${url}")`,
        maskImage: `linear-gradient(to ${side === "left" ? "right" : "left"}, black 20%, transparent 95%)`,
        WebkitMaskImage: `linear-gradient(to ${side === "left" ? "right" : "left"}, black 20%, transparent 95%)`,
      }}
    />
  );
}

function describeLane(a: PlayerStat, b: PlayerStat) {
  const stages = (["10", "15"] as const).flatMap(minute => {
    const left = a.phaseStats?.[minute];
    const right = b.phaseStats?.[minute];
    if (!left || !right) return [];
    return [{ minute, gold: left.gold - right.gold, xp: left.xp - right.xp, cs: left.cs - right.cs }];
  });
  const [early, late] = stages;
  let swing: string | undefined;
  if (early && late && early.gold !== late.gold) {
    const gaining = late.gold > early.gold ? a.nickname : b.nickname;
    const change = Math.abs(late.gold - early.gold).toLocaleString("ko-KR");
    swing = `10~15분 사이 상대 대비 골드 차이가 ${gaining} 쪽으로 ${change}골드 움직였어요.`;
  }
  return { stages, swing };
}

function LaneScoreboard({ blue, red, stage }: {
  blue: PlayerStat; red: PlayerStat; stage: ReturnType<typeof describeLane>["stages"][number];
}) {
  const metrics = [
    { label: "골드", delta: stage.gold, unit: "G" },
    { label: "경험치", delta: stage.xp, unit: "XP" },
    { label: "CS", delta: stage.cs, unit: "개" },
  ];
  return <dl className="divide-y divide-hairline/60 rounded-lg border border-hairline bg-surface-1">
    {metrics.map(({ label, delta, unit }) => {
      const leader = delta > 0 ? blue : red;
      const tone = delta > 0 ? "text-blue-300" : "text-red-300";
      return <div key={label} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
        <dt className="text-xs font-medium text-ink-muted">{label}</dt>
        <dd className={`flex flex-wrap items-baseline gap-x-2 text-right ${delta === 0 ? "text-ink-subtle" : tone}`}>
          {delta === 0 ? <span className="text-xs">동률</span> : <>
            <span className="text-xs font-medium">{leader.nickname}</span>
            <strong className="tabular-nums">+{Math.abs(delta).toLocaleString("ko-KR")}{unit}</strong>
            <span className="text-xs">우세</span>
          </>}
        </dd>
      </div>;
    })}
  </dl>;
}

function BattleCard({ game, onOpen }: { game: RivalGame; onOpen: () => void }) {
  const { a, b, match } = game;
  const blue = a.team === "blue" ? a : b;
  const red = blue === a ? b : a;
  const { stages, swing } = describeLane(blue, red);
  const firstBlood = [blue, red].find(player => player.firstBlood);
  const ids = new Map(match.players.flatMap(player =>
    player.killTimeline ? [[player.killTimeline.participantId, player] as const] : []));
  const timeline: { timestamp: number; time: string; content: React.ReactNode }[] = stages.map(stage => ({
    timestamp: Number(stage.minute) * 60000,
    time: `${stage.minute}분`,
    content: <LaneScoreboard blue={blue} red={red} stage={stage} />,
  }));
  for (const victim of [blue, red]) {
    for (const event of victim.killTimeline?.deaths ?? []) {
      if (event.timestamp > 900000) continue;
      const killer = ids.get(event.killer);
      const participants = [killer, ...event.assists.map(id => ids.get(id))];
      const jungler = participants.find(player => player?.lane === "jungle");
      const solo = killer === (victim === blue ? red : blue) && event.assists.length === 0;
      const seconds = Math.floor(event.timestamp / 1000);
      timeline.push({
        timestamp: event.timestamp,
        time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
        content: <span>{`${killer ? killer.nickname + " → " : ""}${victim.nickname} 사망${solo ? " · 상대 탑 솔킬" : jungler ? ` · 정글 ${jungler.nickname} 킬 관여` : ""}`}</span>,
      });
    }
  }

  return <li className="overflow-hidden rounded-xl border border-hairline bg-surface-2">
    <Link href={`/group/main/match/${match.id}`} onClick={onOpen} className="block hover:bg-surface-3/40">
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center overflow-hidden border-b border-hairline bg-surface-1">
        <SplashBg champion={blue.champion} side="left" />
        <SplashBg champion={red.champion} side="right" />
        {[blue, red].map((player, index) => <div key={player.nickname}
          className={`relative row-start-1 flex min-w-0 flex-col items-center gap-1 px-2 py-4 text-center ${index === 0 ? "col-start-1" : "col-start-3"}`}>
          <span className={`text-xs font-bold ${index === 0 ? "text-blue-300" : "text-red-300"}`}>
            {index === 0 ? "블루팀" : "레드팀"}{player.win && " · 승리"}
          </span>
          <ChampionIcon name={player.champion} size={42} className="rounded-lg" />
          <strong className="max-w-full break-words text-sm text-white">{player.nickname}</strong>
          <span className="text-xs text-white/85">{player.champion} · {player.kills}/{player.deaths}/{player.assists}</span>
        </div>)}
        <span className="relative col-start-2 row-start-1 text-sm font-bold text-ink">VS</span>
      </div>
      <div className="space-y-2 p-4 text-sm leading-relaxed text-ink-muted">
        <p className="text-xs text-ink-subtle">
          {new Date(match.createdAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} · {match.gameDuration}
        </p>
        {firstBlood && <p>경기 첫 킬 · {firstBlood.nickname} ({firstBlood.champion})</p>}
        {timeline.length > 0 && <div>
          <h4 className="mb-2 text-xs font-bold text-ink">라인전 관전 포인트</h4>
          <ol className="space-y-3">
          {timeline.sort((x, y) => x.timestamp - y.timestamp).map(({ time, content }, index) =>
            <li key={`${time}-${index}`} className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-2">
              <strong className="rounded bg-surface-3 px-1 py-1 text-center text-xs tabular-nums text-ink">{time}</strong>{content}
            </li>)}
          </ol>
        </div>}
        {swing && <p className="rounded-md bg-surface-1 px-2 py-1.5">{swing}</p>}
        {(!blue.killTimeline || !red.killTimeline) && <p className="text-xs text-ink-tertiary">킬 타임라인 미수집</p>}
      </div>
    </Link>
  </li>;
}

/** 최근 맞대결을 점으로 (a 이기면 파랑, b 이기면 빨강, 오른쪽이 최신) */
export function MomentumDots({ r, count = MOMENTUM_GAMES, size = "sm" }: { r: Rivalry; count?: number; size?: "sm" | "md" }) {
  const recent = r.games.slice(-count);
  const dot = size === "md" ? "h-5 w-5 text-[10px]" : "h-3.5 w-3.5 text-[8px]";
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`최근 ${recent.length}번: ${recent.map((g) => (g.aWin ? r.a.nickname : r.b.nickname)).join(", ")} 승`}>
      {recent.map((g, i) => (
        <span key={g.match.id} title={`${g.aWin ? r.a.nickname : r.b.nickname} 팀 승리`}
          className={`inline-flex items-center justify-center rounded-sm font-bold ${dot} ${g.aWin ? "bg-blue-500/70 text-blue-50" : "bg-red-500/70 text-red-50"} ${i === recent.length - 1 ? "ring-1 ring-ink/60" : ""}`}>
          {size === "md" ? (g.aWin ? r.a.nickname : r.b.nickname).charAt(0) : ""}
        </span>
      ))}
    </span>
  );
}

export function TitleChip({ t }: { t: RivalryTitle }) {
  const style = t.kind === "destined" ? "border-mvp/40 bg-mvp/10 text-mvp"
    : t.kind === "nemesis" ? "border-lose/40 bg-lose/10 text-lose"
    : t.kind === "streak" ? "border-primary/40 bg-primary/10 text-primary-hover"
    : "border-hairline bg-surface-2 text-ink-subtle";
  const icon = t.kind === "destined" ? "🔥 " : t.kind === "nemesis" ? "👑 " : t.kind === "streak" ? "⚡ " : "⚔ ";
  return <span className={`inline-flex max-w-full items-center rounded border px-1.5 py-0.5 text-[11px] ${style}`}><span className="truncate">{icon}{t.text}</span></span>;
}

export function RivalryTab({ group }: { group: Group }) {
  const [now] = useState(() => Date.now());
  const [lane, setLane] = useState<Lane | "all">("all");
  const rivalries = useMemo(() => buildRivalries(group, now), [group, now]);
  const featured = useMemo(() => FEATURED_GROUPS.map((f) => buildFeatured(group, f, now)).filter((f) => f.pairs.length > 0), [group, now]);
  const shown = rivalries.filter((r) => lane === "all" || r.lanes.some((l) => l.lane === lane));
  const open = () => rememberListPosition("rivalry");

  return (
    <div className="space-y-5">
      {featured.map((f) => (
        <Card key={f.title} className="space-y-4 overflow-hidden border-mvp/35 bg-gradient-to-br from-mvp/10 via-surface-1 to-surface-1 p-0 pb-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 pt-4">
            <h2 className="flex items-center gap-1.5 text-2xl font-bold text-ink">
              <Swords size={16} className="text-mvp" /> {f.title}
              <span className="text-xs font-normal text-ink-subtle">· {LANE_LABEL[f.lane]}</span>
            </h2>
            <span className="text-[11px] text-ink-tertiary">탑 맞대결 {f.pairs.reduce((sum, r) => sum + r.games.length, 0)}경기</span>
          </div>

          <h3 className="border-t border-hairline px-4 pt-3 text-base font-semibold">최근 전투록</h3>
          <ol className="grid gap-3 px-4">
            {f.pairs.flatMap(r => r.games)
              .sort((a, b) => Date.parse(b.match.createdAt) - Date.parse(a.match.createdAt))
              .slice(0, 3).map(game => <BattleCard key={game.match.id} game={game} onOpen={open} />)}
          </ol>

          {/* 세 사람 순위 (일러스트 카드) */}
          <div className="grid gap-2 px-4 sm:grid-cols-3">
            {f.standings.map((s, i) => {
              const url = s.mainChampion ? getChampionSplashUrl(s.mainChampion) : null;
              return (
                <Link key={s.nickname} href={`/group/main/player/${encodeURIComponent(s.nickname)}`} onClick={open}
                  className="relative min-w-0 overflow-hidden rounded-lg border border-hairline bg-surface-2 px-3 pb-3 pt-5 sm:pt-16 hover:border-hairline-strong transition-fast">
                  {url && <div aria-hidden="true" className="absolute inset-0 bg-cover bg-top opacity-50" style={{ backgroundImage: `url("${url}")` }} />}
                  <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-surface-1 via-surface-1/70 to-transparent" />
                  <div className="relative">
                    <div className="flex items-center gap-1 text-[11px] text-ink-subtle">
                      {i === 0 && <Crown size={11} className="text-mvp" />}{s.games ? (1 + f.standings.filter((p) => p.games && p.winRate > s.winRate).length) + "위" : "전적 없음"}{s.mainChampion && <span className="truncate">· {s.mainChampion}</span>}
                    </div>
                    <div className="truncate text-sm font-bold text-ink">{s.nickname}</div>
                    <div className="text-[11px] text-ink-subtle tabular-nums">
                      {s.wins}승 {s.games - s.wins}패 <span className={s.winRate >= 55 ? "text-win" : s.winRate <= 45 ? "text-lose" : ""}>{s.winRate.toFixed(0)}%</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>

          <h3 className="px-4 text-sm font-semibold">상대별 전적</h3>
          <ul className="divide-y divide-hairline/60 border-t border-hairline">
            {f.pairs.map((r) => <RivalryRow key={r.key} r={r} onOpen={open} />)}
          </ul>
        </Card>
      ))}

      <Card className="p-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
          <h2 className="text-sm font-semibold text-ink">맞라인 라이벌 <span className="font-normal text-ink-tertiary">{shown.length}쌍</span></h2>
          <div className="flex flex-wrap gap-1" role="group" aria-label="라인 필터">
            {LANES.map((l) => (
              <button key={l} type="button" aria-pressed={lane === l} onClick={() => setLane(l)}
                className={`rounded px-2 py-0.5 text-[11px] cursor-pointer transition-fast ${lane === l ? "bg-primary/15 text-primary" : "text-ink-subtle hover:text-ink"}`}>
                {l === "all" ? "전체" : LANE_LABEL[l]}
              </button>
            ))}
          </div>
        </div>
        {shown.length ? (
          <ul className="divide-y divide-hairline/60">{shown.map((r) => <RivalryRow key={r.key} r={r} onOpen={open} />)}</ul>
        ) : (
          <p className="px-4 py-6 text-center text-xs text-ink-subtle">같은 라인에서 3번 이상 만난 쌍이 아직 없습니다.</p>
        )}
        <p className="border-t border-hairline px-4 py-2 text-[11px] text-ink-tertiary break-keep">
          같은 라인에서 3번 이상 만난 쌍 · 최근에 자주, 팽팽하게 붙을수록 위 · 신뢰도: 3~4판 참고, 5~9판 보통, 10판 이상 신뢰
        </p>
      </Card>
    </div>
  );
}

function RivalryRow({ r, onOpen }: { r: Rivalry; onOpen: () => void }) {
  const n = r.games.length;
  const aPct = (r.a.wins / n) * 100;
  const headline = r.titles.find((t) => t.kind !== "revenge");
  return (
    <li>
      <Link href={rivalryHref(r.a.nickname, r.b.nickname)} onClick={onOpen} className="block px-3 py-2.5 hover:bg-surface-2/60 transition-fast sm:px-4">
        <div className="flex items-center gap-2">
          {r.a.mainChampion && <ChampionIcon name={r.a.mainChampion} size={28} className="rounded-md" />}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate font-medium text-blue-300">{r.a.nickname}</span>
              <span className="shrink-0 font-bold tabular-nums text-ink">
                <span className="text-blue-300">{r.a.wins}</span><span className="mx-1 text-ink-tertiary">:</span><span className="text-red-300">{r.b.wins}</span>
              </span>
              <span className="truncate text-right font-medium text-red-300">{r.b.nickname}</span>
            </div>
            <div className="mt-1 flex h-1 overflow-hidden rounded-full bg-surface-3">
              <div className="bg-blue-500/70" style={{ width: `${aPct}%` }} />
              <div className="bg-red-500/70" style={{ width: `${100 - aPct}%` }} />
            </div>
          </div>
          {r.b.mainChampion && <ChampionIcon name={r.b.mainChampion} size={28} className="rounded-md" />}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-9 pr-9 text-[11px] text-ink-tertiary">
          <span>{r.lanes.length > 1 ? r.lanes.map((l) => `${LANE_LABEL[l.lane]} ${l.games}`).join(" · ") : `${LANE_LABEL[r.mainLane]} ${n}판`} · {r.confidence}</span>
          <MomentumDots r={r} count={5} />
          <span>직전 맞대결 · {r.games.at(-1)?.aWin ? r.a.nickname : r.b.nickname} 팀 승리</span>
          {headline && <TitleChip t={headline} />}
        </div>
      </Link>
    </li>
  );
}
