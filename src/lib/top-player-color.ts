const playerColors = new Map([
  ["우효원", "#f87171"],
  ["뽀스탈게요", "#60a5fa"],
  ["doyouknowimo", "#facc15"],
]);

export function topPlayerColor(nickname: string) {
  return playerColors.get(nickname.toLowerCase()) ?? "#cbd5e1";
}
