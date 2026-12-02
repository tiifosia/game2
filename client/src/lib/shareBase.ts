import { useEffect, useState } from 'react';

function isLocalHost(h: string) {
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
}

/**
 * QR에 넣을 주소의 앞부분.
 * 맥북에서 localhost로 연 경우 폰이 접속할 수 있는 LAN 주소를 서버에게 물어본다.
 */
export function useShareBase(): string {
  const [base, setBase] = useState(() => window.location.origin);
  useEffect(() => {
    if (!isLocalHost(window.location.hostname)) return;
    let alive = true;
    fetch('/api/info')
      .then((r) => r.json())
      .then((j: { lanUrl?: string | null }) => {
        if (alive && j.lanUrl) setBase(j.lanUrl);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return base;
}

export function joinUrl(base: string, code: string) {
  return `${base}/join/${code}`;
}

/** 화면에 보여 줄 짧은 주소 (http:// 생략) */
export function prettyUrl(url: string) {
  return url.replace(/^https?:\/\//, '');
}
