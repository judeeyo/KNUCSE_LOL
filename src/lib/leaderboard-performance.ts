import { matchMinutes } from "./game-score";
import type { Lane, Match, PlayerStat } from "./types";

const NEUTRAL = 50;
const RECENT_GAMES = 10;
const RECENT_WEIGHT = 0.2;
const WEIGHTS = { lane: 0.25, combat: 0.5, map: 0.25 };

type Metric = "participation" | "damage" | "deaths" | "late" | "vision" | "turret" | "objective";
type Metrics = Partial<Record<Metric, number>>;
type Component = keyof typeof WEIGHTS;

interface GamePerformance {
  nickname: string;
  role: Lane;
  lane?: number;
  metrics: Metrics;
}

export interface LeaderboardBreakdown {
  score: number;
  lane: number;
  combat: number;
  map: number;
  laneGames: number;
  lateGames: number;
  scoredGames: number;
}

function relative(a: number, b: number, floor: number): number {
  return (a - b) / (a + b + floor);
}

function lanePerformance(player: PlayerStat, opponents: PlayerStat[]): number | undefined {
  if (opponents.length !== 1) return undefined;
  const [opponent] = opponents;
  for (const minute of ["15", "10"] as const) {
    const a = player.phaseStats?.[minute], b = opponent.phaseStats?.[minute];
    if (!a || !b || a.timestamp !== b.timestamp || ![a.gold, b.gold, a.xp, b.xp].every(n => Number.isFinite(n) && n > 0)) continue;
    const gold = relative(a.gold, b.gold, 1000);
    const xp = relative(a.xp, b.xp, 1000);
    const useCs = player.lane !== "support" && player.lane !== "jungle"
      && [a.cs, b.cs].every(n => Number.isFinite(n) && n >= 0);
    const lead = useCs ? 0.6 * gold + 0.25 * xp + 0.15 * relative(a.cs, b.cs, 20) : 0.7 * gold + 0.3 * xp;
    return Math.max(0, Math.min(100, NEUTRAL + 160 * lead));
  }
}

/** 완전한 킬 기록이 있는 경기에서 15분 이후 킬에 관여한 횟수. */
function lateParticipation(players: PlayerStat[]): Map<number, number> | undefined {
  const ids = new Map<number, PlayerStat>();
  for (const player of players) {
    const timeline = player.killTimeline;
    if (!timeline || !Number.isInteger(timeline.participantId) || timeline.participantId < 1
      || timeline.deaths.length !== player.deaths || ids.has(timeline.participantId)) return;
    ids.set(timeline.participantId, player);
  }

  const counts = new Map<number, number>();
  for (const player of players) {
    for (const event of player.killTimeline!.deaths) {
      if (event.timestamp < 900_000 || !event.killer) continue;
      const killer = ids.get(event.killer);
      if (!killer || killer.team === player.team) return;
      for (const id of new Set([event.killer, ...event.assists])) {
        if (ids.get(id)?.team !== killer.team) return;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
  }
  return counts;
}

function matchPerformances(match: Match): GamePerformance[] {
  const minutes = matchMinutes(match);
  if (minutes <= 0) return [];
  const late = minutes >= 20 ? lateParticipation(match.players) : undefined;
  const hasVision = !match.missing?.vision && match.players.some(p => p.visionScore > 0);
  const hasDamage = !match.missing?.damage && match.players.some(p => p.damageDealt > 0);
  const hasTurret = match.players.some(p => (p.turretDamage ?? 0) > 0);
  const hasObjective = match.players.some(p => p.objectiveDamage > 0);
  return match.players.flatMap(p => {
    if (!p.lane) return [];
    const opponents = match.players.filter(q => q.team !== p.team && q.lane === p.lane);
    return [{
      nickname: p.nickname,
      role: p.lane,
      lane: lanePerformance(p, opponents),
      metrics: {
        participation: (p.kills + p.assists) / minutes,
        damage: hasDamage && !p.noDamage ? p.damageDealt / minutes : undefined,
        deaths: p.deaths / minutes,
        late: late && p.killTimeline ? (late.get(p.killTimeline.participantId) ?? 0) / (minutes - 15) : undefined,
        vision: hasVision && !p.noVision ? p.visionScore / minutes : undefined,
        turret: hasTurret && p.turretDamage !== undefined ? p.turretDamage / minutes : undefined,
        objective: hasObjective ? p.objectiveDamage / minutes : undefined,
      },
    }];
  });
}

function median(values: number[]): number | undefined {
  if (values.length < 10) return undefined;
  values.sort((a, b) => a - b);
  return (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2;
}

function buildRoleBaselines(games: GamePerformance[]): Map<Lane, Metrics> {
  const samples = new Map<Lane, Partial<Record<Metric, number[]>>>();
  for (const game of games) {
    const role = samples.get(game.role) ?? {};
    for (const [key, value] of Object.entries(game.metrics) as [Metric, number | undefined][]) {
      if (value !== undefined && Number.isFinite(value) && value >= 0) (role[key] ??= []).push(value);
    }
    samples.set(game.role, role);
  }
  return new Map(Array.from(samples, ([lane, role]) => [
    lane, Object.fromEntries(Object.entries(role).map(([key, values]) => [key, median(values)])),
  ]));
}

function scoreGame(game: GamePerformance, base: Metrics): Record<Component, number> {
  const score = (key: Metric) => {
    const value = game.metrics[key], target = base[key];
    if (value === undefined || !Number.isFinite(value) || target === undefined || target <= 0) return NEUTRAL;
    const direction = key === "deaths" ? -1 : 1;
    return NEUTRAL + 50 * direction * relative(Math.max(0, value), target, target * 0.35);
  };
  const support = game.role === "support";
  const combat = (support ? 0.5 : 0.35) * score("participation")
    + (support ? 0.15 : 0.3) * score("damage")
    + 0.25 * score("deaths") + 0.1 * score("late");
  const map = game.role === "jungle" ? 0.65 * score("objective") + 0.35 * score("vision")
    : support ? score("vision") : 0.65 * score("turret") + 0.35 * score("vision");
  return { lane: game.lane ?? NEUTRAL, combat, map };
}

export function buildLeaderboardPerformance(matches: Match[]): Map<string, LeaderboardBreakdown> {
  const games = matches.flatMap(matchPerformances);
  const baselines = buildRoleBaselines(games);
  const players = new Map<string, GamePerformance[]>();
  for (const game of games) {
    const entries = players.get(game.nickname) ?? [];
    entries.push(game);
    players.set(game.nickname, entries);
  }
  return new Map(Array.from(players, ([nickname, entries]) => {
    const scores = entries.map(game => scoreGame(game, baselines.get(game.role) ?? {}));
    const recent = scores.slice(-RECENT_GAMES);
    const confidence = scores.length / (scores.length + 3);
    const component = (key: Component) => {
      const mean = (group: typeof scores) => group.reduce((sum, s) => sum + s[key], 0) / group.length;
      const weighted = (1 - RECENT_WEIGHT) * mean(scores) + RECENT_WEIGHT * mean(recent);
      return NEUTRAL + confidence * (weighted - NEUTRAL);
    };
    const lane = component("lane"), combat = component("combat"), map = component("map");
    return [nickname, {
      score: WEIGHTS.lane * lane + WEIGHTS.combat * combat + WEIGHTS.map * map,
      lane, combat, map,
      laneGames: entries.filter(game => game.lane !== undefined).length,
      lateGames: entries.filter(game => game.metrics.late !== undefined).length,
      scoredGames: entries.length,
    }];
  }));
}
