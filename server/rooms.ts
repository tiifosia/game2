// 방 관리: 방 상태는 서버 메모리에만 둔다.
// 소켓 라이브러리와 떨어뜨려 두어서 테스트에서 바로 부를 수 있다.

import { randomBytes } from 'node:crypto';
import {
  advance,
  createGame,
  normalizeSettings,
  other,
  submitPick,
  type GameState,
  type Pair,
  type PlayerIndex,
  type Settings,
} from '../shared/game';
import { cleanName, ROOM_CODE_RE, type ErrorCode, type JoinedInfo, type PrevSession } from '../shared/protocol';

export interface SeatState {
  /** 재접속용 비밀 id. 다른 사람에게 절대 보내지 않는다 */
  id: string;
  name: string;
  sockets: Set<string>;
}

export interface Room {
  code: string;
  settings: Settings;
  seats: Pair<SeatState | null>;
  host: PlayerIndex;
  game: GameState | null;
  lastActivity: number;
  revealSeq: number;
  revealStartedAt: number | null;
  revealTimer: ReturnType<typeof setTimeout> | null;
  spectators: Set<string>;
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode };

interface SocketLink {
  code: string;
  /** null이면 관전자 */
  seat: PlayerIndex | null;
}

export interface RoomManagerOptions {
  /** 공개 후 다음 라운드로 자동으로 넘어가기까지 (카운트다운 + 뒤집기 + 결과 보여주기) */
  revealMs: number;
  /** 이 시간 동안 아무 활동이 없으면 방을 지운다 */
  idleMs: number;
  now?: () => number;
  onChange?: (room: Room) => void;
  onClosed?: (room: Room, sockets: string[], reason: 'idle' | 'left') => void;
  onNotice?: (sockets: string[], message: string) => void;
}

export class RoomManager {
  readonly rooms = new Map<string, Room>();
  private links = new Map<string, SocketLink>();
  private opts: Required<Omit<RoomManagerOptions, 'onChange' | 'onClosed' | 'onNotice'>> &
    Pick<RoomManagerOptions, 'onChange' | 'onClosed' | 'onNotice'>;

  constructor(opts: RoomManagerOptions) {
    this.opts = { now: () => Date.now(), ...opts };
  }

  private now() {
    return this.opts.now();
  }

  private changed(room: Room) {
    room.lastActivity = this.now();
    this.opts.onChange?.(room);
  }

  private newCode(): string {
    for (let i = 0; i < 10000; i++) {
      const code = String(1000 + Math.floor(Math.random() * 9000));
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('빈 방 코드가 없어요');
  }

  private newPlayerId(): string {
    return randomBytes(18).toString('base64url');
  }

  socketsOf(room: Room): string[] {
    const ids: string[] = [];
    for (const s of room.seats) if (s) ids.push(...s.sockets);
    ids.push(...room.spectators);
    return ids;
  }

  linkOf(socketId: string): SocketLink | undefined {
    return this.links.get(socketId);
  }

  private roomOf(socketId: string): { room: Room; seat: PlayerIndex | null } | null {
    const link = this.links.get(socketId);
    if (!link) return null;
    const room = this.rooms.get(link.code);
    if (!room) {
      this.links.delete(socketId);
      return null;
    }
    return { room, seat: link.seat };
  }

  private seatedRoom(socketId: string): Result<{ room: Room; seat: PlayerIndex }> {
    const found = this.roomOf(socketId);
    if (!found || found.seat === null) return { ok: false, error: 'not_in_room' };
    return { ok: true, room: found.room, seat: found.seat };
  }

  /** 이 소켓을 원래 있던 방에서 떼어 낸다 (자리는 그대로 둔다) */
  detach(socketId: string): void {
    const found = this.roomOf(socketId);
    this.links.delete(socketId);
    if (!found) return;
    const { room, seat } = found;
    if (seat === null) {
      room.spectators.delete(socketId);
      return;
    }
    room.seats[seat]?.sockets.delete(socketId);
    this.changed(room);
  }

  private attach(room: Room, seat: PlayerIndex | null, socketId: string) {
    this.detach(socketId);
    this.links.set(socketId, { code: room.code, seat });
    if (seat === null) room.spectators.add(socketId);
    else room.seats[seat]!.sockets.add(socketId);
  }

  private joined(room: Room, seat: PlayerIndex): Result<JoinedInfo> {
    return { ok: true, code: room.code, seat, playerId: room.seats[seat]!.id };
  }

  /** 예전 방 자리를 정리한다 (다른 방을 만들거나 들어갈 때) */
  private abandon(prev: PrevSession | undefined) {
    if (!prev || typeof prev.code !== 'string' || typeof prev.playerId !== 'string') return;
    const room = this.rooms.get(prev.code);
    if (!room) return;
    const seat = room.seats.findIndex((s) => s?.id === prev.playerId);
    if (seat === 0 || seat === 1) this.removeSeat(room, seat);
  }

  create(socketId: string, rawName: unknown, prev?: PrevSession): Result<JoinedInfo> {
    const name = cleanName(rawName);
    if (!name) return { ok: false, error: 'invalid_name' };
    this.abandon(prev);
    const room: Room = {
      code: this.newCode(),
      settings: normalizeSettings(),
      seats: [{ id: this.newPlayerId(), name, sockets: new Set() }, null],
      host: 0,
      game: null,
      lastActivity: this.now(),
      revealSeq: 0,
      revealStartedAt: null,
      revealTimer: null,
      spectators: new Set(),
    };
    this.rooms.set(room.code, room);
    this.attach(room, 0, socketId);
    this.changed(room);
    return this.joined(room, 0);
  }

  join(socketId: string, rawCode: unknown, rawName: unknown, prev?: PrevSession): Result<JoinedInfo> {
    const name = cleanName(rawName);
    if (!name) return { ok: false, error: 'invalid_name' };
    if (typeof rawCode !== 'string' || !ROOM_CODE_RE.test(rawCode)) return { ok: false, error: 'room_not_found' };
    if (prev && prev.code !== rawCode) this.abandon(prev);
    const room = this.rooms.get(rawCode);
    if (!room) return { ok: false, error: 'room_not_found' };

    // 같은 방의 예전 자리가 그대로 있으면 그 자리로 돌아간다
    if (prev && prev.code === rawCode) {
      const mine = room.seats.findIndex((s) => s?.id === prev.playerId);
      if (mine === 0 || mine === 1) {
        room.seats[mine]!.name = name;
        this.attach(room, mine, socketId);
        this.changed(room);
        return this.joined(room, mine);
      }
    }

    const seat = room.seats[0] === null ? 0 : room.seats[1] === null ? 1 : -1;
    if (seat === -1) return { ok: false, error: 'room_full' };
    if (room.game) return { ok: false, error: 'game_in_progress' };
    room.seats[seat] = { id: this.newPlayerId(), name, sockets: new Set() };
    this.attach(room, seat, socketId);
    this.changed(room);
    return this.joined(room, seat);
  }

  resume(socketId: string, rawCode: unknown, playerId: unknown): Result<JoinedInfo> {
    if (typeof rawCode !== 'string' || typeof playerId !== 'string') return { ok: false, error: 'session_expired' };
    const room = this.rooms.get(rawCode);
    if (!room) return { ok: false, error: 'session_expired' };
    const seat = room.seats.findIndex((s) => s?.id === playerId);
    if (seat !== 0 && seat !== 1) return { ok: false, error: 'session_expired' };
    this.attach(room, seat, socketId);
    this.changed(room);
    return this.joined(room, seat);
  }

  spectate(socketId: string, rawCode: unknown): Result<{ room: Room }> {
    if (typeof rawCode !== 'string') return { ok: false, error: 'room_not_found' };
    const room = this.rooms.get(rawCode);
    if (!room) return { ok: false, error: 'room_not_found' };
    this.attach(room, null, socketId);
    room.lastActivity = this.now();
    return { ok: true, room };
  }

  private removeSeat(room: Room, seat: PlayerIndex) {
    const leaving = room.seats[seat];
    if (!leaving) return;
    for (const id of leaving.sockets) this.links.delete(id);
    room.seats[seat] = null;

    const rest = room.seats[other(seat)];
    if (!rest) {
      this.closeRoom(room, 'left');
      return;
    }
    if (room.game) {
      this.clearRevealTimer(room);
      room.game = null;
      this.opts.onNotice?.([...rest.sockets, ...room.spectators], `${leaving.name} 님이 방을 나가서 게임이 끝났어요`);
    }
    if (room.host === seat) room.host = other(seat);
    this.changed(room);
  }

  leave(socketId: string): Result {
    const found = this.roomOf(socketId);
    if (!found) return { ok: true };
    if (found.seat === null) {
      this.detach(socketId);
      return { ok: true };
    }
    this.removeSeat(found.room, found.seat);
    return { ok: true };
  }

  updateSettings(socketId: string, patch: unknown): Result {
    const r = this.seatedRoom(socketId);
    if (!r.ok) return r;
    const { room, seat } = r;
    if (room.host !== seat) return { ok: false, error: 'not_host' };
    if (room.game) return { ok: false, error: 'game_in_progress' };
    if (!patch || typeof patch !== 'object') return { ok: false, error: 'bad_request' };
    room.settings = normalizeSettings({ ...room.settings, ...(patch as Partial<Settings>) });
    this.changed(room);
    return { ok: true };
  }

  start(socketId: string): Result {
    const r = this.seatedRoom(socketId);
    if (!r.ok) return r;
    const { room, seat } = r;
    if (room.host !== seat) return { ok: false, error: 'not_host' };
    if (room.game) return { ok: false, error: 'game_in_progress' };
    if (!room.seats[0] || !room.seats[1]) return { ok: false, error: 'need_two' };
    room.game = createGame(room.settings);
    room.revealStartedAt = null;
    this.changed(room);
    return { ok: true };
  }

  pick(socketId: string, n: unknown): Result {
    const r = this.seatedRoom(socketId);
    if (!r.ok) return r;
    const { room, seat } = r;
    if (!room.game) return { ok: false, error: 'not_choosing' };
    const res = submitPick(room.game, seat, n as number);
    if (!res.ok) return res;
    room.game = res.state;
    if (res.resolved) {
      room.revealSeq += 1;
      room.revealStartedAt = this.now();
      this.scheduleAdvance(room);
    }
    this.changed(room);
    return { ok: true };
  }

  private clearRevealTimer(room: Room) {
    if (room.revealTimer) clearTimeout(room.revealTimer);
    room.revealTimer = null;
  }

  private scheduleAdvance(room: Room) {
    this.clearRevealTimer(room);
    const seq = room.revealSeq;
    room.revealTimer = setTimeout(() => {
      room.revealTimer = null;
      if (!this.rooms.has(room.code) || !room.game || room.game.phase !== 'reveal' || room.revealSeq !== seq) return;
      room.game = advance(room.game);
      room.revealStartedAt = null;
      this.changed(room);
    }, this.opts.revealMs);
  }

  /** 세트 종료 화면에서 다음으로 */
  next(socketId: string): Result {
    const r = this.seatedRoom(socketId);
    if (!r.ok) return r;
    const { room } = r;
    if (!room.game || room.game.phase !== 'setEnd') return { ok: false, error: 'cannot_advance' };
    room.game = advance(room.game);
    this.changed(room);
    return { ok: true };
  }

  /** 게임 종료 화면에서 같은 방 대기실로 */
  rematch(socketId: string): Result {
    const r = this.seatedRoom(socketId);
    if (!r.ok) return r;
    const { room } = r;
    if (!room.game || room.game.phase !== 'gameOver') return { ok: false, error: 'cannot_advance' };
    room.game = null;
    room.revealStartedAt = null;
    this.changed(room);
    return { ok: true };
  }

  private closeRoom(room: Room, reason: 'idle' | 'left') {
    this.clearRevealTimer(room);
    const sockets = this.socketsOf(room);
    for (const id of sockets) this.links.delete(id);
    this.rooms.delete(room.code);
    this.opts.onClosed?.(room, sockets, reason);
  }

  /** 1시간(idleMs) 동안 아무 활동이 없던 방을 지운다 */
  sweep(): string[] {
    const now = this.now();
    const removed: string[] = [];
    for (const room of [...this.rooms.values()]) {
      if (now - room.lastActivity >= this.opts.idleMs) {
        removed.push(room.code);
        this.closeRoom(room, 'idle');
      }
    }
    return removed;
  }

  /** 방 활동 시각만 갱신 (상태 변화 없음) */
  touch(socketId: string) {
    const found = this.roomOf(socketId);
    if (found) found.room.lastActivity = this.now();
  }

  dispose() {
    for (const room of this.rooms.values()) this.clearRevealTimer(room);
    this.rooms.clear();
    this.links.clear();
  }
}
