import { getChampionKey } from "./champions";
import type { PlayerStat } from "./types";

export type Replay = { slots: number[]; players: Record<string, number>; highlights: boolean };
export type ReplayIndex = Record<string, Replay>;
export function keyOf(p: Pick<PlayerStat, "champion" | "kills" | "deaths" | "assists">) {
  return [getChampionKey(p.champion), p.kills, p.deaths, p.assists].join("/");
}

// Ignore malformed entries without breaking the match history page.
export function parseReplays(raw: unknown): ReplayIndex {
  const index: ReplayIndex = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return index;
  for (const [game, entry] of Object.entries(raw)) {
    if (!/^[1-9]\d{6,14}$/.test(game) || !Array.isArray(entry?.slots)) continue;
    const slots = Array.from(
      new Set<number>(
        entry.slots.filter((s: unknown) => typeof s === "number" && Number.isInteger(s) && s >= 0 && s <= 10),
      ),
    );
    if (!slots.length) continue;
    const players: Record<string, number> = {};
    for (const [key, slot] of Object.entries(entry.players || {})) {
      if (
        /^[A-Za-z0-9_]+\/\d+\/\d+\/\d+$/.test(key) &&
        typeof slot === "number" &&
        slot > 0 &&
        slots.includes(slot)
      )
        players[key] = slot;
    }
    index[game] = { slots, players, highlights: entry.highlights === true };
  }
  return index;
}
