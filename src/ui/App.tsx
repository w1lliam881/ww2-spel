import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useGameStore } from '../store/gameStore';
import { SCENARIO_ID } from '../content/scenarioId';
import { CountrySelectScreen } from './select/CountrySelectScreen';
import { GameScreen } from './game/GameScreen';
import { CreditsScreen } from './credits/CreditsScreen';
import './theme.css';

export function App() {
  const { t } = useTranslation();
  const status = useGameStore((s) => s.status);
  const screen = useGameStore((s) => s.screen);
  const load = useGameStore((s) => s.load);

  useEffect(() => {
    if (useGameStore.getState().status === 'idle') void load(SCENARIO_ID);
  }, [load]);

  if (status !== 'ready') {
    return (
      <div className="splash">
        <div className="splash__card">
          <h1 className="splash__title">{t('app.title')}</h1>
          {status === 'error' ? (
            <div role="alert" className="splash__error">
              <p>{t('app.error')}</p>
              <button type="button" className="button button--primary" onClick={() => void load(SCENARIO_ID)}>
                {t('app.retry')}
              </button>
            </div>
          ) : (
            <p role="status" className="splash__status">
              {t('app.loading')}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (screen === 'game') return <GameScreen />;
  if (screen === 'credits') return <CreditsScreen />;
  return <CountrySelectScreen />;
}
