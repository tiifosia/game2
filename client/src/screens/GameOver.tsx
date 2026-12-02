import { other, type PlayerIndex } from '../../../shared/game';
import type { RoomView } from '../../../shared/protocol';
import { RecordTable } from '../components/RecordTable';
import { Scoreboard } from '../components/Scoreboard';
import { HiddenNumbers } from './SetEnd';

/** 세트별 기록, 숨긴 숫자, 서든데스 기록 */
export function FullHistory({ view, me }: { view: RoomView; me: PlayerIndex | null }) {
  const g = view.game!;
  const leftSeat: PlayerIndex = me ?? 0;
  const rightSeat = other(leftSeat);
  const name = (seat: PlayerIndex) => view.players[seat]?.name ?? (seat === 0 ? 'A' : 'B');
  const cols = { left: { seat: leftSeat, name: name(leftSeat) }, right: { seat: rightSeat, name: name(rightSeat) } };
  const sd = g.history.filter((r) => r.suddenDeath);
  const label = (seat: PlayerIndex) => (me === seat ? '나' : name(seat));

  return (
    <>
      {g.sets.map((s) => (
        <section key={s.set} className="card">
          <div className="history-head">
            <h2 className="section-title">{s.set}세트</h2>
            <span className="muted small">
              {s.points[leftSeat]} : {s.points[rightSeat]}
            </span>
          </div>
          <RecordTable rounds={g.history.filter((r) => r.set === s.set && !r.suddenDeath)} me={me} {...cols} />
          <div className="history-hidden">
            <span className="muted small">숨긴 숫자</span>
            <HiddenNumbers
              hidden={s.hidden}
              left={{ seat: leftSeat, label: label(leftSeat) }}
              right={{ seat: rightSeat, label: label(rightSeat) }}
            />
          </div>
        </section>
      ))}
      {sd.length > 0 && (
        <section className="card">
          <h2 className="section-title">서든데스</h2>
          <RecordTable rounds={sd} me={me} {...cols} />
        </section>
      )}
    </>
  );
}

export function GameOver({ view, onRematch, onLeave }: { view: RoomView; onRematch: () => void; onLeave: () => void }) {
  const g = view.game!;
  const me = view.you!;
  const opp = other(me);
  const won = g.winner === me;
  const winnerName = g.winner === null ? '' : (view.players[g.winner]?.name ?? '');
  const bySuddenDeath = g.history.some((r) => r.suddenDeath);

  return (
    <main className="screen game-over">
      <header className={`result-hero ${won ? 'is-win' : ''}`}>
        <span className="label">{bySuddenDeath ? '서든데스 끝에' : '게임 끝'}</span>
        <h1 className="result-title">{won ? '승리!' : '아쉽게 졌어요'}</h1>
        <p className="result-sub">{winnerName} 님이 이겼어요</p>
        <Scoreboard
          left={{ name: view.players[me]?.name ?? '나', score: g.scores[me], tag: '나' }}
          right={{ name: view.players[opp]?.name ?? '상대', score: g.scores[opp] }}
        />
      </header>

      <FullHistory view={view} me={me} />

      <div className="bottom-actions">
        <button className="btn btn-primary btn-lg btn-block" onClick={onRematch}>
          다시 하기
        </button>
        <p className="muted small center">같은 방 대기실로 돌아가요. 설정을 바꾸고 다시 시작할 수 있어요</p>
        <button className="btn btn-ghost btn-block" onClick={onLeave}>
          방 나가기
        </button>
      </div>
    </main>
  );
}
