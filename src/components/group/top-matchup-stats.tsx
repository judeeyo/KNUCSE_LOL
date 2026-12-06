import { topPlayerColor } from "@/lib/top-player-color";
import { gameMetrics, METRICS, type Rivalry } from "@/lib/rivalry";

const sides = ["a", "b"] as const;

export function MatchupRadar({ pair }: { pair: Rivalry }) {
  const styles = { a: topPlayerColor(pair.a.nickname), b: topPlayerColor(pair.b.nickname) };
  const games = pair.games.map(({ match, a, b }) => ({
    match, a: gameMetrics(match, a), b: gameMetrics(match, b),
  }));
  const axes = METRICS.filter(metric => metric.key !== "deaths").map(metric => {
    let a = 0, b = 0, n = 0;
    for (const game of games) {
      const x = game.a[metric.key], y = game.b[metric.key];
      if (x === null || y === null) continue;
      if (metric.key === "damageShare" && (game.match.missing?.damage || game.match.players.some(p => p.noDamage))) continue;
      if (metric.key === "visionPerMin" && game.match.missing?.vision) continue;
      a += x;
      b += y;
      n++;
    }
    return { ...metric, a: n ? a/n : 0, b: n ? b/n : 0, n };
  });
  function point(index: number, radius: number) {
    const angle = Math.PI * index / 3 - Math.PI / 2;
    return { x: 135 + radius * Math.cos(angle), y: 108 + radius * Math.sin(angle) };
  }
  function coords(index: number, radius: number) {
    const { x, y } = point(index, radius);
    return `${x},${y}`;
  }
  return <section className="rounded-xl border border-hairline bg-surface-2 p-3">
    <h4 className="font-bold text-ink">맞대결 종합 지표</h4>
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
      {sides.map(side => <span key={side} style={{color: styles[side]}}>{side === "a" ? "● 실선" : "◆ 점선"} · {pair[side].nickname}</span>)}
    </div>
    <div className="grid items-center gap-2 md:grid-cols-2">
      <svg viewBox="0 0 270 216" role="img" aria-label="두 선수의 맞대결 평균을 비교한 육각형 그래프" className="mx-auto w-full max-w-80">
        {[0.25,0.5,0.75,1].map(scale => <polygon key={scale} points={axes.map((_,i) => coords(i,76*scale)).join(" ")} fill="none" stroke="var(--hairline)" />)}
        {axes.map((axis,i) => {
          const end = point(i,76), label = point(i,99);
          return <g key={axis.key}><line x1="135" y1="108" x2={end.x} y2={end.y} stroke="var(--hairline)" />
            <text x={label.x} y={label.y+4} fill="var(--ink-muted)" textAnchor="middle" fontSize="11">{axis.label}</text></g>;
        })}
        {sides.map(side => {
          const dots = axes.map((axis,i) => axis.n ? point(i,axis.a+axis.b ? 76*axis[side]/(axis.a+axis.b) : 0) : null);
          return <g key={side} fill={styles[side]} stroke={styles[side]}>
            {dots.every(p => p !== null) && <polygon points={dots.map(p => `${p.x},${p.y}`).join(" ")} stroke="none" fillOpacity=".1" />}
            {dots.map((p,i) => {
              if (!p) return null;
              const next = dots[(i+1)%dots.length];
              return <g key={i}>{next && <line x1={p.x} y1={p.y} x2={next.x} y2={next.y} strokeWidth="2" strokeDasharray={side === "b" ? "4 3" : undefined} />}
                {side === "a" ? <circle cx={p.x} cy={p.y} r="3" /> : <rect x={p.x-2} y={p.y-2} width="4" height="4" transform={`rotate(45 ${p.x} ${p.y})`} />}</g>;
            })}
          </g>;
        })}
      </svg>
      <table className="w-full table-fixed text-xs tabular-nums">
        <caption className="sr-only">맞대결 경기당 평균과 지표별 집계 경기 수</caption>
        <thead><tr><th className="w-[32%] text-left">평균 지표</th>{sides.map(side => <th key={side} className="break-all text-right" style={{color:styles[side]}}>{pair[side].nickname}</th>)}<th className="w-[15%] text-right">경기</th></tr></thead>
        <tbody>{axes.map(axis => <tr key={axis.key} className="border-t border-hairline"><th className="py-2 text-left font-medium">{axis.label}</th>
          {sides.map(side => <td key={side} className="text-right">{axis.n ? axis[side].toFixed(axis.digits)+(axis.unit ?? "") : "—"}</td>)}
          <td className="text-right text-ink-subtle">{axis.n}</td></tr>)}</tbody>
      </table>
    </div>
    <p className="mt-2 text-xs text-ink-subtle">축마다 두 선수 평균의 합을 100%로 두었습니다. 바깥쪽일수록 해당 지표가 높고, 양쪽 기록이 있는 경기만 집계합니다.</p>
  </section>;
}

export function LaneNotes({ pair }: { pair: Rivalry }) {
  return <section className="rounded-xl border border-hairline p-3">
    <h4 className="font-bold text-ink">라인전 참고</h4>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      {(["10","15"] as const).map(minute => {
        const frames = pair.games.flatMap(({a,b}) => {
          const left = a.phaseStats?.[minute], right = b.phaseStats?.[minute];
          return left && right ? [{left,right}] : [];
        });
        return <div key={minute} className="rounded-lg bg-surface-2 p-3">
          <h5 className="text-sm font-bold">{minute}분 평균 격차 <small className="font-normal text-ink-subtle">· {frames.length}/{pair.games.length}경기</small></h5>
          {frames.length ? <dl className="mt-1">{([["gold","골드","G"],["xp","경험치","XP"],["cs","CS","개"]] as const).map(([key,label,unit]) => {
            const delta = frames.reduce((sum,f) => sum+f.left[key]-f.right[key],0)/frames.length;
            return <div key={key} className="flex flex-wrap justify-between gap-x-2 border-t border-hairline py-1.5 text-xs"><dt>{label}</dt>
              <dd style={{ color: delta ? topPlayerColor((delta > 0 ? pair.a : pair.b).nickname) : undefined }} className="font-semibold">{delta === 0 ? "동률" : `${delta > 0 ? pair.a.nickname : pair.b.nickname} ${Math.abs(delta).toLocaleString("ko-KR",{maximumFractionDigits:1})}${unit} 우세`}</dd></div>;
          })}</dl> : <p className="mt-2 text-xs text-ink-subtle">두 선수의 구간 기록을 기다리고 있습니다.</p>}
        </div>;
      })}
    </div>
    {sides.map(side => {
      const tip = pair[side].tips.find(t => t.kind === "oppChamp" || t.kind === "myChamp" || t.kind === "pick");
      return tip && <p key={side} className="mt-2 text-sm text-ink-muted"><strong style={{ color: topPlayerColor(pair[side].nickname) }}>{pair[side].nickname}의 픽 참고</strong> · {tip.text}</p>;
    })}
  </section>;
}
