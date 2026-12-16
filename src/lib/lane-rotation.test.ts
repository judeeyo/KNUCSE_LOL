import { describe, expect, it } from "vitest";
import { balanceRotation, existingRotationRound, ROTATION_LANES, type RotationRound } from "./lane-rotation";

describe("5판 라인 돌리기", () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    nickname: `선수 ${i}`,
    overall: 300 + Math.floor(i / 2) * 100,
    scores: { top: 350 + i * 20, jungle: 400 + i * 25, mid: 500 - i * 15, adc: 390 + i * 30, support: 440 - i * 10 },
  }));

  it("첫 판에 전원 편성하고 이후 네 판에 팀과 선수별 라인 이력을 지킨다", () => {
    const rounds: RotationRound[] = [];
    for (let i = 0; i < 5; i++) {
      const result = balanceRotation(players, rounds);
      expect(result).not.toBeNull();
      rounds.push(result!);
    }
    expect(new Set([...rounds[0].blue, ...rounds[0].red])).toEqual(new Set(players));
    for (const side of ["blue", "red"] as const) {
      for (const round of rounds) expect(new Set(round[side])).toEqual(new Set(rounds[0][side]));
      for (const player of rounds[0][side]) {
        expect(new Set(rounds.map(round => round[side].indexOf(player))).size).toBe(5);
      }
    }
    expect(balanceRotation(players, rounds)).toBeNull();
  });

  it("직접 지정한 팀과 밸런스의 기존 라인 배정을 유지한다", () => {
    const fixed = { blue: players.slice(0, 5), red: players.slice(5) };
    const manual = balanceRotation(players, [], () => 0.5, fixed)!;
    expect(new Set(manual.blue)).toEqual(new Set(fixed.blue));
    expect(new Set(manual.red)).toEqual(new Set(fixed.red));

    const withLanes = (team: typeof players) => team.map((p, i) => ({
      nickname: p.nickname,
      score: p.overall / 100,
      gamesPlayed: 1,
      winRate: 0,
      avgKda: 0,
      preferredLanes: [],
      assignedLane: ROTATION_LANES[i],
    }));
    const first = existingRotationRound(withLanes(fixed.blue), withLanes(fixed.red), [])!;
    expect(first.blue.map(p => p.nickname)).toEqual(fixed.blue.map(p => p.nickname));
    expect(first.red.map(p => p.nickname)).toEqual(fixed.red.map(p => p.nickname));
    const next = balanceRotation([...first.blue, ...first.red], [first])!;
    for (const side of ["blue", "red"] as const) {
      expect(next[side].every((p, lane) => p.nickname !== first[side][lane].nickname)).toBe(true);
    }
  });

  it("종합점수로 팀을 정하고, 라인 점수는 배정 이후 격차에만 반영한다", () => {
    const original = balanceRotation(players, [], () => 0.5)!;
    const altered = players.map(p => ({ ...p, scores: { ...p.scores, top: p.overall * 20 } }));
    const changed = balanceRotation(altered, [], () => 0.5)!;
    for (const side of ["blue", "red"] as const) {
      expect(changed[side].map(p => p.nickname)).toEqual(original[side].map(p => p.nickname));
    }
    expect(changed.blue.reduce((sum, p) => sum + p.overall, 0))
      .toBe(changed.red.reduce((sum, p) => sum + p.overall, 0));
    expect(changed.gaps).toEqual(ROTATION_LANES.map((lane, i) =>
      Math.abs(changed.blue[i].scores[lane] - changed.red[i].scores[lane])));
    expect(changed.gaps).not.toEqual(original.gaps);
    expect(balanceRotation(players.slice(0, 9))).toBeNull();
  });
});
