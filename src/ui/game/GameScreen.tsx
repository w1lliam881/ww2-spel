import { useTranslation } from 'react-i18next';
import { formatGameDate, localize } from '../../i18n/localize';
import { useGameStore } from '../../store/gameStore';
import { TopBar } from '../layout/TopBar';
import { WorldMap } from '../map/WorldMap';
import './GameScreen.css';

/** Stage 1 placeholder: the map with the player's regions outlined; time controls come in Stage 2. */
export function GameScreen() {
  const { t } = useTranslation();
  const bundle = useGameStore((s) => s.bundle);
  const state = useGameStore((s) => s.state);
  const lang = useGameStore((s) => s.lang);
  const select = useGameStore((s) => s.select);
  const back = useGameStore((s) => s.back);
  const openCredits = useGameStore((s) => s.openCredits);
  if (!bundle || !state) return null;

  const player = state.playerPolity;
  const polity = player !== null && Object.hasOwn(bundle.polities, player) ? bundle.polities[player] : undefined;

  return (
    <div className="screen game-screen">
      <TopBar
        centre={
          <div className="game-screen__player">
            {polity && (
              <>
                <span className="game-screen__label">{t('game.playingAs')}</span>
                <span className="game-screen__swatch" style={{ backgroundColor: polity.color }} aria-hidden />
                <span className="game-screen__name">{localize(polity.name, lang)}</span>
                <span className="game-screen__sep" aria-hidden />
              </>
            )}
            <time className="top-bar__date" dateTime={state.date}>
              {formatGameDate(state.date, lang)}
            </time>
          </div>
        }
        actions={
          <>
            <button type="button" className="button button--ghost" onClick={back}>
              {t('game.back')}
            </button>
            <button type="button" className="button button--ghost" onClick={openCredits}>
              {t('topbar.credits')}
            </button>
          </>
        }
      />
      <main className="game-screen__body">
        <WorldMap highlight={player} onSelect={select} />
        <div role="status" className="game-screen__notice">
          <p className="game-screen__notice-title">{t('game.notice')}</p>
          <p className="game-screen__notice-detail">{t('game.noticeDetail')}</p>
        </div>
      </main>
    </div>
  );
}
