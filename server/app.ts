// HTTP 서버 + Socket.IO. 화면 파일(Vite 개발 서버나 빌드 결과)은 index.ts에서 붙인다.

import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express } from 'express';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ErrorCode, ServerToClientEvents } from '../shared/protocol';
import { lanAddresses } from './lan';
import { RoomManager, type Result } from './rooms';
import { buildView } from './views';

export interface GameServerOptions {
  /** 공개 후 다음 라운드까지 (기본: 카운트다운 1.5초 + 뒤집기 + 결과 3초) */
  revealMs?: number;
  /** 활동 없는 방 삭제 기준 (기본 1시간) */
  idleMs?: number;
  /** 방 청소 주기 (기본 1분) */
  sweepIntervalMs?: number;
}

export const DEFAULT_REVEAL_MS = 1500 + 700 + 3000;
export const DEFAULT_IDLE_MS = 60 * 60 * 1000;

export interface GameServer {
  app: Express;
  httpServer: HttpServer;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  rooms: RoomManager;
  close: () => Promise<void>;
}

export function createGameServer(opts: GameServerOptions = {}): GameServer {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    // 폰 화면이 꺼지면 연결이 조용히 끊기므로 빨리 알아채도록 짧게
    pingInterval: 5000,
    pingTimeout: 5000,
    // 개발 모드에서 Vite 화면 새로고침용 웹소켓과 같은 포트를 쓰므로 남의 연결을 끊지 않는다
    destroyUpgrade: false,
    serveClient: false,
  });

  const rooms = new RoomManager({
    revealMs: opts.revealMs ?? DEFAULT_REVEAL_MS,
    idleMs: opts.idleMs ?? DEFAULT_IDLE_MS,
    onChange(room) {
      for (const seat of [0, 1] as const) {
        const s = room.seats[seat];
        if (!s || s.sockets.size === 0) continue;
        const view = buildView(room, seat);
        for (const id of s.sockets) io.to(id).emit('room:state', view);
      }
      if (room.spectators.size > 0) {
        const view = buildView(room, null);
        for (const id of room.spectators) io.to(id).emit('room:state', view);
      }
    },
    onClosed(_room, sockets, reason) {
      for (const id of sockets) io.to(id).emit('room:closed', reason);
    },
    onNotice(sockets, message) {
      for (const id of sockets) io.to(id).emit('room:notice', message);
    },
  });

  const sweepTimer = setInterval(() => rooms.sweep(), opts.sweepIntervalMs ?? 60 * 1000);
  sweepTimer.unref();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.rooms.size });
  });

  // 맥북에서 localhost로 열었을 때 QR에 넣을 LAN 주소
  app.get('/api/info', (_req, res) => {
    const addr = httpServer.address() as AddressInfo | null;
    const port = addr?.port ?? 3000;
    const [ip] = lanAddresses();
    res.json({ lanUrl: ip ? `http://${ip}:${port}` : null });
  });

  io.on('connection', (socket) => {
    type AnyAck = (res: Result<object>) => void;
    const reply = (ack: unknown, res: Result<object>) => {
      if (typeof ack === 'function') (ack as AnyAck)(res);
    };
    const fail = (ack: unknown, error: ErrorCode) => reply(ack, { ok: false, error });

    /** 잘못된 입력이 와도 서버가 죽지 않게 감싼다 */
    const on = <A extends unknown[]>(event: keyof ClientToServerEvents, fn: (...args: A) => void) => {
      socket.on(event, ((...args: A) => {
        try {
          fn(...args);
        } catch (err) {
          console.error(`[${event}]`, err);
          const ack = args.at(-1);
          fail(ack, 'bad_request');
        }
      }) as never);
    };

    const sendState = (code: string) => {
      const room = rooms.rooms.get(code);
      const link = rooms.linkOf(socket.id);
      if (room && link) socket.emit('room:state', buildView(room, link.seat));
    };

    on('room:create', (p: { name?: unknown; prev?: never } | undefined, ack: unknown) => {
      const res = rooms.create(socket.id, p?.name, p?.prev);
      reply(ack, res);
    });

    on('room:join', (p: { code?: unknown; name?: unknown; prev?: never } | undefined, ack: unknown) => {
      const res = rooms.join(socket.id, p?.code, p?.name, p?.prev);
      reply(ack, res);
    });

    on('room:resume', (p: { code?: unknown; playerId?: unknown } | undefined, ack: unknown) => {
      const res = rooms.resume(socket.id, p?.code, p?.playerId);
      reply(ack, res);
    });

    on('room:spectate', (p: { code?: unknown } | undefined, ack: unknown) => {
      const res = rooms.spectate(socket.id, p?.code);
      if (!res.ok) return reply(ack, res);
      reply(ack, { ok: true });
      sendState(res.room.code);
    });

    on('room:leave', (ack: unknown) => reply(ack, rooms.leave(socket.id)));
    on('room:settings', (p: unknown, ack: unknown) => reply(ack, rooms.updateSettings(socket.id, p)));
    on('game:start', (ack: unknown) => reply(ack, rooms.start(socket.id)));
    on('game:pick', (p: { n?: unknown } | undefined, ack: unknown) => reply(ack, rooms.pick(socket.id, p?.n)));
    on('game:next', (ack: unknown) => reply(ack, rooms.next(socket.id)));
    on('game:rematch', (ack: unknown) => reply(ack, rooms.rematch(socket.id)));

    socket.on('disconnect', () => rooms.detach(socket.id));
  });

  return {
    app,
    httpServer,
    io,
    rooms,
    close: () =>
      new Promise<void>((resolve) => {
        clearInterval(sweepTimer);
        rooms.dispose();
        io.close(() => resolve());
      }),
  };
}
