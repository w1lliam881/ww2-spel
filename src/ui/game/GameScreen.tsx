import { useTranslation } from 'react-i18next';
import { localize } from '../../i18n/localize';
import { useGameStore } from '../../store/gameStore';
import { TopBar } from '../layout/TopBar';
import { WorldMap } from '../map/WorldMap';
import { PolityInfoPanel } from '../polity/PolityInfoPanel';
import { TimeBar } from './TimeBar';
import './GameScreen.css';

/** The running game: the time bar, the map with the player's regions outlined, and the selected polity's panel. */
export function GameScreen() {
  const { t } = useTranslation();
  const bundle = useGameStore((s) => s.bundle);
  // Only what this screen shows itself: a snapshot re-renders the parts that read it, not the whole screen.
  const hasState = useGameStore((s) => s.state !== null);
  const player = useGameStore((s) => s.state?.playerPolity ?? null);
  const lang = useGameStore((s) => s.lang);
  const selected = useGameStore((s) => s.selectedPolity);
  const select = useGameStore((s) => s.select);
  const back = useGameStore((s) => s.back);
  const openCredits = useGameStore((s) => s.openCredits);
  if (!bundle || !hasState) return null;

  const polity = player !== null && Object.hasOwn(bundle.polities, player) ? bundle.polities[player] : undefined;
  const hasSelection = selected !== null && Object.hasOwn(bundle.polities, selected);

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
            <TimeBar />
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
      <main className={`game-screen__body${hasSelection ? ' has-panel' : ''}`}>
        <div className="game-screen__map">
          <WorldMap highlight={player} onSelect={select} />
        </div>
        {hasSelection && (
          <div className="game-screen__panel">
            <PolityInfoPanel key={selected} polityId={selected} />
          </div>
        )}
      </main>
    </div>
  );
}
