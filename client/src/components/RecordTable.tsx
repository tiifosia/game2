import { outcomeLabel, type PlayerIndex } from '../../../shared/game';
import type { RoundView } from '../../../shared/protocol';

interface Col {
  seat: PlayerIndex;
  name: string;
}

/** 라운드별 기록 표 */
export function RecordTable({
  rounds,
  left,
  right,
  me,
  caption,
}: {
  rounds: RoundView[];
  left: Col;
  right: Col;
  me: PlayerIndex | null;
  caption?: string;
}) {
  const who = (seat: PlayerIndex) => (me === seat ? '나' : seat === left.seat ? left.name : right.name);
  return (
    <table className="records">
      {caption && <caption>{caption}</caption>}
      <thead>
        <tr>
          <th scope="col">라운드</th>
          <th scope="col">{me === left.seat ? '나' : left.name}</th>
          <th scope="col">{me === right.seat ? '나' : right.name}</th>
          <th scope="col">결과</th>
        </tr>
      </thead>
      <tbody>
        {rounds.map((r) => {
          const hk = r.outcome === 'hankkeut';
          const cell = (seat: PlayerIndex) => (
            <td className={`rec-num ${r.scorer === seat ? 'is-scorer' : ''} ${hk && r.scorer === seat ? 'is-hk' : ''}`}>
              {r.picks[seat]}
            </td>
          );
          return (
            <tr key={`${r.suddenDeath ? 'sd' : r.set}-${r.round}`} className={hk ? 'row-hk' : ''}>
              <th scope="row">
                {r.round}
                {r.multiplier > 1 && <span className="mini-badge">2배</span>}
              </th>
              {cell(left.seat)}
              {cell(right.seat)}
              <td className="rec-result">
                <span className="rec-outcome">{outcomeLabel(r.outcome).replace('!', '')}</span>
                {r.scorer !== null && (
                  <span className="rec-points">
                    {who(r.scorer)} +{r.points[r.scorer]}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
