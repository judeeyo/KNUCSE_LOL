import { readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { rowToMatch, kstDate, type MatchRow } from "./match-normalize";
import { estimateRatings, phasePerformance, predictBlueWin, tierEvidence, validRatingMatch } from "./rating-model";
import { buildPlayerStats, getBalancerPlayers } from "./stats";
import type { Group, PlayerStat } from "./types";

it("구간 비교는 대칭이며 한쪽 프레임이 없으면 생략한다", () => {
  const a = { lane: "top", phaseStats: { "10": { timestamp: 600000, gold: 4500, xp: 5200, cs: 75 } } } as PlayerStat;
  const b = { lane: "top", phaseStats: { "10": { timestamp: 600000, gold: 4000, xp: 4700, cs: 60 } } } as PlayerStat;
  expect(phasePerformance(a, b)).toBeGreaterThan(0);
  expect(phasePerformance(a, b)).toBeCloseTo(-phasePerformance(b, a)!);
  expect(phasePerformance(a, { ...b, phaseStats: undefined })).toBeNull();
});

it.skipIf(!process.env.RATING_DATA)("구간 후보를 점수 기준 확정일 이후 경기로 비교한다", () => {
  const data = JSON.parse(readFileSync(process.env.RATING_DATA!, "utf8"));
  const raw = (data.matches as MatchRow[]).filter(m => !m.review_status && !m.excluded_reason);
  const matches = raw.map(rowToMatch).filter(validRatingMatch);
  const basicMatches = raw.map(row => rowToMatch({
    ...row, players: (row.players as PlayerStat[]).map(player => ({ ...player, phaseStats: undefined })),
  })).filter(validRatingMatch);
  const group: Group = { id: "", name: "", inviteCode: "", createdAt: "", members: data.members, matches };
  const days = [...new Set(matches.map(m => kstDate(m.createdAt)))].sort().filter(day => day > "2026-11-26");
  const rows = days.flatMap(day => {
    const asOf = Date.parse(`${day}T00:00:00+09:00`);
    const training = { ...group, matches: matches.filter(m => kstDate(m.createdAt) < day) };
    const legacyGroup = { ...group, matches: basicMatches.filter(m => kstDate(m.createdAt) < day) };
    const stats = buildPlayerStats(legacyGroup);
    const tiers = Object.fromEntries(stats.flatMap(p => {
      const e = tierEvidence(training, p.nickname, asOf, false);
      return e.priority === 3 && e.tier ? [[p.nickname, e.tier]] : [];
    }));
    const legacy = getBalancerPlayers(stats, tiers);
    const context = estimateRatings(training, { asOf, allowManual: false });
    const candidate = estimateRatings(training, { asOf, allowManual: false, includePhase: true });
    return matches.filter(m => kstDate(m.createdAt) === day).map(match => {
      const diff = match.players.reduce((sum, p) => sum + (p.team === "blue" ? 1 : -1) *
        (legacy.find(x => x.nickname === p.nickname)?.score ?? 5), 0);
      return { day, y: Number(match.players.find(p => p.team === "blue")!.win),
        predictions: [0.5, 1 / (1 + Math.exp(-0.4 * diff)), predictBlueWin(match, context), predictBlueWin(match, candidate)] };
    });
  });
  expect(rows.length).toBeGreaterThan(0);
  const metrics = ["50%", "legacy", "context-v1", "phase"].map((model, i) => ({
    model,
    brier: rows.reduce((sum, r) => sum + (r.predictions[i] - r.y) ** 2, 0) / rows.length,
    logLoss: rows.reduce((sum, r) => sum - Math.log(r.y ? r.predictions[i] : 1 - r.predictions[i]), 0) / rows.length,
  }));
  const asOf = matches.reduce((latest, m) => Math.max(latest, Date.parse(m.createdAt),
    ...m.players.map(p => Date.parse(p.rankObservedAt ?? "") || 0)), 0) + 1;
  const previous = new Map(estimateRatings(group, { asOf }).map(p => [p.nickname, p.score]));
  const players = estimateRatings(group, { asOf, includePhase: true }).map(p =>
    ({ nickname: p.nickname, before: previous.get(p.nickname), after: p.score }));
  writeFileSync(process.env.RATING_REPORT || "/tmp/phase-rating-report.json", JSON.stringify({ rows, metrics, players }, null, 2));
  console.log(JSON.stringify({ games: rows.length, days, metrics }));
});
