// 통합 테스트: 실제 서버를 띄우고 socket.io-client 두 개로 한 세트를 진행한다.

import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import { createGameServer, type GameServer } from '../server/app';
import { RoomManager } from '../server/rooms';
import type { ClientToServerEvents, RoomView, ServerToClientEvents } from '../shared/protocol';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const REVEAL_MS = 60;
let server: GameServer;
let url: string;
const clients: Client[] = [];

beforeAll(async () => {
  server = createGameServer({ revealMs: REVEAL_MS });
  await new Promise<void>((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await server.close();
});

afterEach(() => {
  for (const c of clients.splice(0)) c.disconnect();
});

/** 받은 상태를 모두 기록하는 클라이언트 */
interface Probe {
  socket: Client;
  states: RoomView[];
  /** 서버가 보낸 모든 메시지 원문 (비밀 숫자가 섞였는지 검사용) */
  raw: { event: string; args: unknown[] }[];
  latest: () => RoomView;
  waitFor: (pred: (v: RoomView) => boolean, label?: string) => Promise<RoomView>;
}

async function client(): Promise<Probe> {
  const socket: Client = connect(url, { forceNew: true, transports: ['websocket'], reconnection: false });
  clients.push(socket);
  const states: RoomView[] = [];
  const raw: Probe['raw'] = [];
  const waiters: { pred: (v: RoomView) => boolean; resolve: (v: RoomView) => void }[] = [];
  socket.onAny((event, ...args) => raw.push({ event, args: JSON.parse(JSON.stringify(args)) }));
  socket.on('room:state', (v) => {
    states.push(v);
    for (const w of [...waiters]) {
      if (w.pred(v)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(v);
      }
    }
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return {
    socket,
    states,
    raw,
    latest: () => states.at(-1)!,
    waitFor: (pred, label = '상태') =>
      new Promise((resolve, reject) => {
        const last = states.at(-1);
        if (last && pred(last)) return resolve(last);
        const timer = setTimeout(() => reject(new Error(`${label} 기다리다 시간 초과`)), 2000);
        waiters.push({
          pred,
          resolve: (v) => {
            clearTimeout(timer);
            resolve(v);
          },
        });
      }),
  };
}

function emit<E extends keyof ClientToServerEvents>(c: Probe, event: E, ...args: unknown[]): Promise<any> {
  return new Promise((resolve) => {
    (c.socket.emit as (...a: unknown[]) => void)(event, ...args, resolve);
  });
}

/** 방 만들기 → 입장 → 시작까지 */
async function setupGame(settings: Record<string, unknown> = {}) {
  const a = await client();
  const b = await client();
  const created = await emit(a, 'room:create', { name: '가나' });
  expect(created).toMatchObject({ ok: true, seat: 0 });
  expect(created.code).toMatch(/^\d{4}$/);
  const joined = await emit(b, 'room:join', { code: created.code, name: '다라' });
  expect(joined).toMatchObject({ ok: true, seat: 1, code: created.code });
  if (Object.keys(settings).length) expect(await emit(a, 'room:settings', settings)).toEqual({ ok: true });
  expect(await emit(a, 'game:start')).toEqual({ ok: true });
  await a.waitFor((v) => v.phase === 'choosing');
  await b.waitFor((v) => v.phase === 'choosing');
  return { a, b, code: created.code as string, idA: created.playerId as string, idB: joined.playerId as string };
}

/** 어떤 메시지 안에든 'picks'나 'myPick' 값으로 이 숫자가 들어 있으면 찾아낸다 */
function findPickLeaks(value: unknown, path = ''): string[] {
  const leaks: string[] = [];
  if (Array.isArray(value)) value.forEach((v, i) => leaks.push(...findPickLeaks(v, `${path}[${i}]`)));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (/pick|pending|choice|secret|hidden/i.test(k) && v !== null && !(Array.isArray(v) && v.length === 0)) {
        leaks.push(`${path}.${k}=${JSON.stringify(v)}`);
      }
      leaks.push(...findPickLeaks(v, `${path}.${k}`));
    }
  }
  return leaks;
}

describe('한 세트 진행 (socket.io-client 두 개)', () => {
  it('방 생성 → 입장 → 한 세트 → 17:10, 공개 전 상대 숫자가 응답에 없다', async () => {
    const { a, b } = await setupGame({ sets: 1 });
    expect(a.latest().you).toBe(0);
    expect(b.latest().you).toBe(1);
    expect(a.latest().players.map((p) => p?.name)).toEqual(['가나', '다라']);

    const A = [6, 2, 4, 5, 3];
    const B = [3, 5, 4, 6, 2];
    for (let i = 0; i < 5; i++) {
      const round = i + 1;
      await a.waitFor((v) => v.phase === 'choosing' && v.game?.round === round, `${round}라운드`);
      await b.waitFor((v) => v.phase === 'choosing' && v.game?.round === round, `${round}라운드`);

      // A가 먼저 낸다
      const bRawBefore = b.raw.length;
      expect(await emit(a, 'game:pick', { n: A[i] })).toEqual({ ok: true });
      const bSeesSubmitted = await b.waitFor((v) => v.players[0]?.submitted === true, 'A 제출 표시');
      // A 화면에는 자기 숫자가 보인다
      expect(a.latest().game?.myPick).toBe(A[i]);

      // B가 받은 상태: A가 냈다는 사실만 있고 숫자는 없다
      expect(bSeesSubmitted.game?.myPick).toBeNull();
      expect(bSeesSubmitted.game?.lastRound).toBeNull();
      expect(bSeesSubmitted.game?.used[0]).toBeNull(); // 상대가 쓴 숫자 보기 꺼짐
      expect(bSeesSubmitted.game?.history).toEqual([]); // 진행 중인 세트 기록은 안 보낸다
      const sinceA = b.raw.slice(bRawBefore);
      expect(sinceA.length).toBeGreaterThan(0);
      for (const msg of sinceA) expect(findPickLeaks(msg.args)).toEqual([]);

      // 잘못된 제출은 서버가 거절
      expect(await emit(a, 'game:pick', { n: A[i] === 1 ? 2 : 1 })).toEqual({ ok: false, error: 'already_submitted' });
      if (i > 0) expect(await emit(b, 'game:pick', { n: B[i - 1] })).toEqual({ ok: false, error: 'number_used' });

      // B가 내면 둘 다 공개 상태가 된다
      expect(await emit(b, 'game:pick', { n: B[i] })).toEqual({ ok: true });
      const revealA = await a.waitFor((v) => v.phase === 'reveal' && v.game?.lastRound?.round === round, '공개');
      const revealB = await b.waitFor((v) => v.phase === 'reveal' && v.game?.lastRound?.round === round, '공개');
      expect(revealA.game?.lastRound?.picks).toEqual([A[i], B[i]]);
      expect(revealB.game?.lastRound).toEqual(revealA.game?.lastRound);
      expect(revealB.game?.revealSeq).toBe(round);

      // 공개 중에는 제출 불가 (차례가 아님)
      expect(await emit(a, 'game:pick', { n: 1 })).toEqual({ ok: false, error: 'not_choosing' });
    }

    const endA = await a.waitFor((v) => v.phase === 'setEnd', '세트 종료');
    const endB = await b.waitFor((v) => v.phase === 'setEnd', '세트 종료');
    expect(endA.game?.scores).toEqual([17, 10]);
    expect(endB.game?.scores).toEqual([17, 10]);
    expect(endA.game?.sets).toEqual([{ set: 1, hidden: [1, 1], points: [17, 10] }]);
    expect(endA.game?.history.map((r) => r.picks)).toEqual(A.map((n, i) => [n, B[i]]));
    expect(endA.game?.history.map((r) => r.points)).toEqual([
      [6, 0],
      [0, 5],
      [0, 0],
      [11, 0],
      [0, 5],
    ]);

    // 세트 종료 → 게임 종료 (1세트 설정)
    expect(await emit(b, 'game:next')).toEqual({ ok: true });
    const over = await a.waitFor((v) => v.phase === 'gameOver', '게임 종료');
    expect(over.game?.winner).toBe(0);

    // 다시 하기 → 같은 방 대기실
    expect(await emit(b, 'game:rematch')).toEqual({ ok: true });
    const lobby = await a.waitFor((v) => v.phase === 'lobby', '대기실');
    expect(lobby.game).toBeNull();
    expect(lobby.settings.sets).toBe(1);
    expect(lobby.players.every((p) => p !== null)).toBe(true);
  });

  it('A가 무엇을 냈든 B가 받는 상태는 똑같다 (정보가 새지 않음)', async () => {
    const g1 = await setupGame();
    const g2 = await setupGame();
    await emit(g1.a, 'game:pick', { n: 6 });
    await emit(g2.a, 'game:pick', { n: 1 });
    const v1 = await g1.b.waitFor((v) => v.players[0]?.submitted === true);
    const v2 = await g2.b.waitFor((v) => v.players[0]?.submitted === true);
    expect({ ...v1, code: 'x' }).toEqual({ ...v2, code: 'x' });

    // 관전자도 마찬가지
    const s1 = await client();
    const s2 = await client();
    expect(await emit(s1, 'room:spectate', { code: g1.code })).toEqual({ ok: true });
    expect(await emit(s2, 'room:spectate', { code: g2.code })).toEqual({ ok: true });
    const w1 = await s1.waitFor(() => true);
    const w2 = await s2.waitFor(() => true);
    expect(w1.you).toBeNull();
    expect(w1.game?.myPick).toBeNull();
    expect({ ...w1, code: 'x' }).toEqual({ ...w2, code: 'x' });
  });

  it('상대가 쓴 숫자 보기를 켜면 공개된 숫자만 보인다', async () => {
    const { a, b } = await setupGame({ showOpponentUsed: true });
    await emit(a, 'game:pick', { n: 6 });
    const before = await b.waitFor((v) => v.players[0]?.submitted === true);
    expect(before.game?.used).toEqual([[], []]); // 냈지만 아직 공개 전
    await emit(b, 'game:pick', { n: 3 });
    const next = await b.waitFor((v) => v.phase === 'choosing' && v.game?.round === 2);
    expect(next.game?.used).toEqual([[6], [3]]);
  });

  it('2배 옵션: 5라운드 5 vs 6 → +22', async () => {
    const { a, b } = await setupGame({ doubleLastRound: true, sets: 1 });
    for (const n of [1, 2, 3, 4]) {
      await a.waitFor((v) => v.phase === 'choosing' && v.game?.round === n);
      await emit(a, 'game:pick', { n });
      await emit(b, 'game:pick', { n });
    }
    await a.waitFor((v) => v.phase === 'choosing' && v.game?.round === 5);
    expect(a.latest().game?.multiplier).toBe(2);
    await emit(a, 'game:pick', { n: 5 });
    await emit(b, 'game:pick', { n: 6 });
    const r = await a.waitFor((v) => v.phase === 'reveal' && v.game?.lastRound?.round === 5);
    expect(r.game?.lastRound).toMatchObject({ outcome: 'hankkeut', points: [22, 0], multiplier: 2 });
    expect(r.game?.scores).toEqual([22, 0]);
  });
});

describe('방과 접속', () => {
  it('세 번째 사람은 들어갈 수 없다', async () => {
    const { code } = await setupGame();
    const c = await client();
    expect(await emit(c, 'room:join', { code, name: '마바' })).toEqual({ ok: false, error: 'room_full' });
  });

  it('없는 방, 빈 닉네임, 방장 아닌 사람의 시작/설정은 거절', async () => {
    const a = await client();
    const b = await client();
    expect(await emit(a, 'room:join', { code: '0000', name: '가나' })).toEqual({ ok: false, error: 'room_not_found' });
    expect(await emit(a, 'room:create', { name: '   ' })).toEqual({ ok: false, error: 'invalid_name' });
    const { code } = await emit(a, 'room:create', { name: '가나' });
    expect(await emit(a, 'game:start')).toEqual({ ok: false, error: 'need_two' });
    await emit(b, 'room:join', { code, name: '다라' });
    expect(await emit(b, 'game:start')).toEqual({ ok: false, error: 'not_host' });
    expect(await emit(b, 'room:settings', { sets: 1 })).toEqual({ ok: false, error: 'not_host' });
    expect(await emit(b, 'game:pick', { n: 3 })).toEqual({ ok: false, error: 'not_choosing' });
  });

  it('이상한 입력이 와도 서버는 멀쩡하다', async () => {
    const { a } = await setupGame();
    expect(await emit(a, 'game:pick', { n: '6' })).toEqual({ ok: false, error: 'invalid_number' });
    expect(await emit(a, 'game:pick', null)).toEqual({ ok: false, error: 'invalid_number' });
    expect(await emit(a, 'game:pick', { n: 9 })).toEqual({ ok: false, error: 'invalid_number' });
    expect(await emit(a, 'room:resume', { code: 1234, playerId: {} })).toEqual({ ok: false, error: 'session_expired' });
    expect(await emit(a, 'game:pick', { n: 6 })).toEqual({ ok: true });
  });

  it('끊겼다가 같은 id로 다시 들어오면 같은 자리로 돌아온다', async () => {
    const { a, b, code, idB } = await setupGame();
    await emit(b, 'game:pick', { n: 4 });
    b.socket.disconnect();
    const waiting = await a.waitFor((v) => v.players[1]?.connected === false, '연결 끊김 표시');
    expect(waiting.players[1]?.name).toBe('다라');

    const b2 = await client();
    expect(await emit(b2, 'room:resume', { code, playerId: idB })).toEqual({ ok: true, code, seat: 1, playerId: idB });
    const back = await b2.waitFor((v) => v.you === 1);
    expect(back.phase).toBe('choosing');
    expect(back.game?.myPick).toBe(4); // 이미 낸 숫자도 그대로
    await a.waitFor((v) => v.players[1]?.connected === true, '다시 연결 표시');

    // 남의 id로는 들어갈 수 없다
    const c = await client();
    expect(await emit(c, 'room:resume', { code, playerId: 'nope' })).toEqual({ ok: false, error: 'session_expired' });
  });

  it('게임 중에 나가면 남은 사람은 대기실로, 알림을 받는다', async () => {
    const { a, b } = await setupGame();
    const notice = new Promise<string>((resolve) => a.socket.once('room:notice', resolve));
    expect(await emit(b, 'room:leave')).toEqual({ ok: true });
    expect(await notice).toContain('다라');
    const v = await a.waitFor((s) => s.phase === 'lobby');
    expect(v.players[1]).toBeNull();
    expect(v.players[0]?.isHost).toBe(true);
  });

  it('방장이 나가면 남은 사람이 방장이 된다', async () => {
    const a = await client();
    const b = await client();
    const { code } = await emit(a, 'room:create', { name: '가나' });
    await emit(b, 'room:join', { code, name: '다라' });
    await emit(a, 'room:leave');
    const v = await b.waitFor((s) => s.players[0] === null);
    expect(v.players[1]?.isHost).toBe(true);
    expect(await emit(b, 'room:settings', { sets: 1 })).toEqual({ ok: true });
  });

  it('재접속 id는 상대에게 절대 보내지 않는다', async () => {
    const { a, b, idA, idB } = await setupGame();
    for (const msg of [...a.raw, ...b.raw]) {
      const text = JSON.stringify(msg);
      expect(text).not.toContain(idA);
      expect(text).not.toContain(idB);
    }
  });
});

describe('방 청소', () => {
  it('1시간 동안 활동이 없으면 방을 지운다', () => {
    let now = 0;
    const closed: string[] = [];
    const m = new RoomManager({
      revealMs: 10,
      idleMs: 60 * 60 * 1000,
      now: () => now,
      onClosed: (room, _sockets, reason) => closed.push(`${room.code}:${reason}`),
    });
    const r1 = m.create('s1', '가나');
    if (!r1.ok) throw new Error();
    now = 30 * 60 * 1000;
    const r2 = m.create('s2', '다라');
    if (!r2.ok) throw new Error();

    now = 60 * 60 * 1000 - 1;
    expect(m.sweep()).toEqual([]);
    now = 60 * 60 * 1000;
    expect(m.sweep()).toEqual([r1.code]);
    expect(closed).toEqual([`${r1.code}:idle`]);

    // 활동이 있으면 다시 1시간
    m.updateSettings('s2', { sets: 1 });
    now = 60 * 60 * 1000 + 59 * 60 * 1000;
    expect(m.sweep()).toEqual([]);
    expect(m.rooms.has(r2.code)).toBe(true);
    m.dispose();
  });
});
