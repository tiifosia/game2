import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ErrorCode, ServerToClientEvents } from '../../../shared/protocol';

export type ClientError = ErrorCode | 'timeout' | 'offline';
export type CallResult<T = object> = ({ ok: true } & T) | { ok: false; error: ClientError };

/** 페이지 전체에서 소켓 하나만 쓴다. 끊기면 알아서 다시 연결한다. */
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  reconnectionDelay: 400,
  reconnectionDelayMax: 2000,
});

/** 서버에 요청하고 응답(ack)을 기다린다. 연결이 없으면 바로 실패한다. */
export function call<T = object>(event: keyof ClientToServerEvents, ...args: unknown[]): Promise<CallResult<T>> {
  if (!socket.connected) return Promise.resolve({ ok: false, error: 'offline' });
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 6000);
    (socket.emit as (...a: unknown[]) => void)(event, ...args, (res: CallResult<T>) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

/** 화면이 다시 켜지거나 앱으로 돌아왔을 때 바로 다시 연결해 본다 */
export function reconnectSoon() {
  if (!socket.connected) socket.connect();
}
