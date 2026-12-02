import { afterSetEnd, other, type PlayerIndex } from '../../../shared/game';
import type { RoomView } from '../../../shared/protocol';
import { RecordTable } from '../components/RecordTable';
import { Scoreboard } from '../components/Scoreboard';

/** 세트 종료 화면의 버튼 문구와 안내 */
export function setEndNext(view: RoomView) {
  const g = view.game!;
  const what = afterSetEnd({ set: g.set, settings: view.settings, scores: g.scores });
  if (what === 'nextSet') return { what, button: `${g.set + 1}세트 시작`, note: '세트가 바뀌면 1~6을 다시 모두 쓸 수 있어요' };
  if (what === 'suddenDeath') return { what, button: '서든데스 시작', note: '동점! 아무 숫자나 내서 점수를 얻는 사람이 이겨요' };
  return { what, button: '최종 결과 보기', note: '' };
}

export function HiddenNumbers({
  hidden,
  left,
  right,
}: {
  hidden: [number, number];
  left: { seat: PlayerIndex; label: string };
  right: { seat: PlayerIndex; label: string };
}) {
  return (
    <div className="hidden-nums">
      {[left, right].map((side, i) => (
        <div key={side.seat} className="hidden-card" style={{ animationDelay: `${i * 140}ms` }}>
          <span className="hidden-label">{side.label}</span>
          <span className="hidden-num">{hidden[side.seat]}</span>
        </div>
      ))}
    </div>
  );
}

export function SetEndPanel({ view, me }: { view: RoomView; me: PlayerIndex | null }) {
  const g = view.game!;
  const leftSeat: PlayerIndex = me ?? 0;
  const rightSeat = other(leftSeat);
  const name = (seat: PlayerIndex) => view.players[seat]?.name ?? (seat === 0 ? 'A' : 'B');
  const summary = g.sets.find((s) => s.set === g.set);
  const rounds = g.history.filter((r) => r.set === g.set && !r.suddenDeath);
  const label = (seat: PlayerIndex) => (me === seat ? '내가 숨긴 숫자' : `${name(seat)} 님이 숨긴 숫자`);

  return (
    <>
      {summary && (
        <section className="card">
          <h2 className="section-title">숨긴 숫자 공개</h2>
          <HiddenNumbers
            hidden={summary.hidden}
            left={{ seat: leftSeat, label: label(leftSeat) }}
            right={{ seat: rightSeat, label: label(rightSeat) }}
          />
          <p className="muted small center">
            이번 세트 점수 {summary.points[leftSeat]} : {summary.points[rightSeat]}
          </p>
        </section>
      )}
      <section className="card">
        <RecordTable
          rounds={rounds}
          me={me}
          left={{ seat: leftSeat, name: name(leftSeat) }}
          right={{ seat: rightSeat, name: name(rightSeat) }}
        />
      </section>
    </>
  );
}

export function SetEnd({ view, onNext }: { view: RoomView; onNext: () => void }) {
  const g = view.game!;
  const me = view.you!;
  const opp = other(me);
  const next = setEndNext(view);

  return (
    <main className="screen set-end">
      <header className="center">
        <h1 className="screen-title">{g.set}세트 끝!</h1>
        <Scoreboard
          left={{ name: view.players[me]?.name ?? '나', score: g.scores[me], tag: '나' }}
          right={{ name: view.players[opp]?.name ?? '상대', score: g.scores[opp] }}
        />
        <p className="muted small">합계 점수</p>
      </header>

      <SetEndPanel view={view} me={me} />

      <div className="bottom-actions">
        {next.note && <p className={`center ${next.what === 'suddenDeath' ? 'accent strong' : 'muted small'}`}>{next.note}</p>}
        <button className="btn btn-primary btn-lg btn-block" onClick={onNext}>
          {next.button}
        </button>
        <p className="muted small center">둘 중 누구든 누르면 넘어가요</p>
      </div>
    </main>
  );
}
