"use client";

import { useState } from "react";
import Link from "next/link";
import { ChampionIcon } from "@/components/ui/champion-icon";
import { getChampionSplashUrl } from "@/lib/champions";
import type { RivalGame } from "@/lib/rivalry";
import type { PlayerStat } from "@/lib/types";

const minutes = ["10", "15"] as const;
const phaseMetrics = [
  { key: "gold", label: "골드", unit: "G" },
  { key: "xp", label: "경험치", unit: "XP" },
  { key: "cs", label: "CS", unit: "" },
] as const;
const number = new Intl.NumberFormat("ko-KR");
const date = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });
const time = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function gameLabel({ match }: RivalGame) {
  const started = new Date(match.createdAt);
  if (!Number.isFinite(started.getTime())) return "날짜 미상";
  const day = date.format(started);
  return match.timeUnknown ? day : `${day} ${time.format(started)}`;
}

function sides({ a, b }: RivalGame) {
  return a.team === "blue" ? [a, b] as const : [b, a] as const;
}

function leading(blue: PlayerStat, red: PlayerStat, left: number | undefined, right: number | undefined, unit: string) {
  if (left === undefined || right === undefined) return <span className="text-ink-subtle">미수집</span>;
  if (left === right) return <span className="text-ink-subtle">동률</span>;
  const isBlue = left > right;
  return <span className={isBlue ? "text-blue-300" : "text-red-300"}>
    {isBlue ? blue.nickname : red.nickname} <strong>+{number.format(Math.abs(left - right))}{unit && ` ${unit}`}</strong>
  </span>;
}

interface MetricRow {
  label: string;
  left: number | undefined;
  right: number | undefined;
  unit: string;
}

function phaseRows(game: RivalGame, minute: (typeof minutes)[number]): MetricRow[] {
  const [blue, red] = sides(game);
  return phaseMetrics.map(({ key, label, unit }) => ({
    label,
    left: blue.phaseStats?.[minute]?.[key],
    right: red.phaseStats?.[minute]?.[key],
    unit,
  }));
}

function score(n: number | undefined, unit = "") {
  return n === undefined ? "미수집" : `${number.format(n)}${unit && ` ${unit}`}`;
}

function MetricTable({ blue, red, rows }: {
  blue: PlayerStat; red: PlayerStat;
  rows: readonly MetricRow[];
}) {
  return <table className="w-full table-fixed text-xs">
    <thead className="border-b border-hairline text-ink-subtle">
      <tr>
        <th scope="col" className="w-[26%] py-1 text-left font-medium">지표</th>
        <th scope="col" className="w-[22%] px-1 py-1 text-right font-medium text-blue-300">블루</th>
        <th scope="col" className="w-[22%] px-1 py-1 text-right font-medium text-red-300">레드</th>
        <th scope="col" className="w-[30%] py-1 pl-2 text-left font-medium">우세</th>
      </tr>
    </thead>
    <tbody className="divide-y divide-hairline/60">
      {rows.map(({ label, left, right, unit }) => <tr key={label}>
        <th scope="row" className="py-2 text-left font-medium text-ink-muted">{label}</th>
        <td className="break-words px-1 py-2 text-right text-ink tabular-nums">{score(left)}</td>
        <td className="break-words px-1 py-2 text-right text-ink tabular-nums">{score(right)}</td>
        <td className="break-words py-2 pl-2 tabular-nums">{leading(blue, red, left, right, unit)}</td>
      </tr>)}
    </tbody>
  </table>;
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

function hasKillEvents(game: RivalGame) {
  return game.match.players.some(p => Boolean(p.killTimeline?.deaths.length));
}

function killEvents(game: RivalGame) {
  const players = game.match.players;
  const ids = new Map<number, PlayerStat>();
  const duplicateIds = new Set<number>();
  for (const player of players) {
    const id = player.killTimeline?.participantId;
    if (id === undefined) continue;
    if (ids.has(id)) duplicateIds.add(id);
    ids.set(id, player);
  }
  for (const id of duplicateIds) ids.delete(id);

  const isTop = (player: PlayerStat | undefined) => player === game.a || player === game.b;
  const events = players.flatMap(victim => (victim.killTimeline?.deaths ?? []).map(event => {
    const killer = ids.get(event.killer);
    const assists = event.assists.map(id => ids.get(id));
    const solo = isTop(killer) && isTop(victim) && killer?.team !== victim.team && event.assists.length === 0;
    const junglers = [killer, ...assists].filter(p => p?.lane === "jungle");
    return { event, victim, killer, assists, solo, junglers, top: isTop(victim) || isTop(killer) || assists.some(isTop) };
  })).sort((a, b) => a.event.timestamp - b.event.timestamp);

  const complete = players.filter(p => p.killTimeline && ids.has(p.killTimeline.participantId)
    && p.killTimeline.deaths.length === p.deaths).length;
  return { events, complete };
}

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function KillLog({ game }: { game: RivalGame }) {
  const [scope, setScope] = useState<"top" | "all">("top");
  const { events, complete } = killEvents(game);
  const top = events.filter(e => e.top);
  const visible = scope === "top" ? top : events;
  const teamTone = (p: PlayerStat) => p.team === "blue" ? "text-blue-300" : "text-red-300";

  return <section className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h5 className="font-semibold text-ink">킬 로그</h5>
      {events.length > 0 && <div role="group" aria-label="킬 로그 범위" className="flex gap-1 rounded-lg bg-surface-3 p-0.5">
        {([["top", `탑 관여 ${top.length}`], ["all", `전체 ${events.length}`]] as const).map(([value, label]) =>
          <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}
            className={`cursor-pointer rounded-md px-2 py-1.5 text-xs ${scope === value ? "bg-surface-1 font-semibold text-ink" : "text-ink-muted hover:text-ink"}`}>
            {label}
          </button>)}
      </div>}
    </div>
    {complete < game.match.players.length && <p className="text-xs text-ink-subtle">
      {complete === 0 && events.length === 0 ? "킬 타임라인 미수집" : `일부 수집 · 데스와 로그가 맞는 선수 ${complete}/${game.match.players.length}명`}
    </p>}
    {events.length === 0 && complete === game.match.players.length && <p className="text-xs text-ink-subtle">기록된 킬 이벤트가 없습니다.</p>}
    {visible.length === 0 && events.length > 0 && <p className="text-xs text-ink-subtle">수집된 로그에 탑 선수 관여가 없습니다.</p>}
    {visible.length > 0 && <ol className="max-h-96 divide-y divide-hairline overflow-y-auto rounded-lg border border-hairline bg-surface-1">
      {visible.map(({ event, victim, killer, assists, solo, junglers }, i) =>
        <li key={`${event.timestamp}-${victim.id}-${i}`} className="grid grid-cols-[2.8rem_minmax(0,1fr)] gap-2 p-2">
          <time className="text-xs font-semibold text-ink-subtle tabular-nums">{clock(event.timestamp)}</time>
          <div className="min-w-0 space-y-1 break-words">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
              {killer ? <><ChampionIcon name={killer.champion} size={16} className="rounded" /><strong className={teamTone(killer)}>{killer.nickname}</strong></>
                : <span>{event.killer === 0 ? "처형" : "킬러 미확인"}</span>}
              <span aria-label="피해자">→</span>
              <ChampionIcon name={victim.champion} size={16} className="rounded" />
              <strong className={teamTone(victim)}>{victim.nickname}</strong>
            </div>
            {assists.length > 0 && <p className="text-xs text-ink-subtle">도움 · {assists.map(p => p?.nickname ?? "미확인").join(", ")}</p>}
            {solo && <span className="inline-block rounded bg-mvp/15 px-1.5 py-0.5 text-[11px] text-mvp">탑 맞상대 솔킬</span>}
            {junglers.length > 0 && <p className="text-[11px] font-semibold text-primary">정글 관여 · {junglers.map(p => p?.nickname).join(", ")}</p>}
          </div>
        </li>)}
    </ol>}
  </section>;
}

function BattleDetails({ game, onOpen, title }: { game: RivalGame; onOpen: () => void; title: string }) {
  const { match } = game;
  const [blue, red] = sides(game);
  const firstBlood = match.players.find(player => player.firstBlood);
  const phaseGold = minutes.map(minute => {
    const left = blue.phaseStats?.[minute]?.gold;
    const right = red.phaseStats?.[minute]?.gold;
    return left === undefined || right === undefined ? undefined : left - right;
  });
  const [gold10, gold15] = phaseGold;
  const goldSwing = gold10 === undefined || gold15 === undefined ? undefined : gold15 - gold10;
  const finalRows = [
    { label: "골드", left: blue.gold, right: red.gold, unit: "G" },
    { label: "CS", left: blue.cs, right: red.cs, unit: "" },
    { label: "챔피언 피해량", left: blue.noDamage || match.missing?.damage ? undefined : blue.damageDealt,
      right: red.noDamage || match.missing?.damage ? undefined : red.damageDealt, unit: "" },
    { label: "포탑 피해량", left: blue.turretDamage, right: red.turretDamage, unit: "" },
    { label: "시야 점수", left: blue.noVision || match.missing?.vision ? undefined : blue.visionScore,
      right: red.noVision || match.missing?.vision ? undefined : red.visionScore, unit: "" },
  ] as const;

  return <article className="min-w-0 overflow-hidden rounded-xl border border-hairline bg-surface-2">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2 text-xs">
      <h4 className="font-semibold text-ink">{title} <span className="font-normal text-ink-subtle">· {gameLabel(game)}{game.minutes > 0 && ` · ${match.gameDuration}`}</span></h4>
      <Link href={`/group/main/match/${match.id}`} onClick={onOpen} className="font-semibold text-primary hover:underline">경기 상세 →</Link>
    </div>
    <div className="relative grid grid-cols-[1fr_auto_1fr] items-center overflow-hidden border-b border-hairline bg-surface-1">
      <SplashBg champion={blue.champion} side="left" />
      <SplashBg champion={red.champion} side="right" />
      {[blue, red].map((player, index) => <div key={player.id}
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
    <div className="space-y-4 p-3 text-sm text-ink-muted">
      {firstBlood && <p className="text-xs">경기 첫 킬 · {firstBlood.nickname} ({firstBlood.champion})</p>}
      {minutes.map(minute => <section key={minute} className="space-y-1">
        <h5 className="font-semibold text-ink">{minute}분 라인전</h5>
        <MetricTable blue={blue} red={red} rows={phaseRows(game, minute)} />
      </section>)}
      {goldSwing !== undefined && goldSwing !== 0 && <p className="rounded-lg bg-surface-1 p-2 text-xs">
        10~15분 상대 대비 골드 격차가 <strong className={goldSwing > 0 ? "text-blue-300" : "text-red-300"}>
          {goldSwing > 0 ? blue.nickname : red.nickname} 쪽으로 {score(Math.abs(goldSwing), "G")}
        </strong> 움직였습니다.
      </p>}
      <details className="rounded-lg border border-hairline px-2 py-1">
        <summary className="cursor-pointer py-1 font-semibold text-ink">경기 종료 지표</summary>
        <MetricTable blue={blue} red={red} rows={finalRows} />
      </details>
      <KillLog game={game} />
    </div>
  </article>;
}

function Comparison({ games }: { games: readonly [RivalGame, RivalGame] }) {
  return <div className="rounded-lg border border-hairline bg-surface-1 p-2.5 sm:p-3">
    <table className="w-full table-fixed text-xs">
      <caption className="mb-2 text-left text-sm font-semibold text-ink">경기별 라인전 우세</caption>
      <thead className="border-b border-hairline text-ink-muted">
        <tr><th scope="col" className="w-[30%] py-1 text-left">지표</th><th scope="col" className="text-left">기준 경기</th><th scope="col" className="text-left">비교 경기</th></tr>
      </thead>
      <tbody className="divide-y divide-hairline/60">
        {minutes.flatMap(minute => phaseMetrics.map(({ key, label, unit }) => <tr key={`${minute}-${key}`}>
          <th scope="row" className="py-1.5 pr-1 text-left font-medium text-ink-muted">{minute}분 {label}</th>
          {games.map(game => {
            const [blue, red] = sides(game);
            return <td key={game.match.id} className="break-words py-1.5 pr-1 tabular-nums">
              {leading(blue, red, blue.phaseStats?.[minute]?.[key], red.phaseStats?.[minute]?.[key], unit)}
            </td>;
          })}
        </tr>))}
      </tbody>
    </table>
  </div>;
}

export function TopBattleReview({ games, onOpen }: { games: RivalGame[]; onOpen: () => void }) {
  const [firstId, setFirstId] = useState<string | null>(null);
  const [secondId, setSecondId] = useState("");
  const sorted = [...new Map(games.map(g => [g.match.id, g])).values()]
    .sort((a, b) => Date.parse(b.match.createdAt) - Date.parse(a.match.createdAt) || b.match.id.localeCompare(a.match.id));
  const first = sorted.find(g => g.match.id === firstId) ?? sorted[0];
  const second = sorted.find(g => g.match.id === secondId && g.match.id !== first?.match.id);
  const recentWithKills = sorted.find(hasKillEvents);
  const changeFirst = (id: string) => {
    setFirstId(id);
    if (id === secondId && first) setSecondId(first.match.id);
  };
  const option = (g: RivalGame) => {
    const [blue, red] = sides(g);
    return <option key={g.match.id} value={g.match.id}>
      {gameLabel(g)}{hasKillEvents(g) && " · 킬 로그"} · {blue.nickname} ({blue.champion}) vs {red.nickname} ({red.champion})
    </option>;
  };
  const selectClass = "mt-1 w-full min-w-0 rounded-lg border border-hairline bg-surface-1 px-2 py-2 text-sm text-ink";

  if (!first) return null;
  return <section className="space-y-3 border-t border-hairline px-3 pt-3 sm:px-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold text-ink">전투록 · 경기 비교</h3>
      {recentWithKills && !hasKillEvents(first) && <button type="button" onClick={() => changeFirst(recentWithKills.match.id)}
        className="cursor-pointer rounded-md border border-hairline px-2 py-1 text-xs font-semibold text-primary hover:bg-surface-2">
        킬 로그 있는 최신 경기
      </button>}
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="min-w-0 text-xs font-semibold text-ink-muted">기준 경기
        <select className={selectClass} value={first.match.id} onChange={e => changeFirst(e.target.value)}>
          {sorted.map(option)}
        </select>
      </label>
      <label className="min-w-0 text-xs font-semibold text-ink-muted">비교 경기
        <select className={selectClass} value={second?.match.id ?? ""} onChange={e => setSecondId(e.target.value)} disabled={sorted.length < 2}>
          <option value="">{sorted.length < 2 ? "비교할 다른 경기 없음" : "비교할 경기 선택"}</option>
          {sorted.filter(g => g.match.id !== first.match.id).map(option)}
        </select>
      </label>
    </div>
    {second && <Comparison games={[first, second]} />}
    <div className={`grid gap-3 ${second ? "lg:grid-cols-2" : ""}`}>
      <BattleDetails key={first.match.id} game={first} onOpen={onOpen} title="기준 경기" />
      {second && <BattleDetails key={second.match.id} game={second} onOpen={onOpen} title="비교 경기" />}
    </div>
  </section>;
}
