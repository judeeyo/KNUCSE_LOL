import type { BalancerPlayer } from "./stats";
import type { Lane, Match } from "./types";

export const ROTATION_LANES = ["top", "jungle", "mid", "adc", "support"] as const;
type RotationPlayer = { nickname: string; scores: Record<Lane, number> };
type Round = { blue: RotationPlayer[]; red: RotationPlayer[]; gaps: number[] };
export type RotationRound = Round;

function permutations(values: number[]): number[][] {
  return values.length ? values.flatMap((value, i) =>
    permutations(values.filter((_, j) => i !== j)).map(tail => [value, ...tail])) : [[]];
}

const orders = permutations([0, 1, 2, 3, 4]);

export function rotationPlayers(players: BalancerPlayer[], matches: Match[]): RotationPlayer[] {
  return players.map(({ nickname, score }) => {
    const records = matches.filter(m => !m.excludedReason)
      .flatMap(m => m.players.filter(p => p.nickname === nickname && Number.isFinite(p.mvpScore)));
    const mean = records.reduce((sum, p) => sum + p.mvpScore, 0) / (records.length || 1);
    const scores = {} as Record<Lane, number>;
    for (const lane of ROTATION_LANES) {
      const known = records.filter(p => p.lane === lane);
      const adjustment = known.reduce((sum, p) => sum + p.mvpScore - mean, 0) / (known.length + 5);
      scores[lane] = Math.round(Math.max(1, Math.min(10, score + adjustment)) * 100);
    }
    return { nickname, scores };
  });
}

export function balanceRotation(players: RotationPlayer[], history: RotationRound[] = []): RotationRound | null {
  if (players.length !== 10 || new Set(players.map(p => p.nickname)).size !== 10 || history.length >= 3) return null;
  const used = new Map<string, number>();
  for (const round of history) {
    for (const team of [round.blue, round.red]) {
      team.forEach(({ nickname }, lane) => used.set(nickname, (used.get(nickname) ?? 0) | (1 << lane)));
    }
  }
  const options = (team: RotationPlayer[]) => orders
    .filter(order => order.every((i, lane) => !((used.get(team[i].nickname) ?? 0) & (1 << lane))))
    .map(order => {
      const players = order.map(i => team[i]);
      return { players, scores: players.map((p, lane) => p.scores[ROTATION_LANES[lane]]) };
    });

  let best: RotationRound | null = null;
  let bestCost = Infinity;
  let bestTeamGap = Infinity;
  function compare(blue: RotationPlayer[], red: RotationPlayer[]) {
    const right = options(red);
    for (const a of options(blue)) {
      for (const b of right) {
        let cost = 0, totalGap = 0;
        for (let lane = 0; lane < 5; lane++) {
          const diff = a.scores[lane] - b.scores[lane];
          cost += diff * diff;
          totalGap += diff;
        }
        const teamGap = Math.abs(totalGap);
        if (cost > bestCost || (cost === bestCost && teamGap >= bestTeamGap)) continue;
        bestCost = cost;
        bestTeamGap = teamGap;
        best = { blue: a.players, red: b.players, gaps: a.scores.map((score, i) => Math.abs(score - b.scores[i])) };
      }
    }
  }
  if (history.length) {
    compare(history[0].blue, history[0].red);
  } else {
    // 고정된 첫 선수를 블루에 넣어 팀 색만 뒤집힌 동일 편성을 한 번만 계산한다.
    for (let mask = 1; mask < 1024; mask += 2) {
      const blue = players.filter((_, i) => mask & (1 << i));
      if (blue.length === 5) compare(blue, players.filter((_, i) => !(mask & (1 << i))));
    }
  }
  return best;
}
