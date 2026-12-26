import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatGameDate } from '../../i18n/localize';
import { useGameStore } from '../../store/gameStore';
import { TopBar } from '../layout/TopBar';
import { WorldMap } from '../map/WorldMap';
import { PolityInfoPanel } from '../polity/PolityInfoPanel';
import { PolityList } from './PolityList';
import './CountrySelectScreen.css';

export function CountrySelectScreen() {
  const { t } = useTranslation();
  const bundle = useGameStore((s) => s.bundle);
  const lang = useGameStore((s) => s.lang);
  const selected = useGameStore((s) => s.selectedPolity);
  const select = useGameStore((s) => s.select);
  const openCredits = useGameStore((s) => s.openCredits);
  const polities = useMemo(() => (bundle ? Object.values(bundle.polities) : []), [bundle]);
  if (!bundle) return null;

  const hasSelection = selected !== null && Object.hasOwn(bundle.polities, selected);

  return (
    <div className="screen select-screen">
      <TopBar
        centre={
          <time className="top-bar__date" dateTime={bundle.manifest.startDate}>
            {formatGameDate(bundle.manifest.startDate, lang)}
          </time>
        }
        actions={
          <button type="button" className="button button--ghost" onClick={openCredits}>
            {t('topbar.credits')}
          </button>
        }
      />
      <main className="select-screen__body">
        <PolityList polities={polities} lang={lang} selected={selected} onSelect={select} />
        <div className="select-screen__map">
          <WorldMap highlight={selected} onSelect={select} />
        </div>
        <div className="select-screen__panel">
          {hasSelection ? (
            <PolityInfoPanel key={selected} polityId={selected} />
          ) : (
            <div className="select-screen__hint">
              <p className="select-screen__hint-title">{t('select.hint')}</p>
              <p className="select-screen__hint-detail">{t('select.hintDetail')}</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
