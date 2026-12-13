import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { rowToMatch, kstDate, type MatchRow } from "./match-normalize";
import { personalPerformance } from "./personal-performance";
import { buildPlayerStats } from "./stats";
import type { Group } from "./types";

it("맞라인 우세는 대칭이고 소표본은 50으로 수축하며 미수집 시야를 제외한다", () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    nickname: String(i), team: i < 5 ? "blue" : "red", kills: 2, assists: 2, deaths: 2,
    cs: 10, gold: i < 5 ? 6000 : 3000, visionScore: 0,
  }));
  const match = rowToMatch({ id: "m", created_at: "", players });
  const scores = personalPerformance([match]);
  expect(scores.size).toBe(10);
  const blue = scores.get("0")!.score;
  expect(blue).toBeGreaterThan(50);
  expect(blue + scores.get("5")!.score).toBeCloseTo(100);
  expect(blue).toBeLessThan(personalPerformance([match, match]).get("0")!.score);
  expect(personalPerformance([{ ...match, excludedReason: "제외" }]).size).toBe(0);
});

it.skipIf(!process.env.RATING_DATA)("경기일 기준 다음 맞라인 골드 비중 우세 검산", () => {
  const raw: MatchRow[] = JSON.parse(readFileSync(process.env.RATING_DATA!, "utf8")).matches;
  const matches = raw.filter(r => !r.review_status && !r.excluded_reason).map(rowToMatch)
    .sort((a,b) => a.createdAt.localeCompare(b.createdAt));
  const days = [...new Set(matches.map(m => kstDate(m.createdAt)))];
  const holdout = days.slice(Math.floor(days.length * 0.8));
  const sinceBaseline = { pairs: 0, legacy: 0, candidate: 0 };
  let correct = 0, n = 0, games = 0;
  for (const day of holdout) {
    const history = matches.filter(m => kstDate(m.createdAt) < day);
    const before = personalPerformance(history);
    // score-v2 역할 평균을 고정한 날 이후에만 기존 점수와 비교한다.
    const legacy = day > "2026-11-26" ? new Map(buildPlayerStats({
      id: "", name: "", inviteCode: "", createdAt: "", members: [], matches: history,
    }).map(p => [p.nickname, p.totalScore])) : null;
    for (const m of matches.filter(m => kstDate(m.createdAt) === day)) {
      games++;
      const blue = m.players.filter(p => p.team === "blue");
      const red = m.players.filter(p => p.team === "red");
      if (blue.length !== 5 || red.length !== 5 || m.players.some(p => !(p.gold > 0))) continue;
      const blueGold = blue.reduce((s,p) => s+p.gold,0), redGold = red.reduce((s,p) => s+p.gold,0);
      for (const p of blue) {
        const peers = red.filter(q => q.lane === p.lane);
        if (!p.lane || peers.length !== 1 || blue.filter(q => q.lane === p.lane).length !== 1) continue;
        const q = peers[0];
        const actual = Math.sign(p.gold * redGold - q.gold * blueGold);
        if (!actual) continue;
        const guess = Math.sign((before.get(p.nickname)?.score ?? 50) - (before.get(q.nickname)?.score ?? 50));
        correct += guess === 0 ? 0.5 : Number(guess === actual);
        if (legacy) {
          const oldGuess = Math.sign((legacy.get(p.nickname) ?? 50) - (legacy.get(q.nickname) ?? 50));
          sinceBaseline.pairs++;
          sinceBaseline.legacy += oldGuess === 0 ? 0.5 : Number(oldGuess === actual);
          sinceBaseline.candidate += guess === 0 ? 0.5 : Number(guess === actual);
        }
        n++;
      }
    }
  }
  const group: Group = { id: "", name: "", inviteCode: "", createdAt: "", members: [], matches };
  const scores = personalPerformance(matches);
  console.log(JSON.stringify({ matches: matches.length, holdout, games, correct, n, sinceBaseline, players: buildPlayerStats(group).map(p =>
    [p.nickname, p.totalScore.toFixed(1), scores.get(p.nickname)?.score.toFixed(1), scores.get(p.nickname)?.games]) }));
  expect(n).toBeGreaterThan(0);
});
