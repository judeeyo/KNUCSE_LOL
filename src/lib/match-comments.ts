import type { Match } from "./types";

// 경기 한줄평 (경기 상세 맨 아래에 표시).
// Claude 가 경기 기록(KDA·딜·오브젝트·시간)을 보고 직접 쓴 문장이며, 자동 생성이 아니다.
// 원칙: 기록에 있는 사실만, 사람을 깎아내리는 말은 쓰지 않는다. 키 = 경기 id (matches.id).
// 새 한줄평은 최근 경기부터 추가 (사용자 요청 2026-11-26: "최근 5게임만").
export interface MatchComment {
  text: string;
  writtenAt: string; // YYYY-MM-DD
}

export const MATCH_COMMENTS: Record<string, MatchComment> = {
  // 11/26 00:00 · 31:57 · 블루 승 27:12
  "bacb1204-1bab-4749-a504-eb21f371860e": {
    text: "용 4개·바론 2개를 쓸어 담은 블루의 완승. 퍼스트 블러드로 시작한 Eddie 카이사가 12킬로 앞장섰고, 레드 우효원 카밀은 0데스에 이 판 최고 딜(3.5만)을 넣고도 흐름을 혼자 되돌리진 못했다.",
    writtenAt: "2026-11-26",
  },
  // 11/25 23:20 · 26:02 · 블루 승 27:12
  "2e50da28-451d-4cae-b564-ef64e72a0961": {
    text: "26분 속전속결. DoYouKnowIMO 쉔의 퍼스트 블러드로 문을 열고 메이타 진이 1데스(5/1/10)로 깔끔하게 마무리했다. 레드는 윤호형 마스터 이가 8킬로 버텼지만 용을 하나도 챙기지 못했다.",
    writtenAt: "2026-11-26",
  },
  // 11/25 22:17 · 51:01 · 블루 승 29:27
  "fd200f20-e60c-4835-a0ce-5fc8e7283a92": {
    text: "51분 대혈전. 킬은 29:27로 팽팽했고 딜은 오히려 레드가 더 넣었지만, 바론 3개를 가져간 블루가 포탑 12개를 밀고 끝냈다. 메이타 아펠리오스 16킬(트리플 킬) 대 seed123 유나라 13킬, 원딜 맞대결이 명승부.",
    writtenAt: "2026-11-26",
  },
  // 11/20 00:02 · 25:34 · 레드 승 30:5
  "97f28bb9-50c8-4460-9667-1a518a598f02": {
    text: "포탑 10:0, 킬 30:5의 일방적인 한 판. 윤호형 벨베스가 9/0/9 노데스로 판을 짰고, 레드 탑·정글·서폿 셋이 한 번도 죽지 않은 채 25분 만에 끝냈다.",
    writtenAt: "2026-11-26",
  },
  // 11/19 23:11 · 39:57 · 블루 승 23:27
  "ab5d8439-9779-4f85-86fa-0d77160f1e5d": {
    text: "킬(23:27)도 딜도 레드가 앞섰지만 용 4개를 챙긴 블루가 40분 만에 이겼다. 우효원 레넥톤이 탑을 잡았고(6/2/7), 정글 사이온이라는 만촌인터불고의 깜짝 픽도 19어시스트로 통했다.",
    writtenAt: "2026-11-26",
  },
};

/** 최근 통계 반영 5경기에 표시할 한줄평. 경기 조회 시점의 기록으로 계산한다. */
export function attachMatchComments(matches: Match[]): Match[] {
  const latest = matches.filter(m => !m.excludedReason)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, 5);
  const comments = new Map<string, string>();
  for (const m of latest) {
    const winners = m.players.filter(p => p.win);
    const losers = m.players.filter(p => !p.win);
    if (winners.length !== 5 || losers.length !== 5) continue;
    const team = winners[0].team === "blue" ? "블루" : "레드";
    const kills = winners.reduce((sum, p) => sum + p.kills, 0);
    const against = losers.reduce((sum, p) => sum + p.kills, 0);
    const lead = [...winners].sort((a, b) => b.kills + b.assists - a.kills - a.assists || a.deaths - b.deaths)[0];
    const opening = kills < against ? `킬 수는 ${kills} 대 ${against}로 뒤졌지만 ${team} 팀이 승리했다.` :
      `${team} 팀 승리. 양 팀 킬 수는 ${kills} 대 ${against}였다.`;
    const highlight = kills > 0 ? ` ${lead.nickname}(${lead.champion})의 기록은 ${lead.kills}킬 ${lead.deaths}데스 ${lead.assists}어시스트.` : "";
    comments.set(m.id, MATCH_COMMENTS[m.id]?.text ?? opening + highlight);
  }
  return matches.map(m => ({ ...m, comment: comments.get(m.id) }));
}
