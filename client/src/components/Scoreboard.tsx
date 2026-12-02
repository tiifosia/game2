import { useEffect, useRef, useState } from 'react';

interface Side {
  name: string;
  score: number;
  tag?: string;
  connected?: boolean;
}

/** 점수가 오를 때 잠깐 반짝인다 */
function Score({ value }: { value: number }) {
  const prev = useRef(value);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    if (value > prev.current) setBump((b) => b + 1);
    prev.current = value;
  }, [value]);
  return (
    <span key={bump} className={`score-num ${bump ? 'is-bump' : ''}`}>
      {value}
    </span>
  );
}

export function Scoreboard({ left, right, big }: { left: Side; right: Side; big?: boolean }) {
  const side = (s: Side, align: 'left' | 'right') => (
    <div className={`score-side score-${align} ${s.connected === false ? 'is-away' : ''}`}>
      <div className="score-name">
        {align === 'left' && s.tag && <span className="tag">{s.tag}</span>}
        <span className="score-name-text">{s.name}</span>
        {align === 'right' && s.tag && <span className="tag">{s.tag}</span>}
      </div>
      <Score value={s.score} />
    </div>
  );
  return (
    <div className={`scoreboard ${big ? 'scoreboard-big' : ''}`}>
      {side(left, 'left')}
      <span className="score-colon" aria-hidden="true">
        :
      </span>
      {side(right, 'right')}
    </div>
  );
}
