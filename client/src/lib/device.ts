// 폰 대응: 확대 막기, 진동, 화면 꺼짐 방지

import { useEffect } from 'react';
import media from 'nosleep.js/src/media.js';

/** 더블탭 확대는 CSS(touch-action)로, 핀치 확대는 여기서 막는다 (iOS Safari는 viewport 설정을 무시함) */
export function preventZoom() {
  const stop = (e: Event) => e.preventDefault();
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false },
  );
}

export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* 지원하지 않는 기기 */
  }
}

let sentinel: WakeLockSentinel | null = null;
let lastNativeTry = 0;
let video: HTMLVideoElement | null = null;

async function requestNative() {
  if (sentinel || document.visibilityState !== 'visible') return;
  const now = Date.now();
  if (now - lastNativeTry < 3000) return; // 거절당했으면 잠시 쉬었다가
  lastNativeTry = now;
  try {
    const s = await navigator.wakeLock.request('screen');
    sentinel = s;
    s.addEventListener('release', () => {
      if (sentinel === s) sentinel = null;
    });
  } catch {
    /* 거절됨 (화면이 안 보이거나 권한 없음): 무시 */
  }
}

/** nosleep.js와 같은 방식: 소리 없는 영상을 화면에 안 보이게 반복 재생 */
function fallbackVideo(): HTMLVideoElement {
  if (video) return video;
  const v = document.createElement('video');
  v.setAttribute('title', '화면 켜 두기');
  v.setAttribute('playsinline', '');
  for (const [type, src] of [
    ['webm', media.webm],
    ['mp4', media.mp4],
  ]) {
    const source = document.createElement('source');
    source.src = src;
    source.type = `video/${type}`;
    v.appendChild(source);
  }
  v.addEventListener('loadedmetadata', () => {
    if (v.duration <= 1) v.setAttribute('loop', '');
    else
      v.addEventListener('timeupdate', () => {
        if (v.currentTime > 0.5) v.currentTime = Math.random();
      });
  });
  video = v;
  return v;
}

/**
 * 게임 중 화면 꺼짐 방지.
 * HTTPS(배포한 사이트)나 localhost에서는 Screen Wake Lock을 쓴다.
 * 맥북 LAN 주소(http://192.168…)처럼 Wake Lock이 막힌 곳에서는 소리 없는 영상을 반복 재생해서 대신한다.
 * 영상은 사용자가 화면을 눌렀을 때만 재생을 시작할 수 있어서, 터치할 때마다 재생 중인지 확인한다.
 */
export function useKeepAwake(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const native = 'wakeLock' in navigator;
    const enable = () => {
      if (native) {
        void requestNative();
        return;
      }
      try {
        const v = fallbackVideo();
        if (v.paused) v.play().catch(() => {});
      } catch {
        /* 지원하지 않음: 무시 */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') enable();
    };
    enable();
    document.addEventListener('click', enable, true);
    document.addEventListener('touchend', enable, true);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('click', enable, true);
      document.removeEventListener('touchend', enable, true);
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => {});
      sentinel = null;
      video?.pause();
    };
  }, [active]);
}
