import { useEffect, useState } from 'react';
import type { Toast as ToastData } from '../lib/useGame';

export function Dots() {
  return (
    <span className="dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/** 화면 위쪽 상태 띠 (연결 끊김 등) */
export function Banner({ children }: { children: React.ReactNode }) {
  return (
    <div className="banner" role="status">
      <Dots />
      <span>{children}</span>
    </div>
  );
}

/** 화면 아래쪽에 잠깐 뜨는 알림 */
export function Toast({ toast }: { toast: ToastData | null }) {
  const [shown, setShown] = useState<ToastData | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = setTimeout(() => setShown(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);
  if (!shown) return null;
  return (
    <div className="toast" role="alert" key={shown.id}>
      {shown.text}
    </div>
  );
}
