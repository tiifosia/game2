// 숫자 고르기 + 공개

import { useEffect, useState } from 'react';
import { NUMBERS, other } from '../../../shared/game';
import type { RoomView } from '../../../shared/protocol';
import { Dots } from '../components/Feedback';
import { Reveal } from '../components/Reveal';
import { Scoreboard } from '../components/Scoreboard';
import type { GameApi } from '../lib/useGame';

export function roundTitle(g: NonNullable<RoomView['game']>): string {
  if (g.suddenDeath) return g.round > 1 ? `서든데스 · ${g.round}번째` : '서든데스';
  return `${g.set}세트 ${g.round}/${g.roundsPerSet}`;
}

export function Play({ view, api }: { view: RoomView; api: GameApi }) {
  const g = view.game!;
  const me = view.you!;
  const opp = other(me);
  const meP = view.players[me];
  const oppP = view.players[opp];

  const roundKey = `${g.set}-${g.round}-${g.suddenDeath}`;
  const [selected, setSelected] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    setSelected(null);
    setSending(false);
  }, [roundKey]);

  const submitted = g.myPick !== null;
  const shown = g.myPick ?? selected;
  const myUsed = g.used[me] ?? [];
  const oppUsed = g.used[opp];
  const choosing = view.phase === 'choosing';
  const locked = submitted || sending || !choosing;

  const submit = async () => {
    if (selected === null || locked) return;
    setSending(true);
    const ok = await api.pick(selected);
    if (!ok) setSending(false);
  };

  let oppStatus: React.ReactNode;
  if (oppP && !oppP.connected) oppStatus = <span className="status status-away">연결 끊김</span>;
  else if (oppP?.submitted)
    oppStatus = (
      <span className="status status-done">
        <span className="check" aria-hidden="true" />
        선택 완료
      </span>
    );
  else
    oppStatus = (
      <span className="status">
        고르는 중 <Dots />
      </span>
    );

  let buttonText: string;
  if (view.phase === 'reveal') buttonText = '공개!';
  else if (submitted) buttonText = oppP?.submitted ? '곧 공개!' : '제출 완료 · 상대를 기다리는 중';
  else if (sending) buttonText = '제출하는 중…';
  else if (selected === null) buttonText = '숫자를 골라 주세요';
  else buttonText = `${selected} 제출`;

  return (
    <main className="screen play">
      <header className="play-head">
        <div className="round-info">
          <span className="round-title">{roundTitle(g)}</span>
          {g.multiplier > 1 && <span className="badge badge-accent">마지막 라운드 2배</span>}
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              if (window.confirm('게임을 그만두고 방을 나갈까요?\n상대도 게임이 끝나요.')) void api.leave();
            }}
          >
            나가기
          </button>
        </div>
        <Scoreboard
          left={{ name: meP?.name ?? '나', score: g.scores[me], tag: '나' }}
          right={{ name: oppP?.name ?? '상대', score: g.scores[opp], connected: oppP?.connected }}
        />
      </header>

      {g.suddenDeath && (
        <div className="sd-banner" role="status">
          <b>서든데스! 아무 숫자나</b>
          <span>점수를 얻는 사람이 바로 승리. 같은 숫자면 다시!</span>
        </div>
      )}

      <div className="opp-row">
        <span className="muted">{oppP?.name ?? '상대'}</span>
        {oppStatus}
      </div>

      {oppUsed && !g.suddenDeath && (
        <div className="opp-used" aria-label="상대가 이번 세트에 낸 숫자">
          <span className="muted small">상대가 낸 숫자</span>
          <span className="opp-used-list">
            {NUMBERS.map((n) => (
              <span key={n} className={`mini-tile ${oppUsed.includes(n) ? 'is-used' : ''}`}>
                {n}
              </span>
            ))}
          </span>
        </div>
      )}

      <div className="tiles-wrap">
        <div className="tiles" role="radiogroup" aria-label="숫자 고르기">
          {NUMBERS.map((n) => {
            const used = !g.suddenDeath && myUsed.includes(n);
            const isSel = shown === n;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={isSel}
                aria-label={used ? `${n} (이미 냄)` : String(n)}
                className={`tile ${isSel ? 'is-selected' : ''} ${used ? 'is-used' : ''} ${locked ? 'is-locked' : ''}`}
                disabled={used || locked}
                onClick={() => setSelected(n)}
              >
                <span className="tile-num">{n}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bottom-actions">
        <button
          className={`btn btn-lg btn-block ${submitted ? 'btn-done' : 'btn-primary'}`}
          disabled={selected === null || locked}
          onClick={() => void submit()}
        >
          {buttonText}
        </button>
      </div>

      {view.phase === 'reveal' && g.lastRound && (
        <Reveal
          key={g.revealSeq}
          round={g.lastRound}
          seq={g.revealSeq}
          elapsedMs={g.revealElapsedMs}
          title={roundTitle(g)}
          me={me}
          left={{ seat: me, name: meP?.name ?? '나', tag: '나' }}
          right={{ seat: opp, name: oppP?.name ?? '상대' }}
        />
      )}
    </main>
  );
}
