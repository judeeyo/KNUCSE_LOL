import { describe, expect, it } from "vitest";
import { keyOf, parseReplays } from "./replay-index";

describe("replay links", () => {
  it("looks up a viewpoint by champion and KDA even when team order differs", () => {
    const key = keyOf({ champion: "비에고", kills: 8, deaths: 3, assists: 9 });
    const result = parseReplays({
      "8510291487": { slots: [0, 7], players: { "Viego/8/3/9": 7 }, highlights: true },
    });
    expect(result["8510291487"].players[key]).toBe(7);
    expect(result["8510291487"].players["Viego/8/3/8"]).toBeUndefined();
  });
  it("does not link unavailable or invalid recordings", () => {
    expect(parseReplays(null)).toEqual({});
    expect(
      parseReplays({
        no: { slots: [0] },
        "1234567": { slots: [] },
        "1234568": { slots: [0, 0, -1, 11], players: { "Shen/2/0/1": 2 } },
      }),
    ).toEqual({ "1234568": { slots: [0], players: {}, highlights: false } });
  });
});
