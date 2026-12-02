import { HostApp } from './host/HostApp';
import { PlayerApp } from './PlayerApp';

export function App() {
  const path = window.location.pathname;
  const host = path.match(/^\/host(?:\/(\d{4}))?\/?$/);
  if (host) return <HostApp code={host[1] ?? null} />;
  const join = path.match(/^\/join\/(\d{4})\/?$/);
  return <PlayerApp joinCode={join?.[1] ?? null} />;
}
