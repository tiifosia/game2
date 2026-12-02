// 「한 끗 차이」 게임 규칙. 서버와 화면이 함께 쓰는 순수 함수만 둔다.
// 상태는 바꾸지 않고 항상 새 객체를 돌려준다.

export const NUMBERS = [1, 2, 3, 4, 5, 6] as const;
export const ROUNDS_PER_SET = 5;

export type PlayerIndex = 0 | 1;
export type Pair<T> = [T, T];

/** same: 같은 숫자, gap: 2 이상 차이, hankkeut: 딱 1 차이 */
export type Outcome = 'same' | 'gap' | 'hankkeut';

export interface Settings {
  /** 각 세트 5라운드 점수 2배 */
  doubleLastRound: boolean;
  /** 상대가 이번 세트에 이미 낸 숫자 보기 */
  showOpponentUsed: boolean;
  /** 세트 수 */
  sets: 1 | 2;
}

export const DEFAULT_SETTINGS: Settings = {
  doubleLastRound: false,
  showOpponentUsed: false,
  sets: 2,
};

export interface RoundResult {
  outcome: Outcome;
  points: Pair<number>;
  /** 점수를 얻은 사람. 같은 숫자면 null */
  scorer: PlayerIndex | null;
}

export interface RoundRecord extends RoundResult {
  /** 몇 세트인지 (1부터). 서든데스는 마지막 세트 번호 그대로 */
  set: number;
  /** 세트 안 라운드(1~5). 서든데스는 몇 번째 서든데스 라운드인지 */
  round: number;
  suddenDeath: boolean;
  picks: Pair<number>;
  multiplier: number;
}

/**
 * choosing: 숫자 고르는 중
 * reveal:   방금 라운드가 공개됨 (다음으로 넘어가기 전)
 * setEnd:   세트가 끝남 (기록과 숨긴 숫자 공개)
 * gameOver: 게임 끝
 */
export type GamePhase = 'choosing' | 'reveal' | 'setEnd' | 'gameOver';

export interface GameState {
  settings: Settings;
  phase: GamePhase;
  set: number;
  round: number;
  suddenDeath: boolean;
  /** 이번 라운드에 제출한 숫자. 두 사람 모두 내기 전에는 비밀 */
  picks: Pair<number | null>;
  /** 이번 세트에 이미 공개된(쓴) 숫자. 공개 시점에만 추가된다 */
  used: Pair<number[]>;
  scores: Pair<number>;
  history: RoundRecord[];
  winner: PlayerIndex | null;
}

export type PickError = 'not_choosing' | 'invalid_player' | 'invalid_number' | 'already_submitted' | 'number_used';

export type SubmitResult =
  | { ok: true; state: GameState; resolved: RoundRecord | null }
  | { ok: false; error: PickError };

export function isValidNumber(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 6;
}

export function other(p: PlayerIndex): PlayerIndex {
  return p === 0 ? 1 : 0;
}

/**
 * 한 라운드 점수 계산.
 * - 같은 숫자: 둘 다 0점
 * - 2 이상 차이: 큰 숫자를 낸 사람이 자기 숫자만큼
 * - 딱 1 차이: 작은 숫자를 낸 사람이 두 숫자의 합만큼
 */
export function scoreRound(a: number, b: number, multiplier = 1): RoundResult {
  if (!isValidNumber(a) || !isValidNumber(b)) throw new RangeError('숫자는 1~6 정수여야 해요');
  if (a === b) return { outcome: 'same', points: [0, 0], scorer: null };

  const diff = Math.abs(a - b);
  let scorer: PlayerIndex;
  let gained: number;
  let outcome: Outcome;
  if (diff === 1) {
    outcome = 'hankkeut';
    scorer = a < b ? 0 : 1;
    gained = a + b;
  } else {
    outcome = 'gap';
    scorer = a > b ? 0 : 1;
    gained = Math.max(a, b);
  }
  const points: Pair<number> = [0, 0];
  points[scorer] = gained * multiplier;
  return { outcome, points, scorer };
}

export function normalizeSettings(input?: Partial<Settings> | null): Settings {
  const s = input ?? {};
  return {
    doubleLastRound: typeof s.doubleLastRound === 'boolean' ? s.doubleLastRound : DEFAULT_SETTINGS.doubleLastRound,
    showOpponentUsed: typeof s.showOpponentUsed === 'boolean' ? s.showOpponentUsed : DEFAULT_SETTINGS.showOpponentUsed,
    sets: s.sets === 1 || s.sets === 2 ? s.sets : DEFAULT_SETTINGS.sets,
  };
}

export function createGame(settings?: Partial<Settings>): GameState {
  return {
    settings: normalizeSettings(settings),
    phase: 'choosing',
    set: 1,
    round: 1,
    suddenDeath: false,
    picks: [null, null],
    used: [[], []],
    scores: [0, 0],
    history: [],
    winner: null,
  };
}

/** 지금 라운드의 점수 배수 (마지막 라운드 2배 옵션) */
export function roundMultiplier(state: Pick<GameState, 'settings' | 'round' | 'suddenDeath'>): number {
  return state.settings.doubleLastRound && !state.suddenDeath && state.round === ROUNDS_PER_SET ? 2 : 1;
}

/** 이 사람이 지금 이 숫자를 낼 수 있는지. 낼 수 있으면 null */
export function checkPick(state: GameState, player: number, n: unknown): PickError | null {
  if (state.phase !== 'choosing') return 'not_choosing';
  if (player !== 0 && player !== 1) return 'invalid_player';
  if (!isValidNumber(n)) return 'invalid_number';
  if (state.picks[player] !== null) return 'already_submitted';
  if (!state.suddenDeath && state.used[player].includes(n)) return 'number_used';
  return null;
}

/** 이 사람이 지금 낼 수 있는 숫자들 (제출 여부와 상관없이 세트 규칙만 본다) */
export function availableNumbers(state: GameState, player: PlayerIndex): number[] {
  if (state.suddenDeath) return [...NUMBERS];
  return NUMBERS.filter((n) => !state.used[player].includes(n));
}

function clone(state: GameState): GameState {
  return {
    ...state,
    settings: { ...state.settings },
    picks: [state.picks[0], state.picks[1]],
    used: [[...state.used[0]], [...state.used[1]]],
    scores: [state.scores[0], state.scores[1]],
    history: [...state.history],
  };
}

/** 숫자 제출. 두 사람 모두 내면 그 자리에서 라운드를 판정하고 phase가 reveal이 된다. */
export function submitPick(state: GameState, player: PlayerIndex, n: number): SubmitResult {
  const error = checkPick(state, player, n);
  if (error) return { ok: false, error };

  const next = clone(state);
  next.picks[player] = n;
  const [a, b] = next.picks;
  if (a === null || b === null) return { ok: true, state: next, resolved: null };

  const multiplier = roundMultiplier(next);
  const result = scoreRound(a, b, multiplier);
  const record: RoundRecord = {
    ...result,
    set: next.set,
    round: next.round,
    suddenDeath: next.suddenDeath,
    picks: [a, b],
    multiplier,
  };
  next.history.push(record);
  next.scores = [next.scores[0] + result.points[0], next.scores[1] + result.points[1]];
  if (!next.suddenDeath) {
    next.used[0].push(a);
    next.used[1].push(b);
  } else if (result.scorer !== null) {
    next.winner = result.scorer;
  }
  next.picks = [null, null];
  next.phase = 'reveal';
  return { ok: true, state: next, resolved: record };
}

/** 공개 화면이나 세트 종료 화면에서 다음 단계로 넘어간다. 넘어갈 게 없으면 그대로 돌려준다. */
export function advance(state: GameState): GameState {
  if (state.phase === 'reveal') {
    const next = clone(state);
    if (next.suddenDeath) {
      if (next.winner !== null) {
        next.phase = 'gameOver';
      } else {
        next.round += 1;
        next.phase = 'choosing';
      }
    } else if (next.round < ROUNDS_PER_SET) {
      next.round += 1;
      next.phase = 'choosing';
    } else {
      next.phase = 'setEnd';
    }
    return next;
  }

  if (state.phase === 'setEnd') {
    const next = clone(state);
    if (next.set < next.settings.sets) {
      next.set += 1;
      next.round = 1;
      next.used = [[], []];
      next.phase = 'choosing';
    } else if (next.scores[0] === next.scores[1]) {
      next.suddenDeath = true;
      next.round = 1;
      next.used = [[], []];
      next.phase = 'choosing';
    } else {
      next.winner = next.scores[0] > next.scores[1] ? 0 : 1;
      next.phase = 'gameOver';
    }
    return next;
  }

  return state;
}

/** setEnd에서 넘어가면 무엇이 되는지 (버튼 문구용) */
export function afterSetEnd(state: Pick<GameState, 'set' | 'settings' | 'scores'>): 'nextSet' | 'suddenDeath' | 'gameOver' {
  if (state.set < state.settings.sets) return 'nextSet';
  return state.scores[0] === state.scores[1] ? 'suddenDeath' : 'gameOver';
}

export function roundsOfSet(history: RoundRecord[], set: number): RoundRecord[] {
  return history.filter((r) => r.set === set && !r.suddenDeath);
}

export function isSetComplete(history: RoundRecord[], set: number): boolean {
  return roundsOfSet(history, set).length === ROUNDS_PER_SET;
}

/** 세트가 끝났을 때 각자 끝까지 내지 않은(숨긴) 숫자. 세트가 안 끝났으면 null */
export function hiddenNumbers(history: RoundRecord[], set: number): Pair<number> | null {
  const rounds = roundsOfSet(history, set);
  if (rounds.length !== ROUNDS_PER_SET) return null;
  const left = (p: PlayerIndex) => NUMBERS.filter((n) => !rounds.some((r) => r.picks[p] === n));
  const [a] = left(0);
  const [b] = left(1);
  return [a, b];
}

export function setPoints(history: RoundRecord[], set: number): Pair<number> {
  return roundsOfSet(history, set).reduce<Pair<number>>(
    (acc, r) => [acc[0] + r.points[0], acc[1] + r.points[1]],
    [0, 0],
  );
}

export function outcomeLabel(outcome: Outcome): string {
  switch (outcome) {
    case 'same':
      return '같은 숫자';
    case 'gap':
      return '2 이상 차이';
    case 'hankkeut':
      return '한 끗 차이!';
  }
}
