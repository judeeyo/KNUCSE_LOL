import type { Match, PlayerStat } from "./types";

const PRIOR_GAMES = 5;

// 상대와 합한 값에서 차이가 차지하는 비율. 양쪽 모두 0이면 비교할 정보가 없다.
function difference(a: number, b: number): number | null {
  return Number.isFinite(a + b) && Math.min(a, b) >= 0 && a + b > 0 ? (a - b) / (a + b) : null;
}

function mean(values: (number | null)[]): number | null {
  const observed = values.filter((v): v is number => v !== null);
  return observed.length ? observed.reduce((sum, v) => sum + v, 0) / observed.length : null;
}

function compare(a: PlayerStat, b: PlayerStat, match: Match): number | null {
  const combat = mean([
    difference(a.kills + a.assists, b.kills + b.assists),
    difference(b.deaths, a.deaths),
    match.missing?.damage || a.noDamage || b.noDamage ? null : difference(a.damageDealt, b.damageDealt),
  ]);
  const economy = mean([
    a.gold > 0 && b.gold > 0 ? difference(a.gold, b.gold) : null,
    a.lane === "support" ? null : difference(a.cs, b.cs),
  ]);
  const vision = match.missing?.vision || a.noVision || b.noVision ? null : difference(a.visionScore, b.visionScore);
  return mean([combat, economy, vision]);
}

export function personalPerformance(matches: Match[]) {
  const totals = new Map<string, { sum: number; games: number }>();
  for (const match of matches) {
    if (match.excludedReason || match.players.length !== 10 || new Set(match.players.map(p => p.nickname)).size !== 10) continue;
    for (const lane of ["top", "jungle", "mid", "adc", "support"] as const) {
      const blue = match.players.filter(p => p.team === "blue" && p.lane === lane);
      const red = match.players.filter(p => p.team === "red" && p.lane === lane);
      if (blue.length !== 1 || red.length !== 1) continue;
      const delta = compare(blue[0], red[0], match);
      if (delta === null) continue;
      for (const [name, value] of [[blue[0].nickname, delta], [red[0].nickname, -delta]] as const) {
        const previous = totals.get(name) ?? { sum: 0, games: 0 };
        totals.set(name, { sum: previous.sum + value, games: previous.games + 1 });
      }
    }
  }
  return new Map(Array.from(totals, ([name, { sum, games }]) =>
    [name, { score: 50 + 50 * sum / (games + PRIOR_GAMES), games }] as const));
}
