import { useTranslation } from 'react-i18next';
import { useGameStore } from '../../store/gameStore';
import { TopBar } from '../layout/TopBar';
import './CreditsScreen.css';

const MADDISON = 'maddison-2023';

/** Every source that ships data or asks for a credit, then every map-data attribution. */
export function CreditsScreen() {
  const { t } = useTranslation();
  const bundle = useGameStore((s) => s.bundle);
  const back = useGameStore((s) => s.back);
  if (!bundle) return null;

  const sources = Object.values(bundle.sources)
    .filter((s) => s.credit !== undefined || s.redistributed)
    .sort((a, b) => a.title.localeCompare(b.title, 'en'));
  const attributions = bundle.attributions ?? [];

  return (
    <div className="screen credits-screen">
      <TopBar
        actions={
          <button type="button" className="button button--ghost" onClick={back}>
            {t('credits.back')}
          </button>
        }
      />
      <main className="credits-screen__body">
        <div className="credits-screen__page">
          <h2 className="credits-screen__title">{t('credits.title')}</h2>
          <p className="credits-screen__intro">{t('credits.intro')}</p>

          <h3 className="credits-screen__heading">{t('credits.sources')}</h3>
          <ul className="credits-screen__sources">
            {sources.map((s) => (
              <li key={s.id} className="credit">
                <h3 className="credit__title">{s.title}</h3>
                {s.author && <p className="credit__author">{s.author}</p>}
                {s.credit && (
                  <p className="credit__text">
                    {s.id === MADDISON && <span className="credit__label">{t('credits.citation')} </span>}
                    {s.credit}
                  </p>
                )}
                {s.license && (
                  <p className="credit__license">
                    <span className="credit__label">{t('credits.license')} </span>
                    {s.license.name}{' '}
                    <a href={s.license.url} target="_blank" rel="noreferrer">
                      {t('credits.licenseLink')}
                    </a>
                  </p>
                )}
                {s.url && (
                  <p className="credit__link">
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {t('credits.website')}
                    </a>
                  </p>
                )}
                {s.id === MADDISON && <p className="credit__note">{t('credits.maddisonNote')}</p>}
              </li>
            ))}
          </ul>

          {attributions.length > 0 && (
            <>
              <h3 className="credits-screen__heading">{t('credits.mapAttributions')}</h3>
              <p className="credits-screen__intro">{t('credits.mapAttributionsIntro')}</p>
              <ul className="credits-screen__attributions">
                {attributions.map((a) => (
                  <li key={a.ruleId} className="attribution">
                    <span className="attribution__text">{a.text}</span>{' '}
                    <span className="attribution__license">{t('credits.licenseId', { license: a.licenseId })}</span>
                    {!a.verified && <span className="attribution__flag">{t('credits.unverified')}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
