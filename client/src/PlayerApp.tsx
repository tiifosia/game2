import { other } from '../../shared/game';
import { Banner, Dots, Toast } from './components/Feedback';
import { useKeepAwake } from './lib/device';
import { useGame } from './lib/useGame';
import { GameOver } from './screens/GameOver';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { Play } from './screens/Play';
import { SetEnd } from './screens/SetEnd';

export function PlayerApp({ joinCode }: { joinCode: string | null }) {
  const api = useGame(joinCode);
  const { session, view, connected } = api;
  useKeepAwake(!!view);

  let screen: React.ReactNode;
  if (!session) {
    screen = <Home api={api} joinCode={joinCode} />;
  } else if (!view) {
    screen = (
      <main className="screen center-screen">
        <p className="muted">
          {connected ? '방에 다시 들어가는 중' : '서버에 연결하는 중'} <Dots />
        </p>
        <button className="btn btn-ghost" onClick={() => void api.leave()}>
          처음으로
        </button>
      </main>
    );
  } else {
    switch (view.phase) {
      case 'lobby':
        screen = <Lobby view={view} api={api} />;
        break;
      case 'choosing':
      case 'reveal':
        screen = <Play view={view} api={api} />;
        break;
      case 'setEnd':
        screen = <SetEnd view={view} onNext={() => void api.next()} />;
        break;
      case 'gameOver':
        screen = <GameOver view={view} onRematch={() => void api.rematch()} onLeave={() => void api.leave()} />;
        break;
    }
  }

  const opp = view && view.you !== null ? view.players[other(view.you)] : null;
  const oppAway = !!view && view.phase !== 'lobby' && !!opp && !opp.connected;

  return (
    <>
      {screen}
      {session && !connected && <Banner>연결이 끊겼어요. 다시 연결하는 중</Banner>}
      {connected && oppAway && <Banner>상대 연결 끊김, 기다리는 중</Banner>}
      <Toast toast={api.toast} />
    </>
  );
}
