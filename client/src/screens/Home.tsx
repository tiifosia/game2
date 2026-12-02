import { useState } from 'react';
import { NAME_MAX } from '../../../shared/protocol';
import type { GameApi } from '../lib/useGame';
import { loadName } from '../lib/storage';

export function Rules() {
  return (
    <details className="rules card">
      <summary>게임 방법</summary>
      <ul>
        <li>각자 1~6 중 숫자 하나를 몰래 골라요. 둘 다 고르면 동시에 공개!</li>
        <li>
          <b>같은 숫자</b>: 둘 다 0점
        </li>
        <li>
          <b>2 이상 차이</b>: 큰 숫자를 낸 사람이 자기 숫자만큼 (6 vs 3 → 6 낸 사람 +6)
        </li>
        <li>
          <b className="accent">딱 1 차이(한 끗 차이)</b>: 작은 숫자를 낸 사람이 두 숫자의 합만큼 (6 vs 5 → 5 낸 사람
          +11)
        </li>
        <li>한 세트는 5라운드. 세트 안에서 같은 숫자는 한 번만 낼 수 있고, 남는 숫자 하나는 세트가 끝날 때까지 비밀이에요.</li>
        <li>2세트 점수를 더해 승부! 동점이면 아무 숫자나 내는 서든데스로 가려요.</li>
      </ul>
    </details>
  );
}

export function Home({ api, joinCode }: { api: GameApi; joinCode: string | null }) {
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState(joinCode ?? '');
  const trimmed = name.trim();
  const codeOk = /^\d{4}$/.test(code);

  const requireName = () => {
    if (trimmed) return true;
    api.showToast('닉네임을 먼저 입력해 주세요');
    document.getElementById('nickname')?.focus();
    return false;
  };

  const join = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!requireName()) return;
    if (!codeOk) {
      api.showToast('방 코드 4자리를 입력해 주세요');
      return;
    }
    void api.join(code, trimmed);
  };

  return (
    <main className="screen home">
      <header className="home-hero">
        <div className="logo" aria-hidden="true">
          <span className="logo-tile">5</span>
          <span className="logo-tile logo-tile-accent">6</span>
        </div>
        <h1 className="title">한 끗 차이</h1>
        <p className="subtitle">1~6 숫자 하나로 겨루는 2인 수 싸움</p>
      </header>

      <div className="field">
        <label className="label" htmlFor="nickname">
          닉네임
        </label>
        <input
          id="nickname"
          className="input"
          value={name}
          maxLength={NAME_MAX}
          autoComplete="nickname"
          enterKeyHint="done"
          placeholder={`최대 ${NAME_MAX}자`}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      {joinCode ? (
        <form className="stack" onSubmit={join}>
          <div className="join-invite card">
            <span className="label">초대받은 방</span>
            <span className="code-inline">{joinCode}</span>
          </div>
          <button className="btn btn-primary btn-lg btn-block" disabled={api.busy}>
            {joinCode}번 방에 입장
          </button>
          <a className="btn btn-ghost btn-block" href="/">
            다른 방으로 가기
          </a>
        </form>
      ) : (
        <>
          <button
            className="btn btn-primary btn-lg btn-block"
            disabled={api.busy}
            onClick={() => requireName() && void api.create(trimmed)}
          >
            방 만들기
          </button>

          <div className="divider">
            <span>또는</span>
          </div>

          <form className="join-row" onSubmit={join}>
            <label className="sr-only" htmlFor="room-code">
              방 코드
            </label>
            <input
              id="room-code"
              className="input input-code"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              enterKeyHint="go"
              placeholder="방 코드 4자리"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
            <button className="btn btn-block" disabled={api.busy || !codeOk}>
              입장
            </button>
          </form>
        </>
      )}

      <Rules />
    </main>
  );
}
