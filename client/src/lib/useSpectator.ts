// 관전 화면(맥북)의 상태. 플레이어 자리는 차지하지 않는다.

import { useEffect, useState } from 'react';
import type { RoomView } from '../../../shared/protocol';
import { call, reconnectSoon, socket } from './socket';

export type SpectatorStatus = 'connecting' | 'watching' | 'not_found' | 'closed';

export function useSpectator(code: string) {
  const [view, setView] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<SpectatorStatus>('connecting');
  const [connected, setConnected] = useState(socket.connected);

  useEffect(() => {
    let alive = true;
    const watch = async () => {
      const res = await call('room:spectate', { code });
      if (!alive) return;
      if (res.ok) setStatus('watching');
      else if (res.error === 'room_not_found') setStatus('not_found');
    };
    const onConnect = () => {
      setConnected(true);
      void watch();
    };
    const onDisconnect = () => setConnected(false);
    const onState = (v: RoomView) => {
      if (v.code === code) setView(v);
    };
    const onClosed = () => {
      setView(null);
      setStatus('closed');
    };
    const onWake = () => {
      if (document.visibilityState === 'visible') reconnectSoon();
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:closed', onClosed);
    document.addEventListener('visibilitychange', onWake);
    if (socket.connected) onConnect();
    return () => {
      alive = false;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:closed', onClosed);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [code]);

  return { view, status, connected };
}
