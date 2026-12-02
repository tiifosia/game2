// localStorage는 사생활 보호 모드 등에서 막힐 수 있어서 항상 try/catch로 감싼다.

export interface Session {
  code: string;
  playerId: string;
}

const SESSION_KEY = 'hankkeut.session';
const NAME_KEY = 'hankkeut.name';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* 저장이 막혀도 게임은 계속된다 (새로고침하면 복귀만 안 됨) */
  }
}

export function loadSession(): Session | null {
  const raw = read(SESSION_KEY);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<Session>;
    if (typeof s.code === 'string' && typeof s.playerId === 'string') return { code: s.code, playerId: s.playerId };
  } catch {
    /* 깨진 값은 무시 */
  }
  return null;
}

export function saveSession(s: Session | null) {
  write(SESSION_KEY, s ? JSON.stringify(s) : null);
}

export function loadName(): string {
  return read(NAME_KEY) ?? '';
}

export function saveName(name: string) {
  write(NAME_KEY, name);
}
