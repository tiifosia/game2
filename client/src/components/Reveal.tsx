// 공개 연출: "한! 끗! 차이!" 카운트다운(1.5초) → 두 숫자 동시에 뒤집기 → 결과

import { useEffect, useState } from 'react';
import { outcomeLabel, type PlayerIndex } from '../../../shared/game';
import type { RoundView } from '../../../shared/protocol';
import { vibrate } from '../lib/device';

const WORDS = ['한!', '끗!', '차이!'];
const STEP_MS = 500;
const FLIP_AT = STEP_MS * WORDS.length; // 1500
const RESULT_AT = FLIP_AT + 500;

export interface RevealSide {
  seat: PlayerIndex;
  name: string;
  /** '나' 같은 작은 표시 */
  tag?: string;
}

interface RevealProps {
  round: RoundView;
  seq: number;
  elapsedMs: number | null;
  left: RevealSide;
  right: RevealSide;
  title: string;
  me: PlayerIndex | null;
  big?: boolean;
}

function ruleHint(r: RoundView): string {
  const [a, b] = r.picks;
  if (r.outcome === 'same') return '같은 숫자는 둘 다 0점';
  if (r.outcome === 'hankkeut') return `작은 숫자를 낸 사람이 두 숫자의 합(${Math.min(a, b)}+${Math.max(a, b)})만큼`;
  return `큰 숫자를 낸 사람이 자기 숫자(${Math.max(a, b)})만큼`;
}

export function Reveal({ round, seq, elapsedMs, left, right, title, me, big }: RevealProps) {
  const late = (elapsedMs ?? 0) >= FLIP_AT; // 새로고침 등으로 늦게 들어온 경우 카운트다운 생략
  const [stage, setStage] = useState(() => (late ? 4 : 0));

  useEffect(() => {
    const e = elapsedMs ?? 0;
    if (e >= FLIP_AT) {
      setStage(4);
      return;
    }
    const marks = [0, STEP_MS, STEP_MS * 2, FLIP_AT, RESULT_AT];
    const timers: ReturnType<typeof setTimeout>[] = [];
    let current = 0;
    marks.forEach((t, i) => {
      if (t <= e) current = i;
      else timers.push(setTimeout(() => setStage(i), t - e));
    });
    setStage(current);
    timers.push(
      setTimeout(() => vibrate(round.outcome === 'hankkeut' ? [60, 40, 60, 40, 180] : 25), Math.max(0, FLIP_AT - e)),
    );
    return () => timers.forEach(clearTimeout);
    // 공개 한 번(seq)마다 한 번만 실행
  }, [seq]);

  const open = stage >= 3;
  const done = stage >= 4;
  const hk = round.outcome === 'hankkeut';
  const scorer = round.scorer;
  const gained = scorer === null ? 0 : round.points[scorer];
  const scorerSide = scorer === null ? null : scorer === left.seat ? left : right;
  const scorerName = scorerSide ? (me !== null && scorerSide.seat === me ? '내 득점!' : `${scorerSide.name} 득점`) : '';

  const card = (side: RevealSide) => {
    const n = round.picks[side.seat];
    const isScorer = scorer === side.seat;
    return (
      <div className={`flip ${open ? 'is-open' : ''} ${done && isScorer ? 'is-scorer' : ''}`}>
        <div className="flip-inner">
          <div className="flip-face flip-front">?</div>
          <div className="flip-face flip-back">{n}</div>
        </div>
        <div className="flip-name">
          <span className="flip-name-text">{side.name}</span>
          {side.tag && <span className="tag">{side.tag}</span>}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`reveal ${big ? 'reveal-big' : ''} ${done && hk ? 'is-hankkeut' : ''} ${done ? 'is-done' : ''}`}
      role="dialog"
      aria-live="assertive"
      aria-label="숫자 공개"
    >
      <div className="reveal-title">
        {title}
        {round.multiplier > 1 && <span className="badge badge-accent">2배</span>}
      </div>

      <div className="reveal-word" aria-hidden={!done}>
        {stage < 3 && (
          <span key={stage} className={`count-word ${stage === 2 ? 'is-last' : ''}`}>
            {WORDS[stage]}
          </span>
        )}
        {done && <span className={`outcome-word ${hk ? 'is-hk' : ''}`}>{outcomeLabel(round.outcome)}</span>}
      </div>

      <div className="flip-cards">
        {card(left)}
        {card(right)}
      </div>

      <div className={`reveal-result ${done ? 'is-shown' : ''}`}>
        {done && (
          <>
            {scorer === null ? (
              <>
                <div className="result-points is-zero">0 : 0</div>
                <div className="result-who">아무도 점수를 얻지 못했어요</div>
              </>
            ) : (
              <>
                <div className={`result-points ${hk ? 'is-hk' : ''}`}>
                  +{gained}
                  {round.multiplier > 1 && <span className="result-mult">2배</span>}
                </div>
                <div className="result-who">{scorerName}</div>
              </>
            )}
            <div className="result-hint">{ruleHint(round)}</div>
          </>
        )}
      </div>
    </div>
  );
}
