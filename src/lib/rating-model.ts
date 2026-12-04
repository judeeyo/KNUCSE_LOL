import type { Group, Match, PlayerStat } from "./types";
import { parseTierScore } from "./stats";

export const RATING_VERSION = "context-v1";
const DAY = 86_400_000;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const sigmoid = (value: number) => 1 / (1 + Math.exp(-clamp(value, -30, 30)));

export interface RatingEstimate {
  nickname: string;
  score: number;
  baseline: number;
  performanceAdjustment: number;
  outcomeAdjustment: number;
  tier?: string;
  tierSource: string;
  games: number;
  // 경기 수와 티어 확인 여부에 따른 안내값. 통계적 신뢰구간을 의미하지 않는다.
  evidence: "낮음" | "보통";
}
export interface RatingConfig {
  scale: number;
  regularization: number;
  halfLifeDays: number;
}
export const DEFAULT_RATING_CONFIG: RatingConfig = { scale: 0.4, regularization: 2, halfLifeDays: 120 };

/** 손실/기여도 평가에 사용할 수 있는 일관된 5대5 경기만 포함한다. */
export function validRatingMatch(match: Match): boolean {
  if (match.excludedReason || match.players.length !== 10 || new Set(match.players.map((p) => p.nickname)).size !== 10) return false;
  const blue = match.players.filter((p) => p.team === "blue");
  const red = match.players.filter((p) => p.team === "red");
  return blue.length === 5 && red.length === 5 && blue.every((p) => p.win === blue[0].win) &&
    red.every((p) => p.win === red[0].win) && blue[0].win !== red[0].win;
}

function performance(me: PlayerStat, opponent: PlayerStat): number | null {
  const values: number[] = [];
  const compare = (own: number, other: number, smoothing: number, direction = 1) => {
    if (Number.isFinite(own) && Number.isFinite(other) && own >= 0 && other >= 0) {
      values.push(direction * Math.tanh(Math.log((own + smoothing) / (other + smoothing))));
    }
  };
  compare(me.gold, opponent.gold, 1000);
  if (me.lane !== "support") compare(me.cs, opponent.cs, 30);
  compare(me.deaths, opponent.deaths, 3, -1);
  if (!me.noDamage && !opponent.noDamage && me.gold > 0 && opponent.gold > 0) {
    compare(me.damageDealt / me.gold, opponent.damageDealt / opponent.gold, 0.5);
  }
  if (!me.noVision && !opponent.noVision) compare(me.visionScore, opponent.visionScore, 10);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/** 경기 전 점수에는 이미 종료된 경기의 맞라인 기록만 전달한다. */
export function phasePerformance(me: PlayerStat, opponent: PlayerStat): number | null {
  const stages = (["10", "15"] as const).flatMap(minute => {
    const a = me.phaseStats?.[minute];
    const b = opponent.phaseStats?.[minute];
    const target = Number(minute) * 60_000;
    if (!a || !b || a.timestamp !== b.timestamp || Math.abs(a.timestamp - target) > 1500) return [];
    if (![a.gold, b.gold, a.xp, b.xp, a.cs, b.cs].every(Number.isFinite) ||
        Math.min(a.gold, b.gold, a.xp, b.xp) <= 0 || Math.min(a.cs, b.cs) < 0) return [];
    const differences = [
      Math.tanh((a.gold - b.gold) / 1000),
      Math.tanh((a.xp - b.xp) / 1200),
    ];
    if (me.lane !== "support") differences.push(Math.tanh((a.cs - b.cs) / 25));
    return [differences.reduce((sum, delta) => sum + delta, 0) / differences.length];
  });
  return stages.length ? stages.reduce((sum, delta) => sum + delta, 0) / stages.length : null;
}

export function tierEvidence(group: Group, nickname: string, asOf: number, allowManual: boolean) {
  type Observation = { tier?: string; priority: number; source: string; precision: number; date: number };
  const accounts = new Map<string, Observation>();
  for (const match of group.matches) {
    for (const player of match.players) {
      if (player.nickname !== nickname || (!player.rankSnapshot && !player.soloTier)) continue;
      const date = Date.parse(player.rankObservedAt || match.uploadedAt || "");
      if (!Number.isFinite(date) || date > asOf) continue;
      const account = player.puuid || (player.tagLine ? (player.riotGameName || nickname) + "#" + player.tagLine.toLowerCase() : nickname);
      if ((accounts.get(account)?.date ?? -Infinity) >= date) continue;
      const rank = player.rankSnapshot;
      const solo = rank ? rank.soloTier : player.soloTier;
      const recent = asOf - date <= 180 * DAY && new Date(date).getUTCFullYear() === new Date(asOf).getUTCFullYear();
      const priority = solo && recent ? 3 : solo || rank?.previousSoloTier ? 2 : rank?.flexTier ? 1 : 0;
      const precision = priority === 3 ? (rank ? 2.5 : 1.8) : priority === 2 ? 0.8 : 0.3;
      accounts.set(account, {
        tier: solo || rank?.previousSoloTier || rank?.flexTier, date, priority,
        precision: precision * Math.pow(0.5, (asOf - date) / (180 * DAY)),
        source: priority === 3 ? "수집 솔랭" : priority === 2 ? "과거 솔랭" : "자유랭 보조",
      });
    }
  }
  const entries = [...accounts.values()];
  const manual = allowManual ? group.members.find(m => m.nickname === nickname)?.tier : undefined;
  if (manual) entries.push({ tier: manual, priority: 3, date: 0, precision: 2.5, source: "선수 정보 솔랭" });
  const best = entries.filter(e => parseTierScore(e.tier) !== null).sort((a, b) =>
    b.priority - a.priority || parseTierScore(b.tier)! - parseTierScore(a.tier)! || b.date - a.date)[0];
  return best ?? { tier: undefined, priority: 0, source: "티어 미확인", precision: 0.5 };
}

/** 티어 사전정보 + 상대 포지션 대비 작은 기여도 보정 + 팀 승패의 정규화 로지스틱 추정. */
export function estimateRatings(group: Group, options: {
  asOf?: number; allowManual?: boolean; config?: RatingConfig; includePhase?: boolean;
} = {}): RatingEstimate[] {
  const asOf = options.asOf ?? Date.now();
  const config = options.config ?? DEFAULT_RATING_CONFIG;
  const matches = group.matches.filter((m) => validRatingMatch(m) && Date.parse(m.createdAt) < asOf);
  const names = [...new Set([...group.members.map((m) => m.nickname), ...matches.flatMap((m) => m.players.map((p) => p.nickname))])].sort();
  const indices = new Map(names.map((name, i) => [name, i]));
  const counts = names.map(() => 0);
  const contribution = names.map(() => 0);
  const mass = names.map(() => 0);
  const phaseSum = names.map(() => 0);
  const phaseMass = names.map(() => 0);
  const rows = matches.map((match) => {
    const age = Math.max(0, (asOf - Date.parse(match.createdAt)) / DAY);
    const weight = Math.pow(0.5, age / config.halfLifeDays);
    const x = names.map(() => 0);
    for (const p of match.players) {
      const index = indices.get(p.nickname)!;
      x[index] = p.team === "blue" ? 1 : -1;
      counts[index]++;
      const opponents = match.players.filter((q) => q.team !== p.team && q.lane === p.lane);
      const teammates = match.players.filter((q) => q.team === p.team && q.lane === p.lane);
      if (p.lane && opponents.length === 1 && teammates.length === 1) {
        const value = performance(p, opponents[0]);
        if (value !== null) { contribution[index] += value * weight; mass[index] += weight; }
        const phase = options.includePhase ? phasePerformance(p, opponents[0]) : null;
        if (phase !== null) {
          phaseSum[index] += phase * weight;
          phaseMass[index] += weight;
        }
      }
    }
    return { x, weight, y: Number(match.players.find((p) => p.team === "blue")!.win) };
  });
  const evidence = names.map((name) => tierEvidence(group, name, asOf, options.allowManual ?? true));
  const baselines = evidence.map((entry) => parseTierScore(entry.tier) ?? 5);
  // 종료 지표만으로 캐리의 인과관계를 알 수 없어 최대 0.5점으로 제한한다.
  const performanceDeltas = mass.map((weight, i) => 0.5 * contribution[i] / (weight + 12) + (0.5 * phaseSum[i]) / (phaseMass[i] + 12));
  const centers = baselines.map((value, i) => value + performanceDeltas[i]);
  const precision = evidence.map((entry) => entry.precision * config.regularization);
  const ratings = [...centers];
  const curvature = rows.reduce((sum, row) => sum + row.weight * 10 * config.scale ** 2 / 4, 0) + Math.max(...precision, 1);
  for (let iteration = 0; iteration < 600; iteration++) {
    const gradient = ratings.map((value, i) => precision[i] * (value - centers[i]));
    for (const row of rows) {
      const diff = ratings.reduce((sum, value, i) => sum + row.x[i] * value, 0);
      const residual = row.weight * config.scale * (sigmoid(config.scale * diff) - row.y);
      for (let i = 0; i < names.length; i++) gradient[i] += residual * row.x[i];
    }
    let change = 0;
    for (let i = 0; i < names.length; i++) {
      const next = clamp(ratings[i] - gradient[i] / curvature, 1, 10);
      change = Math.max(change, Math.abs(next - ratings[i])); ratings[i] = next;
    }
    if (change < 0.000001) break;
  }
  return names.map((nickname, i) => ({
    nickname, score: ratings[i], baseline: baselines[i], performanceAdjustment: performanceDeltas[i],
    outcomeAdjustment: ratings[i] - centers[i], tier: evidence[i].tier, tierSource: evidence[i].source,
    games: counts[i], evidence: counts[i] >= 20 && evidence[i].tier ? "보통" : "낮음",
  }));
}

export function predictBlueWin(match: Match, estimates: RatingEstimate[], scale = DEFAULT_RATING_CONFIG.scale): number {
  const scores = new Map(estimates.map((entry) => [entry.nickname, entry.score]));
  const diff = match.players.reduce((sum, p) => sum + (p.team === "blue" ? 1 : -1) * (scores.get(p.nickname) ?? 5), 0);
  return sigmoid(scale * diff);
}
