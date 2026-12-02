// 보는 사람마다 보내 줄 방 상태를 만든다.
// 여기서만 GameState를 RoomView로 바꾸므로, 비밀(상대가 고른 숫자)이 새는지 확인할 곳도 여기 하나다.

import {
  hiddenNumbers,
  isSetComplete,
  roundMultiplier,
  ROUNDS_PER_SET,
  setPoints,
  type GameState,
  type Pair,
  type PlayerIndex,
  type RoundRecord,
} from '../shared/game';
import type { GameView, PlayerView, RoomPhase, RoomView, RoundView, SetSummary } from '../shared/protocol';
import type { Room } from './rooms';

function roundView(r: RoundRecord): RoundView {
  return {
    set: r.set,
    round: r.round,
    suddenDeath: r.suddenDeath,
    picks: [r.picks[0], r.picks[1]],
    outcome: r.outcome,
    points: [r.points[0], r.points[1]],
    scorer: r.scorer,
    multiplier: r.multiplier,
  };
}

export function roomPhase(room: Room): RoomPhase {
  return room.game ? room.game.phase : 'lobby';
}

function gameView(room: Room, game: GameState, viewer: PlayerIndex | null, now: number): GameView {
  const showOpp = game.settings.showOpponentUsed;
  const used: Pair<number[] | null> = [null, null];
  for (const seat of [0, 1] as const) {
    if (viewer === seat || showOpp) used[seat] = [...game.used[seat]];
  }

  // 기록은 끝난 세트와 서든데스 라운드만. 진행 중인 세트의 기록은 기억력 싸움이라 보내지 않는다.
  const history = game.history
    .filter((r) => r.suddenDeath || isSetComplete(game.history, r.set))
    .map(roundView);

  const sets: SetSummary[] = [];
  for (let s = 1; s <= game.set; s++) {
    const hidden = hiddenNumbers(game.history, s);
    if (hidden) sets.push({ set: s, hidden, points: setPoints(game.history, s) });
  }

  const inReveal = game.phase === 'reveal';
  const last = game.history.at(-1);

  return {
    set: game.set,
    totalSets: game.settings.sets,
    round: game.round,
    roundsPerSet: ROUNDS_PER_SET,
    suddenDeath: game.suddenDeath,
    multiplier: roundMultiplier(game),
    scores: [game.scores[0], game.scores[1]],
    myPick: viewer === null ? null : game.picks[viewer],
    used,
    lastRound: inReveal && last ? roundView(last) : null,
    revealElapsedMs: inReveal && room.revealStartedAt !== null ? Math.max(0, now - room.revealStartedAt) : null,
    revealSeq: room.revealSeq,
    history,
    sets,
    winner: game.winner,
  };
}

export function buildView(room: Room, viewer: PlayerIndex | null, now = Date.now()): RoomView {
  const game = room.game;
  const players = ([0, 1] as const).map((seat): PlayerView | null => {
    const s = room.seats[seat];
    if (!s) return null;
    return {
      seat,
      name: s.name,
      connected: s.sockets.size > 0,
      isHost: room.host === seat,
      submitted: !!game && game.phase === 'choosing' && game.picks[seat] !== null,
    };
  }) as Pair<PlayerView | null>;

  return {
    code: room.code,
    you: viewer,
    phase: roomPhase(room),
    settings: { ...room.settings },
    players,
    game: game ? gameView(room, game, viewer, now) : null,
  };
}
