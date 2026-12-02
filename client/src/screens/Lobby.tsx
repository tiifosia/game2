import { other } from '../../../shared/game';
import type { RoomView } from '../../../shared/protocol';
import { Dots } from '../components/Feedback';
import { QrCode } from '../components/QrCode';
import { Segmented, Toggle } from '../components/Toggle';
import { joinUrl, prettyUrl, useShareBase } from '../lib/shareBase';
import type { GameApi } from '../lib/useGame';

export function Lobby({ view, api }: { view: RoomView; api: GameApi }) {
  const me = view.you!;
  const isHost = view.players[me]?.isHost ?? false;
  const opp = view.players[other(me)];
  const base = useShareBase();
  const url = joinUrl(base, view.code);
  const s = view.settings;
  const ready = !!view.players[0] && !!view.players[1];

  return (
    <main className="screen lobby">
      <header className="lobby-head">
        <span className="label">방 코드</span>
        <div className="room-code" aria-label={`방 코드 ${view.code.split('').join(' ')}`}>
          {view.code.split('').map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
      </header>

      {!opp && (
        <section className="card invite">
          <QrCode text={url} className="qr-lobby" />
          <p className="invite-text">
            친구가 폰 카메라로 QR을 찍거나
            <br />
            방 코드 <b>{view.code}</b>를 입력하면 들어와요
          </p>
          <p className="muted small">{prettyUrl(url)}</p>
        </section>
      )}

      <section className="players" aria-label="참가자">
        {([0, 1] as const).map((seat) => {
          const p = view.players[seat];
          return (
            <div key={seat} className={`player-chip ${p ? '' : 'is-empty'} ${p && !p.connected ? 'is-away' : ''}`}>
              {p ? (
                <>
                  <span className="player-name">{p.name}</span>
                  <span className="player-tags">
                    {p.isHost && <span className="tag tag-accent">방장</span>}
                    {seat === me && <span className="tag">나</span>}
                    {!p.connected && <span className="tag">연결 끊김</span>}
                  </span>
                </>
              ) : (
                <span className="muted">
                  친구 기다리는 중 <Dots />
                </span>
              )}
            </div>
          );
        })}
      </section>

      <section className="card settings" aria-label="방 설정">
        <div className="settings-head">
          <h2>방 설정</h2>
          {!isHost && <span className="muted small">방장만 바꿀 수 있어요</span>}
        </div>
        <Segmented
          label="세트 수"
          value={s.sets}
          disabled={!isHost}
          options={[
            { value: 1, label: '1세트' },
            { value: 2, label: '2세트' },
          ]}
          onChange={(v) => void api.updateSettings({ sets: v })}
        />
        <Toggle
          label="마지막 라운드 2배"
          hint="각 세트 5라운드 점수 2배"
          checked={s.doubleLastRound}
          disabled={!isHost}
          onChange={(v) => void api.updateSettings({ doubleLastRound: v })}
        />
        <Toggle
          label="상대가 쓴 숫자 보기"
          hint={s.showOpponentUsed ? '상대가 이번 세트에 낸 숫자가 보여요' : '꺼 두면 기억력 싸움!'}
          checked={s.showOpponentUsed}
          disabled={!isHost}
          onChange={(v) => void api.updateSettings({ showOpponentUsed: v })}
        />
      </section>

      <div className="bottom-actions">
        {isHost ? (
          <button className="btn btn-primary btn-lg btn-block" disabled={!ready} onClick={() => void api.start()}>
            {ready ? '시작' : '친구가 들어오면 시작할 수 있어요'}
          </button>
        ) : (
          <div className="waiting-note">
            방장이 시작하기를 기다리는 중 <Dots />
          </div>
        )}
        <button className="btn btn-ghost btn-block" onClick={() => void api.leave()}>
          방 나가기
        </button>
        <p className="muted small center">
          맥북 큰 화면으로 보기: {prettyUrl(base)}/host/{view.code}
        </p>
      </div>
    </main>
  );
}
