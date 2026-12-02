// 서버와 화면이 주고받는 메시지 모양.
// 화면에 보내는 상태(RoomView)는 보는 사람마다 따로 만든다.
// 두 사람이 모두 내기 전에는 상대가 고른 숫자가 어디에도 들어가지 않는다.

import type { Outcome, Pair, PlayerIndex, Settings } from './game';

export type RoomPhase = 'lobby' | 'choosing' | 'reveal' | 'setEnd' | 'gameOver';

export interface PlayerView {
  seat: PlayerIndex;
  name: string;
  connected: boolean;
  isHost: boolean;
  /** 이번 라운드에 제출했는지 (숫자는 없음) */
  submitted: boolean;
}

/** 이미 공개된 라운드 기록 */
export interface RoundView {
  set: number;
  round: number;
  suddenDeath: boolean;
  picks: Pair<number>;
  outcome: Outcome;
  points: Pair<number>;
  scorer: PlayerIndex | null;
  multiplier: number;
}

export interface SetSummary {
  set: number;
  hidden: Pair<number>;
  points: Pair<number>;
}

export interface GameView {
  set: number;
  totalSets: number;
  round: number;
  roundsPerSet: number;
  suddenDeath: boolean;
  /** 지금 라운드 점수 배수 */
  multiplier: number;
  scores: Pair<number>;
  /** 내가 이번 라운드에 낸 숫자. 관전자나 아직 안 낸 경우 null */
  myPick: number | null;
  /**
   * 이번 세트에 이미 쓴 숫자. 자리별.
   * 플레이어: 내 것은 항상, 상대 것은 '상대가 쓴 숫자 보기'가 켜졌을 때만.
   * 관전자: 옵션이 켜졌을 때만 둘 다.
   */
  used: Pair<number[] | null>;
  /** 방금 공개된 라운드. reveal 단계에서만 있다 */
  lastRound: RoundView | null;
  /** 공개가 시작된 뒤 지난 시간(ms). 새로고침해서 들어온 경우 카운트다운을 건너뛰는 데 쓴다 */
  revealElapsedMs: number | null;
  /** 공개 횟수. 화면이 새 공개를 알아보는 데 쓴다 */
  revealSeq: number;
  /** 끝난 세트와 공개된 서든데스 라운드 기록 */
  history: RoundView[];
  /** 끝난 세트 요약 (숨긴 숫자 포함) */
  sets: SetSummary[];
  winner: PlayerIndex | null;
}

export interface RoomView {
  code: string;
  /** 내 자리. 관전자는 null */
  you: PlayerIndex | null;
  phase: RoomPhase;
  settings: Settings;
  players: Pair<PlayerView | null>;
  game: GameView | null;
}

export type ErrorCode =
  | 'bad_request'
  | 'invalid_name'
  | 'room_not_found'
  | 'room_full'
  | 'session_expired'
  | 'not_in_room'
  | 'not_host'
  | 'need_two'
  | 'game_in_progress'
  | 'not_choosing'
  | 'invalid_player'
  | 'invalid_number'
  | 'already_submitted'
  | 'number_used'
  | 'cannot_advance';

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: ErrorCode }) => void;

export interface JoinedInfo {
  code: string;
  playerId: string;
  seat: PlayerIndex;
}

export interface PrevSession {
  code: string;
  playerId: string;
}

export interface ClientToServerEvents {
  'room:create': (p: { name: string; prev?: PrevSession }, ack: Ack<JoinedInfo>) => void;
  'room:join': (p: { code: string; name: string; prev?: PrevSession }, ack: Ack<JoinedInfo>) => void;
  'room:resume': (p: { code: string; playerId: string }, ack: Ack<JoinedInfo>) => void;
  'room:spectate': (p: { code: string }, ack: Ack) => void;
  'room:leave': (ack?: Ack) => void;
  'room:settings': (p: Partial<Settings>, ack?: Ack) => void;
  'game:start': (ack?: Ack) => void;
  'game:pick': (p: { n: number }, ack?: Ack) => void;
  'game:next': (ack?: Ack) => void;
  'game:rematch': (ack?: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (view: RoomView) => void;
  'room:notice': (message: string) => void;
  'room:closed': (reason: 'idle' | 'left') => void;
}

export const NAME_MAX = 10;
export const ROOM_CODE_RE = /^\d{4}$/;

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // 제어 문자 제거, 공백 정리
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!name) return null;
  return Array.from(name).slice(0, NAME_MAX).join('');
}
