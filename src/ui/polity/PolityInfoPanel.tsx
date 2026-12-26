import { useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Fact, PersonRef, PolityData, PolityId, ScenarioBundle, SourceId } from '../../content/schema';
import { formatGameDate, formatNumber, localize } from '../../i18n/localize';
import { useGameStore } from '../../store/gameStore';
import { WhyPanel } from '../game/WhyPanel';
import { ConfidenceBadge, FactValue, GAMEPLAY } from './FactValue';
import './PolityInfoPanel.css';

function nameOf(bundle: ScenarioBundle, id: PolityId, lang: string): string {
  const p = Object.hasOwn(bundle.polities, id) ? bundle.polities[id] : undefined;
  return p ? localize(p.name, lang) : id;
}

/** Every source the panel cites, once each, in order of first use. */
function citedSources(p: PolityData): SourceId[] {
  const facts: Fact<unknown>[] = [
    p.officialName,
    p.capital,
    p.headOfState,
    p.headOfGovernment,
    p.governmentDescription,
    p.population,
    p.gdpPerCapita,
    p.legalStatus,
    p.deFactoStatus,
    ...p.relationships.map((r) => r.fact),
    p.recognition,
  ];
  return [...new Set(facts.flatMap((f) => f.sources))];
}

function Row(props: { label: string; children: ReactNode }) {
  return (
    <li className="fact-row">
      <span className="fact-row__label">{props.label}</span>
      {props.children}
    </li>
  );
}

/**
 * The polity's simulated population while a game runs: a number, `null` when the polity is not
 * simulated, `undefined` outside a game. A primitive, so the panel re-renders only when it changes.
 */
function useSimulatedPopulation(polityId: PolityId): number | null | undefined {
  return useGameStore((s) => {
    if (s.screen !== 'game' || !s.state) return undefined;
    return Object.hasOwn(s.state.polities, polityId) ? (s.state.polities[polityId]?.population ?? null) : null;
  });
}

/** "Now (simulated)": values from `GameState`, with "Why?" for the population. */
function SimulatedSection(props: { polityId: PolityId; population: number | null }) {
  const { t } = useTranslation();
  const lang = useGameStore((s) => s.lang);
  const [whyOpen, setWhyOpen] = useState(false);
  const headingId = useId();
  const whyId = useId();
  const { polityId, population } = props;
  return (
    <section className="polity-panel__section polity-panel__section--now" aria-labelledby={headingId}>
      <h3 id={headingId} className="polity-panel__heading">
        {t('panel.now')}
      </h3>
      <ul className="fact-list">
        <Row label={t('panel.population')}>
          <span className="fact-value">
            <span className="fact-value__text">
              {population === null ? <span className="fact-value__unknown">{t('panel.notSimulated')}</span> : formatNumber(population, lang)}
            </span>
            {population !== null && (
              <button
                type="button"
                className="polity-panel__why"
                aria-expanded={whyOpen}
                aria-controls={whyOpen ? whyId : undefined}
                onClick={() => setWhyOpen((o) => !o)}
              >
                {t('panel.why')}
              </button>
            )}
          </span>
        </Row>
      </ul>
      {population !== null && whyOpen && (
        <div id={whyId}>
          <WhyPanel polityId={polityId} />
        </div>
      )}
    </section>
  );
}

export function PolityInfoPanel({ polityId }: { polityId: PolityId }) {
  const { t } = useTranslation();
  const bundle = useGameStore((s) => s.bundle);
  const lang = useGameStore((s) => s.lang);
  const startGame = useGameStore((s) => s.startGame);
  const simulatedPopulation = useSimulatedPopulation(polityId);
  const inGame = simulatedPopulation !== undefined;
  const ids = { hist: useId(), status: useId(), game: useId(), sources: useId(), reason: useId() };

  const polity = bundle && Object.hasOwn(bundle.polities, polityId) ? bundle.polities[polityId] : undefined;
  const cited = useMemo(() => (polity ? citedSources(polity) : []), [polity]);
  if (!bundle || !polity) return null;

  const sources = bundle.sources;
  const name = localize(polity.name, lang);
  const person = (v: PersonRef) => t('panel.person', { name: v.name, title: localize(v.title, lang) });
  const { playable, rationale } = polity.playability;

  return (
    <aside className="polity-panel" aria-label={t('panel.label')}>
      <header className="polity-panel__header">
        <h2 className="polity-panel__name">{name}</h2>
      </header>

      <div className="polity-panel__body">
        {inGame && <SimulatedSection polityId={polityId} population={simulatedPopulation} />}

        <section className="polity-panel__section" aria-labelledby={ids.hist}>
          <h3 id={ids.hist} className="polity-panel__heading">
            {t('panel.historical', { date: formatGameDate(bundle.manifest.startDate, lang) })}
          </h3>
          <ul className="fact-list">
            <Row label={t('panel.officialName')}>
              <FactValue fact={polity.officialName} sources={sources} render={(v) => localize(v, lang)} />
            </Row>
            <Row label={t('panel.capital')}>
              <FactValue fact={polity.capital} sources={sources} render={(v) => localize(v.name, lang)} />
            </Row>
            <Row label={t('panel.headOfState')}>
              <FactValue fact={polity.headOfState} sources={sources} render={person} />
            </Row>
            <Row label={t('panel.headOfGovernment')}>
              <FactValue fact={polity.headOfGovernment} sources={sources} render={person} />
            </Row>
            <Row label={t('panel.government')}>
              <FactValue fact={polity.governmentDescription} sources={sources} render={(v) => localize(v, lang)} />
            </Row>
            <Row label={t('panel.population')}>
              <FactValue fact={polity.population} sources={sources} render={(v) => formatNumber(v, lang)} />
            </Row>
            <Row label={t('panel.gdpPerCapita')}>
              <FactValue fact={polity.gdpPerCapita} sources={sources} render={(v) => t('panel.gdp', { amount: formatNumber(v.amount, lang), unit: v.unit })} />
            </Row>
          </ul>

          <h4 id={ids.status} className="polity-panel__subheading">
            {t('panel.status')}
          </h4>
          <ul className="fact-list" aria-labelledby={ids.status}>
            <Row label={t('panel.legalStatus')}>
              <FactValue fact={polity.legalStatus} sources={sources} render={(v) => t(`legalStatus.${v}`)} />
            </Row>
            <Row label={t('panel.deFacto')}>
              <FactValue fact={polity.deFactoStatus} sources={sources} render={(v) => t(`deFacto.${v}`)} />
            </Row>
            {polity.relationships.map((r, i) => (
              <Row key={`${r.type}:${r.with}:${i}`} label={t('panel.relationship')}>
                <FactValue
                  fact={r.fact}
                  sources={sources}
                  render={() => null}
                  display={t(`relationship.${r.type}`, { name: nameOf(bundle, r.with, lang) })}
                  extraNotes={r.note ? [r.note] : []}
                />
              </Row>
            ))}
            <Row label={t('panel.recognition')}>
              <FactValue fact={polity.recognition} sources={sources} render={(v) => localize(v, lang)} />
            </Row>
          </ul>
        </section>

        <section className="polity-panel__section polity-panel__section--game" aria-labelledby={ids.game}>
          <h3 id={ids.game} className="polity-panel__heading">
            {t('panel.game')}
          </h3>
          <ul className="fact-list">
            <Row label={t('panel.regimeCategory')}>
              <FactValue fact={polity.regimeCategory} sources={sources} render={(v) => t(`regime.${v}`)} />
            </Row>
            <Row label={t('panel.playability')}>
              <span className="fact-value">
                <span className="fact-value__text">
                  <span className="polity-panel__playable">{playable ? t('panel.playable') : t('panel.notPlayable')}</span>
                  <span className="polity-panel__rationale">{rationale}</span>
                </span>
                <ConfidenceBadge confidence={GAMEPLAY} sources={[]} notes={[]} />
              </span>
            </Row>
            <Row label={t('panel.color')}>
              <span className="fact-value">
                <span className="fact-value__text">
                  <span className="polity-panel__swatch" style={{ backgroundColor: polity.color }} aria-hidden />
                  <code className="polity-panel__hex">{polity.color}</code>
                </span>
                <ConfidenceBadge confidence={GAMEPLAY} sources={[]} notes={[]} />
              </span>
            </Row>
          </ul>
        </section>

        {cited.length > 0 && (
          <section className="polity-panel__section polity-panel__section--sources" aria-labelledby={ids.sources}>
            <h3 id={ids.sources} className="polity-panel__heading">
              {t('panel.sources')}
            </h3>
            <ul className="polity-panel__sources" aria-labelledby={ids.sources}>
              {cited.map((id) => {
                const s = Object.hasOwn(sources, id) ? sources[id] : undefined;
                const title = s?.title ?? id;
                return (
                  <li key={id}>
                    {s?.url ? (
                      <a href={s.url} target="_blank" rel="noreferrer">
                        {title}
                      </a>
                    ) : (
                      title
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {!inGame && (
        <footer className="polity-panel__footer">
          <button
            type="button"
            className="button button--primary polity-panel__play"
            disabled={!playable}
            aria-describedby={playable ? undefined : ids.reason}
            onClick={() => startGame(polity.id)}
          >
            {t('panel.playAs', { name })}
          </button>
          {!playable && (
            <p id={ids.reason} className="polity-panel__reason">
              {t('panel.cannotPlay', { reason: rationale })}
            </p>
          )}
        </footer>
      )}
    </aside>
  );
}
