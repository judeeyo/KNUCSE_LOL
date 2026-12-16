import type { BalancerPlayer } from "./stats";
import type { Lane, Match } from "./types";

export const ROTATION_LANES = ["top", "jungle", "mid", "adc", "support"] as const;
export const MAX_ROTATION_ROUNDS = ROTATION_LANES.length;

type RotationPlayer = { nickname: string; overall: number; scores: Record<Lane, number> };
type FixedTeams = Pick<RotationRound, "blue" | "red">;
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
    return { nickname, overall: Math.round(score * 100), scores };
  });
}

export function existingRotationRound(blue: BalancerPlayer[], red: BalancerPlayer[], matches: Match[]): RotationRound | null {
  const ordered = (team: BalancerPlayer[]) => ROTATION_LANES.map(lane => team.find(player => player.assignedLane === lane));
  const orderedBlue = ordered(blue);
  const orderedRed = ordered(red);
  if (!orderedBlue.every(p => p !== undefined) || !orderedRed.every(p => p !== undefined)) return null;
  return rotationRound(rotationPlayers(orderedBlue, matches), rotationPlayers(orderedRed, matches));
}

export function balanceRotation(
  players: RotationPlayer[], history: RotationRound[] = [], random = Math.random, fixed?: FixedTeams,
): RotationRound | null {
  if (players.length !== 10 || new Set(players.map(p => p.nickname)).size !== 10 || history.length >= MAX_ROTATION_ROUNDS) return null;

  const used = new Map<string, number>();
  for (const round of history) {
    for (const team of [round.blue, round.red]) {
      team.forEach(({ nickname }, lane) => used.set(nickname, (used.get(nickname) ?? 0) | (1 << lane)));
    }
  }
  const assign = (team: RotationPlayer[]) => {
    const available = orders.filter(order =>
      order.every((i, lane) => !((used.get(team[i].nickname) ?? 0) & (1 << lane))));
    return available[Math.floor(random() * available.length)]?.map(i => team[i]);
  };

  let blueTeam = history[0]?.blue ?? fixed?.blue;
  let redTeam = history[0]?.red ?? fixed?.red;
  if (fixed) {
    const names = new Set([...fixed.blue, ...fixed.red].map(p => p.nickname));
    if (fixed.blue.length !== 5 || fixed.red.length !== 5 || names.size !== 10 ||
      players.some(p => !names.has(p.nickname))) return null;
  }
  if (!blueTeam || !redTeam) {
    const total = players.reduce((sum, p) => sum + p.overall, 0);
    let bestGap = Infinity;
    // 팀 색만 뒤집힌 동일 편성은 한 번만 계산한다.
    for (let mask = 1; mask < 1024; mask += 2) {
      const blue = players.filter((_, i) => mask & (1 << i));
      if (blue.length !== 5) continue;
      const gap = Math.abs(2 * blue.reduce((sum, p) => sum + p.overall, 0) - total);
      if (gap >= bestGap) continue;
      bestGap = gap;
      blueTeam = blue;
      redTeam = players.filter((_, i) => !(mask & (1 << i)));
    }
  }

  if (!blueTeam || !redTeam) return null;
  const blue = assign(blueTeam);
  const red = assign(redTeam);
  if (!blue || !red) return null;
  return rotationRound(blue, red);
}

function rotationRound(blue: RotationPlayer[], red: RotationPlayer[]): RotationRound {
  const gaps = ROTATION_LANES.map((lane, i) => Math.abs(blue[i].scores[lane] - red[i].scores[lane]));
  return { blue, red, gaps };
}
