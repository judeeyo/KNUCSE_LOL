"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { playerHref } from "@/lib/profile";
import { rememberListPosition } from "@/lib/list-position";
import { StatTable, stickyHead } from "@/components/ui/stat-table";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { ChevronLeft, ChevronRight, Crown } from "lucide-react";
import { activityOf, formatLastPlayed, INACTIVE_DAYS, leaderboardMinGames, rankMomentum, type PlayerStats, type Award } from "@/lib/stats";

type SortKey =
  | "totalScore" | "winRate" | "avgKda" | "csPerMin" | "avgVision"
  | "avgKillParticipation" | "damagePerGold" | "mvpCount" | "gamesPlayed";

const MULTIKILL_LABEL: Record<number, string> = {
  2: "더블킬", 3: "트리플킬", 4: "쿼드라킬", 5: "펜타킬",
};


// 정렬 가능한 헤더 셀 (렌더마다 재생성되지 않도록 컴포넌트 밖에 정의)
function SortTh({
  label, sortKey, title, sortBy, sortAsc, onSort,
}: {
  label: string;
  sortKey: SortKey;
  title?: string;
  sortBy: SortKey;
  sortAsc: boolean;
  onSort: (key: SortKey) => void;
}) {
  return (
    <th
      className="text-center py-3 px-2 cursor-pointer select-none hover:text-ink transition-fast whitespace-nowrap"
      title={title}
      onClick={() => onSort(sortKey)}
    >
      {label}
      <span className={`ml-0.5 text-[9px] ${sortBy === sortKey ? "text-primary" : "text-transparent"}`}>
        {sortBy === sortKey && sortAsc ? "▲" : "▼"}
      </span>
    </th>
  );
}

export function PlayerStatsTab({
  playerStats,
  awards,
  matchCount,
}: {
  playerStats: PlayerStats[];
  awards: Award[];
  matchCount: number;
}) {
  const [showAll, setShowAll] = useState(false);
  // 기준 시각은 탭을 열 때 한 번만 잡는다 (렌더마다 바뀌지 않게)
  const [now] = useState(() => Date.now());
  const [sortBy, setSortBy] = useState<SortKey>("totalScore");
  const [sortAsc, setSortAsc] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<PlayerStats | null>(null);

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(key);
      setSortAsc(false);
    }
  };

  const minGames = leaderboardMinGames(matchCount);
  const qualified = playerStats.filter((p) => p.gamesPlayed >= minGames);
  const hiddenCount = playerStats.length - qualified.length;
  const eligible = showAll ? playerStats : qualified;
  // 미참여 상태는 순위에서만 구분하고 활약 점수는 그대로 표시한다.
  const activity = new Map(eligible.map((p) => [p.nickname, activityOf(p.lastPlayedAt, now)]));
  const valueOf = (p: PlayerStats) => sortBy === "totalScore" ? p.leaderboardScore : p[sortBy];
  const sorted = [...eligible].sort((a, b) => {
    const ia = activity.get(a.nickname)?.inactive ? 1 : 0;
    const ib = activity.get(b.nickname)?.inactive ? 1 : 0;
    if (ia !== ib) return ia - ib;
    if (sortBy === "totalScore" && Boolean(a.leaderboardBreakdown) !== Boolean(b.leaderboardBreakdown)) {
      return a.leaderboardBreakdown ? -1 : 1;
    }
    const diff = valueOf(a) - valueOf(b);
    return sortAsc ? diff : -diff;
  });
  const inactiveCount = sorted.filter((p) => activity.get(p.nickname)?.inactive).length;

  // 상승세/하락세: 최근 폼 추세(momentum) 상위 3명씩만 표기
  const { rising, falling } = rankMomentum(eligible, 3);

  const thProps = { sortBy, sortAsc, onSort: handleSort };

  return (
    <div className="space-y-6">
      {/* Awards — single-card carousel */}
      {awards.length > 0 && <AwardsCarousel awards={awards} />}

      {/* Leaderboard */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="text-xs text-ink-tertiary break-keep">
          📋 리더보드 · {showAll ? `전체 ${playerStats.length}명` : `${minGames}판 이상 ${qualified.length}명`}
          {!showAll && hiddenCount > 0 && <span> (전체 {matchCount}경기의 20% 기준, {hiddenCount}명 숨김)</span>}
        </div>
        {hiddenCount > 0 && (
          <button
            onClick={() => setShowAll((v) => !v)}
            className="text-xs text-primary hover:text-primary-hover cursor-pointer whitespace-nowrap"
          >
            {showAll ? `${minGames}판 이상만 보기` : `전체 ${playerStats.length}명 보기`}
          </button>
        )}
      </div>
      {sorted.some((e) => e.visionGames < e.gamesPlayed || e.damageGames < e.gamesPlayed) && (
        <div className="text-xs text-ink-tertiary">
          시야점수·골드당 딜은 상세 기록이 있는 경기만 표시합니다. 활약 점수에서 미수집 항목은 50점으로 반영합니다.
        </div>
      )}
      <div className="text-xs text-ink-tertiary break-keep">
        {INACTIVE_DAYS}일 이상 참가하지 않은 선수는 맨 아래에 표시합니다. 선수 이름을 누르면 활약 점수 항목을 확인할 수 있습니다.
      </div>
      <StatTable>
            <thead className={stickyHead}>
              <tr className="text-ink-subtle text-xs border-b border-hairline">
                <th className="text-center py-3 px-2 w-10">#</th>
                <th className="text-left py-3 px-3">플레이어</th>
                <SortTh {...thProps} label="경기" sortKey="gamesPlayed" />
                <th className="text-center py-3 px-2 whitespace-nowrap" title={`마지막으로 내전에 참가한 날. ${INACTIVE_DAYS}일 이상이면 맨 아래로 내립니다`}>
                  마지막 참가
                </th>
                <SortTh {...thProps} label="승률" sortKey="winRate" />
                <SortTh {...thProps} label="KDA" sortKey="avgKda" />
                <SortTh {...thProps} label="분당 CS" sortKey="csPerMin" />
                <SortTh {...thProps} label="시야점수" sortKey="avgVision" />
                <SortTh {...thProps} label="킬관여율" sortKey="avgKillParticipation" />
                <SortTh {...thProps} label="골드당 딜" sortKey="damagePerGold" />
                <SortTh {...thProps} label="MVP/ACE" sortKey="mvpCount" />
                <SortTh
                  {...thProps}
                  label="활약 점수"
                  sortKey="totalScore"
                  title="라인전 25%, 전투 50%, 시야·오브젝트 25%. 전체 평균 80%와 최근 10경기 평균 20%를 합산하며, 소표본은 50점에 가깝게 보정합니다."
                />
              </tr>
            </thead>
            <tbody>
              {sorted.map((entry, rank) => {
                const act = activity.get(entry.nickname)!;
                const last = formatLastPlayed(entry.lastPlayedAt, now);
                const firstInactive = act.inactive && rank === sorted.length - inactiveCount;
                return (
                <tr
                  key={entry.nickname}
                  className={`border-b border-hairline/30 hover:bg-surface-2/50 transition-colors cursor-pointer ${act.inactive ? "opacity-60" : ""} ${firstInactive ? "border-t-2 border-t-mvp/40" : ""}`}
                  onClick={() => setSelectedPlayer(entry)}
                >
                  <td className="text-center py-3 px-2">
                    {act.inactive ? (
                      <span className="text-mvp" title={`${INACTIVE_DAYS}일 이상 내전 미참여`}>⚠️</span>
                    ) : (
                      <span className={`font-bold ${rank === 0 ? "rank-1 text-base" : rank === 1 ? "rank-2" : rank === 2 ? "rank-3" : "text-ink-subtle"}`}>
                        {rank + 1}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-ink flex items-center gap-1.5 whitespace-nowrap">
                      {rank === 0 && !act.inactive && <Crown size={14} className="text-gold" />}
                      {entry.nickname}
                      {act.inactive && (
                        <span className="text-[10px] font-semibold text-mvp border border-mvp/40 bg-mvp/10 rounded px-1.5 py-0.5">
                          3개월+ 미참여
                        </span>
                      )}
                      {rising.has(entry.nickname) && (
                        <span title="상승세 (최근 폼 상승)" className="text-sm leading-none">🔥</span>
                      )}
                      {falling.has(entry.nickname) && (
                        <span title="하락세 (최근 폼 하락)" className="text-sm leading-none">💩</span>
                      )}
                    </div>
                  </td>
                  <td className="text-center py-3 px-2 text-ink-muted">
                    <span>{entry.gamesPlayed}</span>
                    <span className="text-ink-subtle text-xs ml-1">({entry.wins}W {entry.losses}L)</span>
                  </td>
                  <td className="text-center py-3 px-2 whitespace-nowrap">
                    <div className={act.inactive ? "text-mvp" : act.factor < 1 ? "text-ink-muted" : "text-ink"}>{last.date}</div>
                    <div className="text-[11px] text-ink-tertiary">{last.ago}</div>
                  </td>
                  <td className="text-center py-3 px-2">
                    <span className={entry.winRate >= 55 ? "text-win font-bold" : entry.winRate < 45 ? "text-lose" : "text-ink"}>
                      {entry.winRate.toFixed(0)}%
                    </span>
                  </td>
                  <td className="text-center py-3 px-2">
                    <span className={entry.avgKda >= 3.5 ? "text-win font-bold" : entry.avgKda < 2 ? "text-lose" : "text-ink"}>
                      {entry.avgKda.toFixed(2)}
                    </span>
                  </td>
                  <td className="text-center py-3 px-2 text-ink">{entry.csPerMin.toFixed(1)}</td>
                  <td className="text-center py-3 px-2 text-ink-muted">
                    {entry.visionGames > 0 ? entry.avgVision.toFixed(1) : <Uncollected />}
                  </td>
                  <td className="text-center py-3 px-2">
                    <span className={entry.avgKillParticipation >= 60 ? "text-win font-semibold" : "text-ink-muted"}>
                      {entry.avgKillParticipation.toFixed(0)}%
                    </span>
                  </td>
                  <td className="text-center py-3 px-2">
                    {entry.damageGames === 0 ? (
                      <Uncollected />
                    ) : entry.damagePerGold > 0 ? (
                      <span className={entry.damagePerGold >= 1.5 ? "text-win font-semibold" : "text-ink-muted"}>
                        {entry.damagePerGold.toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-ink-subtle">-</span>
                    )}
                  </td>
                  <td className="text-center py-3 px-2">
                    <div className="flex items-center justify-center gap-1">
                      {entry.mvpCount > 0 && <Badge variant="mvp">{entry.mvpCount}</Badge>}
                      {entry.aceCount > 0 && <Badge variant="ace">{entry.aceCount}</Badge>}
                      {entry.mvpCount === 0 && entry.aceCount === 0 && <span className="text-ink-subtle">-</span>}
                    </div>
                  </td>
                  <td className="text-center py-3 px-2">
                    <span className="font-bold text-primary">
                      {entry.leaderboardBreakdown ? entry.leaderboardScore.toFixed(1) : "-"}
                    </span>
                  </td>
                </tr>
                );
              })}
            </tbody>
      </StatTable>

      {/* Player Detail Modal */}
      <Modal
        open={!!selectedPlayer}
        onClose={() => setSelectedPlayer(null)}
        title={selectedPlayer?.nickname}
        className="max-w-2xl"
      >
        {selectedPlayer && (
          <>
            <Link
              href={playerHref(selectedPlayer.nickname)}
              onClick={() => rememberListPosition("players")}
              className="mb-4 flex items-center justify-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm font-medium text-primary hover:bg-primary/15 transition-fast"
            >
              경기 기록·승률 추이·상대 전적 보기 <ChevronRight size={14} />
            </Link>
            <PlayerDetail player={selectedPlayer} />
          </>
        )}
      </Modal>
    </div>
  );
}

function AwardsCarousel({ awards }: { awards: Award[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || awards.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % awards.length);
    }, 3500);
    return () => clearInterval(timer);
  }, [paused, awards.length]);

  const go = (delta: number) =>
    setIndex((i) => (i + delta + awards.length) % awards.length);

  return (
    <div className="space-y-2">
      <div className="text-xs text-ink-tertiary">🏅 어워즈 · 최근 20경기 기준 (경기가 쌓일수록 갱신)</div>
      <div
        className="relative rounded-lg bg-surface-1 border border-hairline overflow-hidden"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {awards.map((award) => (
            <div
              key={award.title}
              className="w-full shrink-0 flex items-center justify-center gap-4 px-12 pt-4 pb-6"
            >
              <span className="text-3xl shrink-0">{award.emoji}</span>
              <div className="min-w-0">
                <div className="text-xs text-ink-subtle">{award.title}</div>
                <div className="text-base font-semibold text-ink truncate">{award.player}</div>
                <div className="text-xs text-ink-muted">{award.value}</div>
              </div>
            </div>
          ))}
        </div>

        {awards.length > 1 && (
          <>
            <button
              onClick={() => go(-1)}
              aria-label="이전 어워즈"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-ink-subtle hover:text-ink hover:bg-surface-2 transition-fast cursor-pointer"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => go(1)}
              aria-label="다음 어워즈"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-ink-subtle hover:text-ink hover:bg-surface-2 transition-fast cursor-pointer"
            >
              <ChevronRight size={16} />
            </button>
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
              {awards.map((award, i) => (
                <button
                  key={award.title}
                  onClick={() => setIndex(i)}
                  aria-label={award.title}
                  className={`w-1.5 h-1.5 rounded-full transition-fast cursor-pointer ${
                    i === index ? "bg-primary" : "bg-ink-subtle/30 hover:bg-ink-subtle/60"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function PlayerDetail({ player }: { player: PlayerStats }) {
  const [showAllChamps, setShowAllChamps] = useState(false);
  const performance = player.leaderboardBreakdown;

  return (
    <div className="space-y-4">
      {/* Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MiniStat label="경기" value={`${player.gamesPlayed}`} />
        <MiniStat label="승률" value={`${player.winRate.toFixed(0)}%`} color={player.winRate >= 50 ? "text-win" : "text-lose"} />
        <MiniStat label="KDA" value={player.avgKda.toFixed(2)} color={player.avgKda >= 3 ? "text-win" : undefined} />
        <MiniStat label="MVP" value={`${player.mvpCount}`} color="text-gold" />
      </div>

      {performance && (
        <section aria-label="활약 점수 구성" className="space-y-2 border-t border-hairline pt-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MiniStat label="활약 점수" value={performance.score.toFixed(1)} color="text-primary" />
            <MiniStat label="라인전 25%" value={performance.lane.toFixed(1)} />
            <MiniStat label="전투 50%" value={performance.combat.toFixed(1)} />
            <MiniStat label="시야·오브젝트 25%" value={performance.map.toFixed(1)} />
          </div>
          <p className="text-xs text-ink-tertiary">
            라인전은 같은 포지션 상대의 10·15분 골드·경험치·CS와 비교합니다. 전투는 분당 딜·킬 관여·데스, 시야·오브젝트는 포지션별 시야와 포탑·오브젝트 피해를 반영합니다.
          </p>
          <p className="text-xs text-ink-tertiary">
            점수 산정 {performance.scoredGames}경기 · 라인전 기록 {performance.laneGames}경기 · 15분 이후 킬 관여 기록 {performance.lateGames}경기
          </p>
        </section>
      )}

      {/* Avg Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MiniStat label="평균 K/D/A" value={`${player.avgKills.toFixed(1)} / ${player.avgDeaths.toFixed(1)} / ${player.avgAssists.toFixed(1)}`} />
        <MiniStat label="분당 CS" value={player.csPerMin.toFixed(1)} />
        <MiniStat label="분당 골드" value={`${Math.round(player.goldPerMin).toLocaleString()}`} />
        <MiniStat label="킬관여율" value={`${player.avgKillParticipation.toFixed(0)}%`} color={player.avgKillParticipation >= 60 ? "text-win" : undefined} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <MiniStat label="시야점수" value={player.visionGames > 0 ? player.avgVision.toFixed(1) : "미수집"} />
        <MiniStat label="골드당 딜" value={player.damageGames === 0 ? "미수집" : player.damagePerGold > 0 ? player.damagePerGold.toFixed(2) : "-"} color={player.damagePerGold >= 1.5 ? "text-win" : undefined} />
        <MiniStat label="평균 포탑딜" value={player.damageGames === 0 ? "미수집" : player.avgTurretDamage > 0 ? Math.round(player.avgTurretDamage).toLocaleString() : "-"} />
        <MiniStat label="선취점" value={player.firstBloodCount > 0 ? `${player.firstBloodCount}회` : "-"} />
        <MiniStat
          label="최대 멀티킬"
          value={player.bestMultiKill >= 2 ? MULTIKILL_LABEL[player.bestMultiKill] : "-"}
          color={player.bestMultiKill >= 4 ? "text-mvp" : undefined}
        />
      </div>

      {/* Recent form */}
      <div>
        <div className="text-xs text-ink-subtle mb-2">최근 전적</div>
        <div className="flex gap-1">
          {player.recentMatches.map((m, i) => (
            <div
              key={i}
              className={`w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold ${
                m.win ? "bg-win/20 text-win" : "bg-lose/20 text-lose"
              }`}
            >
              {m.win ? "W" : "L"}
            </div>
          ))}
        </div>
      </div>

      {/* Lane stats */}
      {player.laneStats.length > 0 && (
        <div>
          <div className="text-xs text-ink-subtle mb-2">라인별 전적</div>
          <div className="grid grid-cols-5 gap-1.5">
            {player.laneStats.map((ls) => (
              <div key={ls.lane} className="bg-surface-1/50 rounded-lg p-2 text-center">
                <div className="text-xs mb-0.5">
                  {{ top: "🛡️", jungle: "🌿", mid: "🔥", adc: "🏹", support: "💚" }[ls.lane]}
                </div>
                <div className={`text-xs font-bold ${ls.winRate >= 50 ? "text-win" : "text-lose"}`}>
                  {ls.winRate.toFixed(0)}%
                </div>
                <div className="text-[10px] text-ink-subtle">{ls.games}판</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Champion pool */}
      {player.champions.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs text-ink-subtle">챔피언 풀</div>
            <div className="text-xs text-ink-subtle">
              사용한 챔피언 <span className="text-ink-muted font-semibold">{player.champions.length}</span>개
            </div>
          </div>
          <div className="space-y-1.5">
            {(showAllChamps ? player.champions : player.champions.slice(0, 5)).map((c) => (
              <div
                key={c.champion}
                className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-surface-1/50 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="font-medium text-ink w-20 truncate">{c.champion}</span>
                  <span className="text-ink-subtle text-xs">{c.games}판</span>
                </div>
                <div className="flex items-center gap-4">
                  <span className={`text-xs ${c.winRate >= 50 ? "text-win" : "text-lose"}`}>
                    {c.winRate.toFixed(0)}%
                  </span>
                  <span className="text-ink-muted text-xs">
                    {c.avgKills.toFixed(1)}/{c.avgDeaths.toFixed(1)}/{c.avgAssists.toFixed(1)}
                  </span>
                  <span className="text-xs text-ink-subtle">KDA {c.avgKda.toFixed(2)}</span>
                </div>
              </div>
            ))}
          </div>
          {player.champions.length > 5 && (
            <button
              onClick={() => setShowAllChamps((v) => !v)}
              className="mt-2 w-full text-center text-xs text-ink-subtle hover:text-ink py-1.5 rounded-lg bg-surface-1/30 hover:bg-surface-1/50 transition-fast cursor-pointer"
            >
              {showAllChamps ? "접기" : `더보기 (${player.champions.length - 5}개 더)`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="bg-surface-1/50 rounded-lg p-2.5 text-center">
      <div className="text-[10px] text-ink-subtle uppercase tracking-wider break-keep">{label}</div>
      <div className={`font-bold text-sm mt-0.5 ${color || "text-ink"}`}>{value}</div>
    </div>
  );
}

/** 수집되지 않은 지표 표시 (0 과 구분) */
function Uncollected() {
  return <span className="text-ink-tertiary text-xs whitespace-nowrap" title="이 선수의 경기에서는 수집되지 않은 지표입니다">미수집</span>;
}
