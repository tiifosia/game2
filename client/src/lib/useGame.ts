// 플레이어 화면의 상태: 소켓 연결, 내 자리(세션), 서버가 보낸 방 상태, 알림

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Settings } from '../../../shared/game';
import type { JoinedInfo, RoomView } from '../../../shared/protocol';
import { errorText } from './messages';
import { call, reconnectSoon, socket, type CallResult } from './socket';
import { loadSession, saveName, saveSession, type Session } from './storage';

export interface Toast {
  id: number;
  text: string;
}

export interface GameApi {
  session: Session | null;
  view: RoomView | null;
  connected: boolean;
  toast: Toast | null;
  busy: boolean;
  create: (name: string) => Promise<boolean>;
  join: (code: string, name: string) => Promise<boolean>;
  leave: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  start: () => Promise<void>;
  pick: (n: number) => Promise<boolean>;
  next: () => Promise<void>;
  rematch: () => Promise<void>;
  showToast: (text: string) => void;
}

export function useGame(joinCode: string | null): GameApi {
  // QR로 다른 방에 들어온 경우, 예전 방 자리는 들어갈 때 정리하도록 따로 보관한다
  const stored = useRef(loadSession());
  const initial = stored.current && (!joinCode || stored.current.code === joinCode) ? stored.current : null;

  const [session, setSessionState] = useState<Session | null>(initial);
  const [view, setView] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(socket.connected);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);

  const sessionRef = useRef(session);
  const joiningRef = useRef(false);

  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now() + Math.random(), text });
  }, []);

  const setSession = useCallback((s: Session | null) => {
    sessionRef.current = s;
    stored.current = s;
    saveSession(s);
    setSessionState(s);
    if (!s) setView(null);
  }, []);

  useEffect(() => {
    let alive = true;

    const resume = async () => {
      const s = sessionRef.current;
      if (!s) return;
      const res = await call<JoinedInfo>('room:resume', s);
      if (!alive || sessionRef.current !== s) return;
      if (!res.ok && res.error !== 'timeout' && res.error !== 'offline') {
        setSession(null);
        showToast('방이 사라졌어요. 새로 만들거나 다시 입장해 주세요');
      }
    };

    const onConnect = () => {
      setConnected(true);
      void resume();
    };
    const onDisconnect = () => setConnected(false);
    const onState = (v: RoomView) => {
      const s = sessionRef.current;
      if (joiningRef.current || (s && s.code === v.code)) setView(v);
    };
    const onClosed = (reason: 'idle' | 'left') => {
      setSession(null);
      showToast(reason === 'idle' ? '1시간 동안 활동이 없어서 방이 닫혔어요' : '방이 닫혔어요');
    };
    const onNotice = (msg: string) => showToast(msg);
    const onWake = () => {
      if (document.visibilityState === 'visible') reconnectSoon();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:closed', onClosed);
    socket.on('room:notice', onNotice);
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('pageshow', onWake);
    window.addEventListener('online', onWake);
    if (socket.connected) onConnect();

    return () => {
      alive = false;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:closed', onClosed);
      socket.off('room:notice', onNotice);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('pageshow', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [setSession, showToast]);

  /** 실패하면 알림을 띄우고 false */
  const run = useCallback(
    async <T,>(p: Promise<CallResult<T>>): Promise<CallResult<T>> => {
      const res = await p;
      if (!res.ok) showToast(errorText(res.error));
      return res;
    },
    [showToast],
  );

  const enter = useCallback(
    async (event: 'room:create' | 'room:join', payload: Record<string, unknown>, name: string) => {
      saveName(name);
      setBusy(true);
      joiningRef.current = true;
      const prev = stored.current ?? undefined;
      const res = await run(call<JoinedInfo>(event, { ...payload, name, prev }));
      joiningRef.current = false;
      setBusy(false);
      if (!res.ok) return false;
      setSession({ code: res.code, playerId: res.playerId });
      if (window.location.pathname !== '/') window.history.replaceState(null, '', '/');
      return true;
    },
    [run, setSession],
  );

  return {
    session,
    view: session && view?.code === session.code ? view : null,
    connected,
    toast,
    busy,
    showToast,
    create: (name) => enter('room:create', {}, name),
    join: (code, name) => enter('room:join', { code }, name),
    leave: async () => {
      await call('room:leave');
      setSession(null);
    },
    updateSettings: async (patch) => {
      await run(call('room:settings', patch));
    },
    start: async () => {
      await run(call('game:start'));
    },
    pick: async (n) => (await run(call('game:pick', { n }))).ok,
    next: async () => {
      await run(call('game:next'));
    },
    rematch: async () => {
      await run(call('game:rematch'));
    },
  };
}
