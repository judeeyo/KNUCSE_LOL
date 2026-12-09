"use client";

import { useEffect, useRef, useState } from "react";
import { Check, RotateCw } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LANE_LABEL } from "@/lib/profile";
import { balanceRotation, rotationPlayers, ROTATION_LANES, type RotationRound } from "@/lib/lane-rotation";
import type { BalancerPlayer } from "@/lib/stats";
import type { Match } from "@/lib/types";

export function LaneRotationCard({ players, selected, labels, matches, onToggle }: {
  players: BalancerPlayer[];
  selected: Set<string>;
  labels: Record<string, string>;
  matches: Match[];
  onToggle: (nickname: string) => void;
}) {
  const [rounds, setRounds] = useState<RotationRound[]>([]);
  const [view, setView] = useState(0);
  const [error, setError] = useState(false);
  const [running, setRunning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);
  const candidates = players.filter(p => selected.has(p.nickname));
  const round = rounds[view];

  function nextRound() {
    if (timer.current !== null) return;
    setRunning(true);
    setError(false);
    timer.current = setTimeout(() => {
      const first = rounds[0];
      const pool = first ? [...first.blue, ...first.red] : rotationPlayers(candidates, matches);
      const next = balanceRotation(pool, rounds);
      if (next) {
        setView(rounds.length);
        setRounds([...rounds, next]);
      } else {
        setError(true);
      }
      timer.current = null;
      setRunning(false);
    }, 80);
  }

  return <Card className="space-y-4 border-primary/40">
    <header>
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-ink">
        3판 라인 돌리기 <span className="rounded border border-primary/40 px-1.5 py-0.5 text-xs font-medium text-primary">BETA</span>
      </h2>
      <p className="mt-1 break-keep text-sm text-ink-muted">종합점수로 5대5 팀을 나눕니다. 팀은 3판 동안 고정하고, 라인은 앞선 판과 겹치지 않게 섞습니다.</p>
    </header>

    {!round && <>
      <h3 className="text-sm font-semibold">참가자 {candidates.length}/10명</h3>
      <div role="group" aria-label="라인 돌리기 참가자" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
        {players.map(player => {
          const name = player.nickname;
          const active = selected.has(name);
          return <button key={name} type="button" aria-pressed={active} disabled={running || (!active && candidates.length >= 10)}
            onClick={() => onToggle(name)}
            className={`flex min-h-11 min-w-0 items-center gap-1 rounded-lg border px-2 py-1.5 text-left text-xs disabled:opacity-40 ${active ? "border-primary bg-primary/15 text-ink" : "border-hairline text-ink-muted"}`}>
            {active && <Check size={14} aria-hidden="true" className="shrink-0 text-primary" />}
            <span className="min-w-0 [overflow-wrap:anywhere]">{labels[name] ?? name}</span>
          </button>;
        })}
      </div>
    </>}

    {round && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span role="status" className="text-sm font-semibold">팀 고정 · {rounds.length}/3판 편성</span>
        <div role="group" aria-label="편성된 경기" className="flex flex-wrap gap-1">
          {rounds.map((_, i) => <Button key={i} type="button" size="sm" variant={view === i ? "primary" : "secondary"}
            className="min-h-11" aria-pressed={view === i} onClick={() => setView(i)}>{i + 1}판</Button>)}
        </div>
      </div>
      <p className="text-xs text-ink-muted">이 3판은 1판을 짤 때의 참가자와 점수를 사용합니다. 새 참가자나 점수 설정을 쓰려면 새 편성을 눌러 주세요.</p>
      <p className="text-sm tabular-nums text-ink-muted">
        종합점수 합계 · <span className="text-blue-300">블루 {(round.blue.reduce((sum, p) => sum + p.overall, 0) / 100).toFixed(2)}</span>
        {" / "}<span className="text-red-300">레드 {(round.red.reduce((sum, p) => sum + p.overall, 0) / 100).toFixed(2)}</span>
      </p>
      <h3 className="text-sm font-semibold">배정된 라인별 점수</h3>
      <table className="w-full table-fixed text-xs sm:text-sm">
        <caption className="sr-only">{view + 1}판 라인별 편성과 점수</caption>
        <thead className="text-ink-muted"><tr>
          <th scope="col" className="w-[16%] text-left">라인</th>
          <th scope="col" className="text-left text-blue-300">블루팀</th>
          <th scope="col" className="text-left text-red-300">레드팀</th>
          <th scope="col" className="w-[15%] text-right">격차</th>
        </tr></thead>
        <tbody>
          {ROTATION_LANES.map((lane, i) => <tr key={lane} className="border-t border-hairline">
            <th scope="row" className="py-2 pr-1 text-left font-medium [overflow-wrap:anywhere]">{LANE_LABEL[lane]}</th>
            {[round.blue[i], round.red[i]].map(player => <td key={player.nickname} className="py-2 pr-1 align-top">
              <span className="block [overflow-wrap:anywhere]">{labels[player.nickname] ?? player.nickname}</span>
              <span className="tabular-nums text-ink-muted">{(player.scores[lane] / 100).toFixed(2)}</span>
            </td>)}
            <td className="py-2 text-right tabular-nums">{(round.gaps[i] / 100).toFixed(2)}</td>
          </tr>)}
        </tbody>
      </table>
      <details className="text-xs text-ink-muted">
        <summary className="cursor-pointer py-2">점수 계산 기준</summary>
        <p className="break-keep">선택한 점수 모델에 선수 본인의 라인별 경기 점수 차이를 반영합니다. 기록이 적으면 보정폭을 줄이고, 기록이 없으면 기본 점수를 씁니다. 라인 점수와 격차는 배정이 끝난 뒤 비교용으로만 표시합니다.</p>
      </details>
    </>}

    <div className="flex flex-wrap items-center gap-2">
      {rounds.length < 3 && <Button type="button" className="min-h-11"
        disabled={running || (!round && candidates.length !== 10)} onClick={nextRound}>
        {round && <RotateCw size={16} aria-hidden="true" />}
        {running ? "편성 중…" : round ? `라인 돌리기 · 다음 ${rounds.length + 1}판` : "팀과 라인 짜기"}
      </Button>}
      {!round && candidates.length < 10 && <span className="text-xs text-ink-muted">{10 - candidates.length}명 더 선택해 주세요.</span>}
      {rounds.length === 3 && <span className="text-sm font-semibold">3판 편성 완료</span>}
      {round && <Button type="button" className="min-h-11" variant="secondary" disabled={running} onClick={() => {
        setRounds([]);
        setError(false);
      }}>새 편성</Button>}
    </div>
    {error && <p role="alert" className="text-sm text-lose">라인을 배정하지 못했습니다. {round ? "새 편성으로 다시 시작해 주세요." : "참가자 선택을 확인해 주세요."}</p>}
  </Card>;
}
