import { describe, expect, it } from "vitest";
import { balanceRotation, ROTATION_LANES, type RotationRound } from "./lane-rotation";

describe("3판 라인 돌리기", () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    nickname: `선수 ${i}`,
    scores: { top: 350 + i * 20, jungle: 400 + i * 25, mid: 500 - i * 15, adc: 390 + i * 30, support: 440 - i * 10 },
  }));

  it("첫 판에 전원 편성하고 두 번째와 세 번째 판에 팀과 선수별 라인 이력을 지킨다", () => {
    const rounds: RotationRound[] = [];
    for (let i = 0; i < 3; i++) {
      const result = balanceRotation(players, rounds);
      expect(result).not.toBeNull();
      rounds.push(result!);
    }
    expect(new Set([...rounds[0].blue, ...rounds[0].red])).toEqual(new Set(players));
    for (const side of ["blue", "red"] as const) {
      for (const round of rounds) expect(new Set(round[side])).toEqual(new Set(rounds[0][side]));
      for (const player of rounds[0][side]) {
        expect(new Set(rounds.map(round => round[side].indexOf(player))).size).toBe(3);
      }
    }
    expect(balanceRotation(players, rounds)).toBeNull();
  });

  it("가능하면 다섯 맞라인 점수를 모두 동일하게 배정한다", () => {
    const paired = players.map((player, i) => ({
      ...player,
      scores: Object.fromEntries(ROTATION_LANES.map(lane => [lane, 300 + Math.floor(i / 2) * 100])) as typeof player.scores,
    }));
    expect(balanceRotation(paired)?.gaps).toEqual([0, 0, 0, 0, 0]);
    expect(balanceRotation(paired.slice(0, 9))).toBeNull();
  });
});
