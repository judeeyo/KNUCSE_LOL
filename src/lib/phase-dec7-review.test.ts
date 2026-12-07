import { readFileSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { rowToMatch, kstDate, type MatchRow } from "./match-normalize";
import { estimateRatings, tierEvidence, validRatingMatch } from "./rating-model";
import { buildPlayerStats, getBalancerPlayers } from "./stats";
import { applyRoleRelativeAwards } from "./mvp";
import type { Group, Match, Member, PlayerStat } from "./types";

it.skipIf(!process.env.DEC7_RATING_DATA)("12월 4일 후보 고정 후의 경기와 다음 평가용 점수를 기록한다", () => {
  const data = JSON.parse(readFileSync(process.env.DEC7_RATING_DATA!, "utf8"));
  const raw = (data.matches as MatchRow[]).filter(r => !r.review_status && !r.excluded_reason);
  const matches = raw.map(rowToMatch).filter(validRatingMatch);
  const members: Member[] = data.members;
  const group = (games: Match[], roster: Member[]): Group => ({
    id: "", name: "", inviteCode: "", createdAt: "", members: roster, matches: games,
  });
  function scores(g: Group, asOf: number, allowManual: boolean) {
    const stats = buildPlayerStats({ ...g, matches: applyRoleRelativeAwards(g.matches) });
    const overrides = Object.fromEntries(stats.flatMap(p => {
      const e = tierEvidence(g, p.nickname, asOf, allowManual);
      return e.priority === 3 && e.tier ? [[p.nickname, e.tier]] : [];
    }));
    return [getBalancerPlayers(stats, overrides), estimateRatings(g, { asOf, allowManual }),
      estimateRatings(g, { asOf, allowManual, includePhase: true })]
      .map(players => new Map(players.map(p => [p.nickname, p.score])));
  }
  const holdout = matches.filter(m => kstDate(m.createdAt) > "2026-12-04" && kstDate(m.createdAt) <= "2026-12-06");
  expect(holdout.length).toBeGreaterThan(0);
  const reports = [false, true].map(useBackfilledPhase => {
    const rows = [...new Set(holdout.map(m => kstDate(m.createdAt)))].sort().flatMap(day => {
      const asOf = Date.parse(day+"T00:00:00+09:00");
      const training = raw.filter(r => kstDate(r.created_at) < day && r.uploaded_at && Date.parse(r.uploaded_at) < asOf)
        .map(r => rowToMatch({ ...r, players: (r.players as PlayerStat[]).map(p => ({
          ...p, phaseStats: useBackfilledPhase ? p.phaseStats : undefined,
          // Rank acquisition and the original upload can differ after backfill.
          soloTier: p.rankObservedAt ? p.soloTier : undefined,
          rankSnapshot: p.rankObservedAt ? p.rankSnapshot : undefined,
        })) })).filter(validRatingMatch);
      const estimates = scores(group(training, []), asOf, false);
      return holdout.filter(m => kstDate(m.createdAt) === day).map(m => {
        const probabilities = [0.5, ...estimates.map(s => {
          const diff = m.players.reduce((sum,p) => sum + (p.team === "blue" ? 1 : -1)*(s.get(p.nickname) ?? 5), 0);
          return 1/(1+Math.exp(-0.4*diff));
        })];
        return { day, y: Number(m.players.find(p => p.team === "blue")!.win), probabilities };
      });
    });
    const metrics = ["50%", "legacy", "context", "phase"].map((model,i) => ({
      model, brier: rows.reduce((s,r) => s+(r.probabilities[i]-r.y)**2,0)/rows.length,
      logLoss: rows.reduce((s,r) => s-Math.log(r.y ? r.probabilities[i] : 1-r.probabilities[i]),0)/rows.length,
    }));
    return { useBackfilledPhase, rows, metrics };
  });
  const asOf = Date.parse("2026-12-07T08:41:33.288Z");
  expect(matches).toHaveLength(71);
  expect(matches.filter(m => m.players.every(p => p.phaseStats?.["10"] && p.phaseStats?.["15"]))).toHaveLength(38);
  const current = scores(group(matches,members),asOf,true);
  const players = [...current[0].keys()].map(nickname => ({
    nickname, legacy:current[0].get(nickname), context:current[1].get(nickname), phase:current[2].get(nickname),
  }));
  writeFileSync(process.env.DEC7_RATING_REPORT || "/tmp/phase-dec7-review.json",JSON.stringify({reports,players},null,2));
});
