import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { PolityId, ScenarioBundle } from '../../content/schema';
import { addDays, type EventEntry, type Factor } from '../../engine';
import { formatGameDate, formatNumber, formatRatePpm, formatSignedNumber } from '../../i18n/localize';
import { useGameStore } from '../../store/gameStore';
import { sourceTitles } from '../polity/FactValue';
import './WhyPanel.css';

/** How many monthly changes the view lists. */
export const WHY_ENTRIES = 12;
const POPULATION_MONTHLY = 'population.monthly';
const FACT_PREFIX = 'fact:';
const GAMEPLAY_PREFIX = 'gameplay:';
const KNOWN_FACTORS = new Set(['baseGrowth', 'variation']);

/** The newest `WHY_ENTRIES` monthly population entries about `polityId`, newest first. */
function populationEntries(log: readonly EventEntry[], polityId: PolityId): EventEntry[] {
  const out: EventEntry[] = [];
  for (let i = log.length - 1; i >= 0 && out.length < WHY_ENTRIES; i--) {
    const e = log[i]!;
    if (e.type === POPULATION_MONTHLY && e.subjects.includes(polityId)) out.push(e);
  }
  return out;
}

/**
 * Where a factor comes from, for the player. `fact:<polity>.<field>` names a bundle fact: its sources'
 * titles, as a historical estimate. `gameplay:<constant>` is a design value. Anything else is shown
 * as it is.
 */
function factorSource(source: string, bundle: ScenarioBundle, t: TFunction): { titles: string | null; kind: string } {
  if (source.startsWith(FACT_PREFIX)) {
    const path = source.slice(FACT_PREFIX.length);
    const dot = path.lastIndexOf('.');
    const polity = path.slice(0, dot);
    const field = path.slice(dot + 1);
    const data = dot > 0 && Object.hasOwn(bundle.polities, polity) ? bundle.polities[polity] : undefined;
    const fact = data && Object.hasOwn(data, field) ? (data as Record<string, unknown>)[field] : undefined;
    const ids = fact && typeof fact === 'object' && Array.isArray((fact as { sources?: unknown }).sources) ? (fact as { sources: string[] }).sources : [];
    return { titles: ids.length > 0 ? sourceTitles(ids, bundle.sources).join('; ') : null, kind: t('why.historical') };
  }
  if (source.startsWith(GAMEPLAY_PREFIX)) return { titles: null, kind: t('why.gameplay') };
  return { titles: source, kind: '' };
}

function FactorRow(props: { factor: Factor; bundle: ScenarioBundle; lang: string; t: TFunction }) {
  const { factor, bundle, lang, t } = props;
  const label = KNOWN_FACTORS.has(factor.id) ? t(`why.factor.${factor.id}`) : factor.id;
  const { titles, kind } = factorSource(factor.source, bundle, t);
  return (
    <li className="why-factor">
      <span className="why-factor__label">{label}</span>
      <span className="why-factor__value">{t('why.perYear', { rate: formatRatePpm(factor.value, lang) })}</span>
      <span className="why-factor__source">
        {titles !== null && <span className="why-factor__titles">{titles}</span>}
        {kind && <span className={`why-factor__kind${factor.source.startsWith(GAMEPLAY_PREFIX) ? ' is-gameplay' : ''}`}>{kind}</span>}
      </span>
    </li>
  );
}

/** Explains a polity's population: its recent monthly changes and the factors behind each, from the event log. */
export function WhyPanel({ polityId }: { polityId: PolityId }) {
  const { t } = useTranslation();
  const bundle = useGameStore((s) => s.bundle);
  const log = useGameStore((s) => s.state?.eventLog);
  const lang = useGameStore((s) => s.lang);
  const titleId = useId();
  const entries = useMemo(() => (log ? populationEntries(log, polityId) : []), [log, polityId]);
  if (!bundle || !log) return null;

  return (
    <section className="why-panel" aria-labelledby={titleId}>
      <h4 id={titleId} className="why-panel__title">
        {t('why.title')}
      </h4>
      {entries.length === 0 ? (
        <p className="why-panel__empty">{t('why.empty')}</p>
      ) : (
        <div className="why-panel__entries">
          {entries.map((e) => {
            const effect = e.effects.find((x) => x.target === polityId && x.stat === 'population');
            const date = addDays(bundle.manifest.startDate, e.tick);
            return (
              <article key={e.seq} className="why-entry" aria-label={formatGameDate(date, lang)}>
                <header className="why-entry__header">
                  <time className="why-entry__date" dateTime={date}>
                    {formatGameDate(date, lang)}
                  </time>
                  {effect && (
                    <span className="why-entry__change">
                      {t('why.change', {
                        from: formatNumber(effect.from, lang),
                        to: formatNumber(effect.to, lang),
                        delta: formatSignedNumber(effect.to - effect.from, lang),
                      })}
                    </span>
                  )}
                </header>
                <ul className="why-entry__factors">
                  {e.factors.map((f) => (
                    <FactorRow key={f.id} factor={f} bundle={bundle} lang={lang} t={t} />
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
