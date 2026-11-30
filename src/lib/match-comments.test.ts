import { expect, it } from "vitest";
import { attachMatchComments, MATCH_COMMENTS } from "./match-comments";
import type { Match } from "./types";

it("최근 통계 경기 다섯 개에 수기평을 우선하고 나머지는 최신 기록으로 계산한다", () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    nickname: `p${i}`, champion: "아리", kills: i, deaths: 2, assists: 1, win: i < 5, team: i < 5 ? "blue" : "red",
  }));
  const matches = Array.from({ length: 7 }, (_, i) => ({
    id: String(i), createdAt: `2026-01-0${i + 1}`, players, excludedReason: i === 6 ? "제외" : undefined,
  })) as Match[];
  matches[3].id = Object.keys(MATCH_COMMENTS)[0];
  const result = attachMatchComments(matches);
  expect(result.filter(m => m.comment)).toHaveLength(5);
  expect(result[0].comment).toBeUndefined();
  expect(result[6].comment).toBeUndefined();
  expect(result[3].comment).toBe(MATCH_COMMENTS[matches[3].id].text);
  expect(result[5].comment).toContain("10 대 35");
});
