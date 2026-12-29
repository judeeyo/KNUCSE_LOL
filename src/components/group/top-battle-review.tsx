"use client";

import { topSkirmishes } from "@/lib/top-skirmishes";
import { topPlayerColor } from "@/lib/top-player-color";
import { useState } from "react";
import Link from "next/link";
import { MatchupRadar, LaneNotes } from "./top-matchup-stats";
import { ChampionIcon } from "@/components/ui/champion-icon";
import { getChampionSplashUrl } from "@/lib/champions";
import { josa, type RivalGame, type Rivalry } from "@/lib/rivalry";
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
  return <span style={{ color: topPlayerColor((isBlue ? blue : red).nickname) }}>
    {isBlue ? blue.nickname : red.nickname} <strong>+{number.format(Math.abs(left - right))}{unit && ` ${unit}`}</strong> 우세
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

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function SkirmishLog({ game, report }: { game: RivalGame; report: ReturnType<typeof topSkirmishes> }) {
  return <section className="space-y-2 rounded-lg border border-hairline bg-surface-1 p-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h5 className="font-bold text-ink">탑 맞대결 교전</h5>
      <span className="text-xs font-semibold text-ink-muted">{report.label}</span>
    </div>
    {report.events.length > 0 && <ol className="divide-y divide-hairline">
      {report.events.map(({ timestamp, killer, victim, jungler }, index) =>
        <li key={`${timestamp}-${victim.id}-${index}`} className="flex items-center gap-3 py-2">
          <time className="w-10 shrink-0 text-sm font-bold tabular-nums text-ink">{clock(timestamp)}</time>
          <ChampionIcon name={killer.champion} size={28} className="rounded" />
          <span className="min-w-0 break-words">
            <span className="block text-xs font-semibold text-ink-subtle">{jungler ? "정글 개입" : "솔킬"}</span>
            <strong className="block leading-relaxed text-ink">
              <span style={{ color: topPlayerColor(killer.nickname) }}>{josa(killer.nickname, "이", "가")}</span>{" "}
              <span style={{ color: topPlayerColor(victim.nickname) }}>{josa(victim.nickname, "을", "를")}</span> 처치
            </strong>
            {jungler && <span className="block text-xs text-ink-muted">
              {jungler === killer
                ? `탑 어시스트 · ${(victim === game.a ? game.b : game.a).nickname}`
                : `정글 어시스트 · ${jungler.nickname}`}
            </span>}
          </span>
        </li>)}
    </ol>}
  </section>;
}

function BattleDetails({ game, report, onOpen, title }: { game: RivalGame; report: ReturnType<typeof topSkirmishes>; onOpen: () => void; title: string }) {
  const { match } = game;
  const [blue, red] = sides(game);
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
        <strong className="max-w-full break-words text-sm" style={{ color: topPlayerColor(player.nickname) }}>{player.nickname}</strong>
        <span className="text-xs text-white/85">{player.champion} · {player.kills}/{player.deaths}/{player.assists}</span>
      </div>)}
      <span className="relative col-start-2 row-start-1 text-sm font-bold text-ink">VS</span>
    </div>
    <div className="space-y-4 p-3 text-sm text-ink-muted">
      <SkirmishLog game={game} report={report} />
      <div className="grid gap-3 sm:grid-cols-2">
        {minutes.map(minute => {
          const rows = phaseRows(game, minute);
          return <section key={minute} className="rounded-lg border border-hairline bg-surface-1 p-3">
            <h5 className="border-b border-hairline pb-2 font-bold text-ink">{minute}분 라인전</h5>
            {rows.every(row => row.left === undefined && row.right === undefined)
              ? <p className="pt-2 text-xs text-ink-subtle">구간 지표 미수집</p>
              : <dl className="divide-y divide-hairline">{rows.map(({label, left, right, unit}) =>
                <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2 py-2">
                  <dt className="text-xs font-medium">{label}</dt>
                  <dd className="text-right text-sm font-semibold">{leading(blue, red, left, right, unit)}</dd>
                  <dd className="w-full text-right text-xs text-ink-subtle tabular-nums">블루 {score(left)} · 레드 {score(right)}</dd>
                </div>)}</dl>}
          </section>;
        })}
      </div>
      {goldSwing !== undefined && goldSwing !== 0 && <p className="rounded-lg bg-surface-1 p-2 text-xs">
        10~15분 상대 대비 골드 격차가 <strong style={{ color: topPlayerColor((goldSwing > 0 ? blue : red).nickname) }}>
          {goldSwing > 0 ? blue.nickname : red.nickname} 쪽으로 {score(Math.abs(goldSwing), "G")}
        </strong> 움직였습니다.
      </p>}
      <details className="rounded-lg border border-hairline px-2 py-1">
        <summary className="cursor-pointer py-1 font-semibold text-ink">경기 종료 지표</summary>
        <MetricTable blue={blue} red={red} rows={finalRows} />
      </details>
    </div>
  </article>;
}

function PairReview({ pair, onOpen }: { pair: Rivalry; onOpen: () => void }) {
  const [gameId, setGameId] = useState<string | null>(null);
  const games = [...pair.games].reverse();
  const recent = games.slice(0, 5);
  const wins = recent.filter(game => game.aWin).length;
  return <div className="space-y-4 border-t border-hairline bg-surface-1 p-3 sm:p-4">
    <div>
      <h4 className="text-xs font-bold text-mvp">맞대결 브리핑</h4>
      <p className="mt-1 text-base font-bold text-ink">{pair.a.wins === pair.b.wins ? "통산 전적은 동률" :
        `${pair.a.wins > pair.b.wins ? pair.a.nickname : pair.b.nickname}, 통산 ${Math.abs(pair.a.wins - pair.b.wins)}승 차 우세`}</p>
      <p className="mt-1 text-sm text-ink-muted">최근 {recent.length}경기 · {pair.a.nickname} {wins}승, {pair.b.nickname} {recent.length - wins}승
        {pair.streak && pair.streak.count > 1 && ` · ${pair[pair.streak.side].nickname} ${pair.streak.count}연승 중`}</p>
    </div>
    <MatchupRadar pair={pair} />
    <LaneNotes pair={pair} />
    <div>
      <h4 className="mb-2 text-sm font-bold text-ink">경기별 전투록</h4>
      <ul className="divide-y divide-hairline rounded-lg border border-hairline">
        {games.map(game => {
          const expanded = game.match.id === gameId;
          const report = topSkirmishes(game);
          const winner = game.aWin ? game.a : game.b;
          return <li key={game.match.id}>
            <button type="button" aria-expanded={expanded} onClick={() => setGameId(expanded ? null : game.match.id)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-3 text-left hover:bg-surface-2">
              <span className="min-w-0">
                <span className="block text-xs text-ink-subtle">{gameLabel(game)} · {game.a.champion} vs {game.b.champion}</span>
                <strong className="text-sm" style={{ color: topPlayerColor(winner.nickname) }}>{winner.nickname} 팀 승리</strong>
                <span className="ml-2 text-xs text-ink-muted">{report.label}</span>
              </span>
              <span aria-hidden="true" className="text-primary">{expanded ? "−" : "+"}</span>
            </button>
            {expanded && <BattleDetails game={game} report={report} onOpen={onOpen} title="경기 분석" />}
          </li>;
        })}
      </ul>
    </div>
  </div>;
}

export function TopBattleReview({ pairs, onOpen }: { pairs: Rivalry[]; onOpen: () => void }) {
  const [pairKey, setPairKey] = useState<string | null>(null);
  const recent = pairs.flatMap(pair => pair.games).sort((a, b) =>
    Date.parse(b.match.createdAt) - Date.parse(a.match.createdAt) || b.match.id.localeCompare(a.match.id)
  ).slice(0, 4);
  return <section className="space-y-3 px-3 sm:px-4">
    {recent.length > 0 && (
      <section className="space-y-2" aria-label="최근 탑 맞대결">
        <h3 className="text-base font-bold text-ink">최근 탑 맞대결</h3>
        <ul className="divide-y divide-hairline rounded-lg border border-hairline">
          {recent.map(game => {
            const [winner, opponent] = game.aWin ? [game.a, game.b] : [game.b, game.a];
            return (
              <li key={game.match.id}>
                <Link href={`/group/main/match/${game.match.id}`} onClick={onOpen}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm hover:bg-surface-2">
                  <span className="text-xs text-ink-subtle">{gameLabel(game)}</span>
                  <span className="min-w-0 flex-1 basis-48 text-ink-muted">
                    <strong style={{ color: topPlayerColor(winner.nickname) }}>{winner.nickname}</strong> ({winner.champion}) 팀 승리
                    <span className="text-ink-subtle"> · 상대 {opponent.nickname} ({opponent.champion})</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    )}
    <h3 className="text-base font-bold text-ink">대진별 프리뷰</h3>
    {pairs.map(pair => {
      const expanded = pairKey === pair.key;
      return <div key={pair.key} className="overflow-hidden rounded-lg border border-hairline">
        <button type="button" aria-expanded={expanded} onClick={() => setPairKey(expanded ? null : pair.key)}
          style={{ backgroundImage: `linear-gradient(90deg, ${topPlayerColor(pair.a.nickname)}30, transparent 50%, ${topPlayerColor(pair.b.nickname)}30)` }}
          className="grid w-full cursor-pointer grid-cols-[1fr_auto_1fr] items-center gap-x-2 bg-slate-950 px-3 py-3 text-white hover:brightness-125">
          <strong style={{ color: topPlayerColor(pair.a.nickname) }} className="flex min-w-0 flex-wrap items-center justify-end gap-2 break-all text-sm">
            {pair.a.mainChampion && <ChampionIcon name={pair.a.mainChampion} size={28} />}{pair.a.nickname}
          </strong>
          <span className="text-center"><span className="block text-[10px] font-bold tracking-widest text-slate-300">VS</span>
            <span className="font-bold tabular-nums">{pair.a.wins} : {pair.b.wins}</span></span>
          <strong style={{ color: topPlayerColor(pair.b.nickname) }} className="flex min-w-0 flex-wrap items-center gap-2 break-all text-sm">{pair.b.nickname}
            {pair.b.mainChampion && <ChampionIcon name={pair.b.mainChampion} size={28} />}</strong>
          <span className="col-span-3 mt-1 text-xs text-slate-300">{pair.games.length}경기 · {expanded ? "대진 접기 ▴" : "대진 펼치기 ▾"}</span>
        </button>
        {expanded && <PairReview pair={pair} onOpen={onOpen} />}
      </div>;
    })}
  </section>;
}
