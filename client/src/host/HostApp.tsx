// 맥북 브라우저용 관전 화면 (/host/방코드)
// 관전자는 자리를 차지하지 않고, 서버도 공개 전 숫자를 관전자에게 보내지 않는다.

import { useState } from 'react';
import { NUMBERS, type PlayerIndex } from '../../../shared/game';
import type { RoomView } from '../../../shared/protocol';
import { Banner, Dots } from '../components/Feedback';
import { QrCode } from '../components/QrCode';
import { Reveal } from '../components/Reveal';
import { Scoreboard } from '../components/Scoreboard';
import { useKeepAwake } from '../lib/device';
import { joinUrl, prettyUrl, useShareBase } from '../lib/shareBase';
import { useSpectator } from '../lib/useSpectator';
import { FullHistory } from '../screens/GameOver';
import { roundTitle } from '../screens/Play';
import { SetEndPanel, setEndNext } from '../screens/SetEnd';

function CodeForm({ message }: { message?: string }) {
  const [code, setCode] = useState('');
  const ok = /^\d{4}$/.test(code);
  return (
    <main className="host host-form">
      <h1 className="title">한 끗 차이 · 관전 화면</h1>
      {message && <p className="accent strong">{message}</p>}
      <p className="muted">폰에서 만든 방의 코드 4자리를 입력하면 큰 화면으로 점수판과 공개 장면을 보여 줘요.</p>
      <form
        className="join-row host-join"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) window.location.assign(`/host/${code}`);
        }}
      >
        <input
          className="input input-code"
          inputMode="numeric"
          autoFocus
          placeholder="방 코드 4자리"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
        />
        <button className="btn btn-primary" disabled={!ok}>
          관전하기
        </button>
      </form>
    </main>
  );
}

function FullscreenButton() {
  if (!document.fullscreenEnabled) return null;
  return (
    <button
      type="button"
      className="btn btn-ghost host-fs"
      onClick={() => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void document.documentElement.requestFullscreen().catch(() => {});
      }}
    >
      전체 화면
    </button>
  );
}

function names(view: RoomView) {
  return (seat: PlayerIndex) => view.players[seat]?.name ?? (seat === 0 ? '첫 번째 자리' : '두 번째 자리');
}

function PlayerPanel({ view, seat }: { view: RoomView; seat: PlayerIndex }) {
  const p = view.players[seat];
  const g = view.game!;
  const used = g.used[seat];
  let status: React.ReactNode;
  if (!p?.connected) status = <span className="status status-away">연결 끊김</span>;
  else if (p.submitted) status = <span className="status status-done">선택 완료</span>;
  else
    status = (
      <span className="status">
        고르는 중 <Dots />
      </span>
    );
  return (
    <div className={`host-panel ${p?.submitted ? 'is-done' : ''}`}>
      <div className="host-panel-name">{p?.name ?? '-'}</div>
      <div className="host-card" aria-label={p?.submitted ? '선택 완료' : '고르는 중'}>
        ?
      </div>
      {status}
      {used && !g.suddenDeath && (
        <span className="opp-used-list">
          {NUMBERS.map((n) => (
            <span key={n} className={`mini-tile ${used.includes(n) ? 'is-used' : ''}`}>
              {n}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

function Watching({ view }: { view: RoomView }) {
  const base = useShareBase();
  const url = joinUrl(base, view.code);
  const name = names(view);
  const g = view.game;

  if (view.phase === 'lobby' || !g) {
    return (
      <main className="host host-lobby">
        <section className="host-lobby-info">
          <h1 className="title">한 끗 차이</h1>
          <div>
            <span className="label">방 코드</span>
            <div className="room-code room-code-big">
              {view.code.split('').map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
          </div>
          <div className="host-players">
            {([0, 1] as const).map((seat) => {
              const p = view.players[seat];
              return (
                <div key={seat} className={`player-chip ${p ? '' : 'is-empty'}`}>
                  {p ? (
                    <>
                      <span className="player-name">{p.name}</span>
                      {p.isHost && <span className="tag tag-accent">방장</span>}
                    </>
                  ) : (
                    <span className="muted">
                      기다리는 중 <Dots />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <p className="muted">
            {view.settings.sets}세트 · 마지막 라운드 2배 {view.settings.doubleLastRound ? '켜짐' : '꺼짐'} · 상대 숫자 보기{' '}
            {view.settings.showOpponentUsed ? '켜짐' : '꺼짐'}
          </p>
          <p className="muted">
            {view.players[0] && view.players[1] ? '방장이 폰에서 시작을 누르면 게임이 시작돼요' : '폰 카메라로 QR을 찍으면 바로 들어와요'}
          </p>
        </section>
        <section className="host-qr-big">
          <QrCode text={url} />
          <span className="muted">{prettyUrl(url)}</span>
        </section>
      </main>
    );
  }

  const header = (
    <header className="host-top">
      <div className="round-info">
        <span className="round-title">{view.phase === 'gameOver' ? '게임 끝' : view.phase === 'setEnd' ? `${g.set}세트 끝` : roundTitle(g)}</span>
        {view.phase === 'choosing' && g.multiplier > 1 && <span className="badge badge-accent">마지막 라운드 2배</span>}
      </div>
      <div className="host-mini-qr">
        <QrCode text={url} />
        <span className="muted small">방 {view.code}</span>
      </div>
    </header>
  );

  const board = (
    <Scoreboard
      big
      left={{ name: name(0), score: g.scores[0], connected: view.players[0]?.connected }}
      right={{ name: name(1), score: g.scores[1], connected: view.players[1]?.connected }}
    />
  );

  if (view.phase === 'setEnd') {
    const next = setEndNext(view);
    return (
      <main className="host host-game">
        {header}
        {board}
        <div className="host-columns">
          <SetEndPanel view={view} me={null} />
        </div>
        <p className="center muted">{next.note || '폰에서 다음으로 넘어가기를 기다리는 중'}</p>
      </main>
    );
  }

  if (view.phase === 'gameOver') {
    const winner = g.winner === null ? '' : name(g.winner);
    return (
      <main className="host host-game">
        {header}
        <div className="result-hero is-win center">
          <h1 className="result-title">{winner} 승리!</h1>
        </div>
        {board}
        <div className="host-columns">
          <FullHistory view={view} me={null} />
        </div>
      </main>
    );
  }

  return (
    <main className="host host-game">
      {header}
      {board}
      {g.suddenDeath && (
        <div className="sd-banner" role="status">
          <b>서든데스! 아무 숫자나</b>
          <span>점수를 얻는 사람이 바로 승리. 같은 숫자면 다시!</span>
        </div>
      )}
      <div className="host-panels">
        <PlayerPanel view={view} seat={0} />
        <PlayerPanel view={view} seat={1} />
      </div>
      {view.phase === 'reveal' && g.lastRound && (
        <Reveal
          key={g.revealSeq}
          big
          round={g.lastRound}
          seq={g.revealSeq}
          elapsedMs={g.revealElapsedMs}
          title={roundTitle(g)}
          me={null}
          left={{ seat: 0, name: name(0) }}
          right={{ seat: 1, name: name(1) }}
        />
      )}
    </main>
  );
}

function Spectate({ code }: { code: string }) {
  const { view, status, connected } = useSpectator(code);
  useKeepAwake(status === 'watching');
  if (status === 'not_found') return <CodeForm message={`${code}번 방을 찾을 수 없어요`} />;
  if (status === 'closed') return <CodeForm message="방이 닫혔어요" />;
  return (
    <>
      {view ? (
        <Watching view={view} />
      ) : (
        <main className="host center-screen">
          <p className="muted">
            {code}번 방에 연결하는 중 <Dots />
          </p>
        </main>
      )}
      <FullscreenButton />
      {!connected && <Banner>서버와 연결이 끊겼어요. 다시 연결하는 중</Banner>}
    </>
  );
}

export function HostApp({ code }: { code: string | null }) {
  return code ? <Spectate code={code} /> : <CodeForm />;
}
