import type { RivalGame } from "./rivalry";
import type { PlayerStat } from "./types";

export function topSkirmishes({ a, b, match }: RivalGame) {
  const roster = new Map<number, PlayerStat | null>();
  for (const player of match.players) {
    const id = player.killTimeline?.participantId;
    if (id !== undefined) roster.set(id, roster.has(id) ? null : player);
  }

  const events: { timestamp: number; killer: PlayerStat; victim: PlayerStat; jungler?: PlayerStat }[] = [];
  let complete = true;
  for (const [victim, opponent] of [[a, b], [b, a]]) {
    const log = victim.killTimeline;
    const opponentId = opponent.killTimeline?.participantId;
    if (!log || roster.get(log.participantId) !== victim || !opponentId || roster.get(opponentId) !== opponent) {
      complete = false;
      continue;
    }
    if (log.deaths.length !== victim.deaths) complete = false;
    for (const { killer: killerId, assists, timestamp } of log.deaths) {
      if (killerId === 0 || (killerId !== opponentId && !assists.includes(opponentId))) continue;
      const killer = roster.get(killerId);
      if (!killer) {
        complete = false;
        continue;
      }
      if (killer.team !== opponent.team) continue;
      if (killerId === opponentId && assists.length === 0) {
        events.push({ timestamp, killer, victim });
        continue;
      }
      const participants = [killer, ...assists.map(id => roster.get(id))];
      const jungler = participants.find(p => p?.lane === "jungle" && p.team === opponent.team);
      if (jungler) events.push({ timestamp, killer, victim, jungler });
      else if (participants.some(p => !p?.lane)) complete = false;
    }
  }
  events.sort((x, y) => x.timestamp - y.timestamp);
  const jungleCount = events.filter(event => event.jungler).length;
  const counts = `솔킬 ${events.length - jungleCount}회 · 정글 개입 ${jungleCount}회`;
  const label = complete ? counts : events.length ? `${counts} 확인 · 일부 수집`
    : a.killTimeline || b.killTimeline ? "교전 기록 일부 수집" : "교전 기록 미수집";
  return { events, label };
}
