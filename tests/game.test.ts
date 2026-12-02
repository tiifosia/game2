import { describe, expect, it } from 'vitest';
import {
  advance,
  afterSetEnd,
  availableNumbers,
  createGame,
  hiddenNumbers,
  roundMultiplier,
  scoreRound,
  setPoints,
  submitPick,
  type GameState,
  type Settings,
} from '../shared/game';

/** 두 사람이 한 라운드를 내고 공개까지 마친 상태를 돌려준다 */
function playRound(state: GameState, a: number, b: number): GameState {
  const r1 = submitPick(state, 0, a);
  if (!r1.ok) throw new Error(`A ${a}: ${r1.error}`);
  const r2 = submitPick(r1.state, 1, b);
  if (!r2.ok) throw new Error(`B ${b}: ${r2.error}`);
  expect(r2.state.phase).toBe('reveal');
  return r2.state;
}

/** 한 세트(5라운드)를 진행하고 setEnd 상태를 돌려준다 */
function playSet(state: GameState, a: number[], b: number[]): GameState {
  let s = state;
  for (let i = 0; i < 5; i++) {
    s = playRound(s, a[i], b[i]);
    s = advance(s);
  }
  expect(s.phase).toBe('setEnd');
  return s;
}

function game(settings: Partial<Settings> = {}) {
  return createGame(settings);
}

describe('scoreRound: 점수 계산', () => {
  it('3 vs 3 → 0:0', () => {
    expect(scoreRound(3, 3)).toEqual({ outcome: 'same', points: [0, 0], scorer: null });
  });

  it('6 vs 3 → A +6 (2 이상 차이면 큰 숫자가 자기 숫자만큼)', () => {
    expect(scoreRound(6, 3)).toEqual({ outcome: 'gap', points: [6, 0], scorer: 0 });
  });

  it('6 vs 5 → B(5) +11 (한 끗 차이면 작은 숫자가 합만큼)', () => {
    expect(scoreRound(6, 5)).toEqual({ outcome: 'hankkeut', points: [0, 11], scorer: 1 });
  });

  it('1 vs 2 → 1 낸 쪽 +3', () => {
    expect(scoreRound(1, 2)).toEqual({ outcome: 'hankkeut', points: [3, 0], scorer: 0 });
    expect(scoreRound(2, 1)).toEqual({ outcome: 'hankkeut', points: [0, 3], scorer: 1 });
  });

  it('3 vs 6 → B +6 (자리를 바꿔도 같다)', () => {
    expect(scoreRound(3, 6)).toEqual({ outcome: 'gap', points: [0, 6], scorer: 1 });
  });

  it('1 vs 6 → 6 낸 쪽 +6', () => {
    expect(scoreRound(1, 6).points).toEqual([0, 6]);
  });

  it('배수를 곱한다', () => {
    expect(scoreRound(5, 6, 2).points).toEqual([22, 0]);
    expect(scoreRound(6, 2, 2).points).toEqual([12, 0]);
  });

  it('1~6 정수가 아니면 예외', () => {
    expect(() => scoreRound(0, 3)).toThrow();
    expect(() => scoreRound(7, 3)).toThrow();
    expect(() => scoreRound(2.5, 3)).toThrow();
  });
});

describe('마지막 라운드 2배 옵션', () => {
  it('2배가 켜진 5라운드에서 5 vs 6 → 5 낸 쪽 +22', () => {
    let s = game({ doubleLastRound: true, sets: 1 });
    // 1~4라운드는 모두 같은 숫자로 0점
    for (const n of [1, 2, 3, 4]) {
      expect(roundMultiplier(s)).toBe(1);
      s = advance(playRound(s, n, n));
    }
    expect(s.round).toBe(5);
    expect(roundMultiplier(s)).toBe(2);
    s = playRound(s, 5, 6);
    expect(s.scores).toEqual([22, 0]);
    expect(s.history.at(-1)).toMatchObject({ outcome: 'hankkeut', multiplier: 2, points: [22, 0] });
  });

  it('옵션이 꺼져 있으면 5라운드도 1배', () => {
    let s = game({ sets: 1 });
    for (const n of [1, 2, 3, 4]) s = advance(playRound(s, n, n));
    expect(roundMultiplier(s)).toBe(1);
    s = playRound(s, 5, 6);
    expect(s.scores).toEqual([11, 0]);
  });

  it('2세트의 5라운드도 2배', () => {
    let s = game({ doubleLastRound: true, sets: 2 });
    s = advance(playSet(s, [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]));
    expect(s.set).toBe(2);
    for (const n of [1, 2, 3, 4]) s = advance(playRound(s, n, n));
    expect(roundMultiplier(s)).toBe(2);
    s = playRound(s, 6, 5);
    expect(s.scores).toEqual([0, 22]);
  });
});

describe('제출 검증', () => {
  it('이미 쓴 숫자 제출은 거절', () => {
    let s = advance(playRound(game(), 6, 3));
    expect(submitPick(s, 0, 6)).toEqual({ ok: false, error: 'number_used' });
    expect(submitPick(s, 1, 3)).toEqual({ ok: false, error: 'number_used' });
    // 상대가 쓴 숫자는 내가 낼 수 있다
    const r = submitPick(s, 0, 3);
    expect(r.ok).toBe(true);
  });

  it('같은 라운드에 두 번 제출하면 거절', () => {
    const r = submitPick(game(), 0, 4);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(submitPick(r.state, 0, 5)).toEqual({ ok: false, error: 'already_submitted' });
    expect(r.state.picks).toEqual([4, null]);
  });

  it('고르는 단계가 아니면(공개 중, 세트 종료, 게임 종료) 거절', () => {
    const reveal = playRound(game(), 6, 3);
    expect(submitPick(reveal, 0, 1)).toEqual({ ok: false, error: 'not_choosing' });

    const setEnd = playSet(game({ sets: 1 }), [6, 2, 4, 5, 3], [3, 5, 4, 6, 2]);
    expect(submitPick(setEnd, 0, 1)).toEqual({ ok: false, error: 'not_choosing' });

    const over = advance(setEnd);
    expect(over.phase).toBe('gameOver');
    expect(submitPick(over, 1, 1)).toEqual({ ok: false, error: 'not_choosing' });
  });

  it('1~6 정수가 아니거나 잘못된 자리면 거절', () => {
    const s = game();
    expect(submitPick(s, 0, 0)).toEqual({ ok: false, error: 'invalid_number' });
    expect(submitPick(s, 0, 7)).toEqual({ ok: false, error: 'invalid_number' });
    expect(submitPick(s, 0, 2.5)).toEqual({ ok: false, error: 'invalid_number' });
    expect(submitPick(s, 0, '3' as unknown as number)).toEqual({ ok: false, error: 'invalid_number' });
    expect(submitPick(s, 2 as 0, 3)).toEqual({ ok: false, error: 'invalid_player' });
  });

  it('제출했다고 해서 공개 전에 used(쓴 숫자)에 들어가지 않는다', () => {
    const r = submitPick(game(), 0, 4);
    if (!r.ok) throw new Error();
    expect(r.state.used).toEqual([[], []]);
    expect(r.resolved).toBeNull();
  });

  it('원래 상태는 바뀌지 않는다 (순수 함수)', () => {
    const s = game();
    const snapshot = JSON.stringify(s);
    submitPick(s, 0, 4);
    advance(playRound(s, 1, 2));
    expect(JSON.stringify(s)).toBe(snapshot);
  });
});

describe('세트 진행', () => {
  it('예시 세트 재현: A 6,2,4,5,3 / B 3,5,4,6,2 → 17:10, 둘 다 1을 숨김', () => {
    const s = playSet(game({ sets: 1 }), [6, 2, 4, 5, 3], [3, 5, 4, 6, 2]);
    expect(s.scores).toEqual([17, 10]);
    expect(hiddenNumbers(s.history, 1)).toEqual([1, 1]);
    expect(setPoints(s.history, 1)).toEqual([17, 10]);
    expect(s.history.map((r) => r.points)).toEqual([
      [6, 0],
      [0, 5],
      [0, 0],
      [11, 0],
      [0, 5],
    ]);
    expect(s.history.map((r) => r.outcome)).toEqual(['gap', 'gap', 'same', 'hankkeut', 'hankkeut']);

    const over = advance(s);
    expect(over.phase).toBe('gameOver');
    expect(over.winner).toBe(0);
  });

  it('세트가 끝나기 전에는 숨긴 숫자를 알 수 없다', () => {
    let s = game();
    for (const [a, b] of [
      [6, 3],
      [2, 5],
      [4, 4],
      [5, 6],
    ]) {
      s = advance(playRound(s, a, b));
    }
    expect(hiddenNumbers(s.history, 1)).toBeNull();
  });

  it('세트가 바뀌면 1~6을 다시 모두 쓸 수 있다', () => {
    let s = playSet(game(), [6, 2, 4, 5, 3], [3, 5, 4, 6, 2]);
    expect(availableNumbers(s, 0)).toEqual([1]);
    expect(afterSetEnd(s)).toBe('nextSet');
    s = advance(s);
    expect(s.phase).toBe('choosing');
    expect(s.set).toBe(2);
    expect(s.round).toBe(1);
    expect(availableNumbers(s, 0)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(submitPick(s, 0, 6).ok).toBe(true);
  });

  it('2세트 합산으로 승부', () => {
    let s = playSet(game(), [6, 2, 4, 5, 3], [3, 5, 4, 6, 2]); // 17:10
    s = advance(s);
    s = playSet(s, [1, 2, 3, 4, 5], [3, 4, 5, 6, 1]); // 1v3 B+3, 2v4 B+4, 3v5 B+5, 4v6 B+6, 5v1 A+5
    expect(setPoints(s.history, 2)).toEqual([5, 18]);
    expect(s.scores).toEqual([22, 28]);
    expect(hiddenNumbers(s.history, 2)).toEqual([6, 2]);
    expect(afterSetEnd(s)).toBe('gameOver');
    s = advance(s);
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(1);
    expect(s.history).toHaveLength(10);
  });

  it('1세트 설정이면 5라운드 뒤 끝난다', () => {
    const s = playSet(game({ sets: 1 }), [6, 2, 4, 5, 3], [3, 5, 4, 6, 2]);
    expect(afterSetEnd(s)).toBe('gameOver');
  });

  it('고르는 중에는 advance가 아무것도 바꾸지 않는다', () => {
    const s = game();
    expect(advance(s)).toBe(s);
  });
});

describe('서든데스', () => {
  it('동점이면 서든데스에 들어가고, 같은 숫자면 반복, 점수를 얻은 사람이 승리', () => {
    // 1세트 내내 같은 숫자 → 0:0 동점
    let s = playSet(game({ sets: 1, doubleLastRound: true }), [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]);
    expect(s.scores).toEqual([0, 0]);
    expect(afterSetEnd(s)).toBe('suddenDeath');

    s = advance(s);
    expect(s.phase).toBe('choosing');
    expect(s.suddenDeath).toBe(true);
    expect(s.round).toBe(1);
    // 서든데스는 숫자 제한 없음 (1세트에서 쓴 1도, 같은 숫자 반복도 가능)
    expect(availableNumbers(s, 0)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(roundMultiplier(s)).toBe(1);

    // 같은 숫자 → 아무도 득점 못 함 → 다시
    s = playRound(s, 1, 1);
    expect(s.winner).toBeNull();
    s = advance(s);
    expect(s.phase).toBe('choosing');
    expect(s.suddenDeath).toBe(true);
    expect(s.round).toBe(2);

    // 또 같은 숫자 → 또 다시
    s = advance(playRound(s, 1, 1));
    expect(s.phase).toBe('choosing');
    expect(s.round).toBe(3);

    // 한 끗 차이 4 vs 5 → A가 9점 얻고 승리
    s = playRound(s, 4, 5);
    expect(s.winner).toBe(0);
    expect(s.scores).toEqual([9, 0]);
    expect(s.history.at(-1)).toMatchObject({ suddenDeath: true, round: 3, points: [9, 0], multiplier: 1 });
    s = advance(s);
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(0);
  });

  it('2세트 합산 동점도 서든데스', () => {
    let s = playSet(game(), [6, 2, 4, 5, 3], [3, 5, 4, 6, 2]); // 17:10
    s = advance(s);
    s = playSet(s, [3, 5, 4, 6, 2], [6, 2, 4, 5, 3]); // 반대로 → 10:17
    expect(s.scores).toEqual([27, 27]);
    s = advance(s);
    expect(s.suddenDeath).toBe(true);
    s = playRound(s, 2, 6);
    expect(s.winner).toBe(1);
    expect(advance(s).phase).toBe('gameOver');
  });
});
