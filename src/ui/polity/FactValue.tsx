import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Confidence, Fact, Source, SourceId } from '../../content/schema';
import './FactValue.css';

/** Badge glyphs; the words next to them are translated. */
const UNKNOWN: Confidence = 'unknown';
export const GAMEPLAY: Confidence = 'gameplay';

export const CONFIDENCE_SYMBOL: Record<Confidence, string> = { verified: '✓', estimated: '≈', gameplay: '◆', unknown: '?' };

export function sourceTitles(ids: SourceId[], sources: Record<SourceId, Source>): string[] {
  return ids.map((id) => (Object.hasOwn(sources, id) ? (sources[id]?.title ?? id) : id));
}

/** A confidence badge whose tooltip (hover or keyboard focus) lists the sources and notes. */
export function ConfidenceBadge(props: { confidence: Confidence; sources: string[]; notes: string[] }) {
  const { t } = useTranslation();
  const tipId = useId();
  const { confidence, sources, notes } = props;
  const sourceLine =
    sources.length > 0 ? `${t('fact.sources')} ${sources.join('; ')}` : confidence === 'gameplay' ? t('fact.gameplayNoSource') : t('fact.noSources');
  return (
    <span className="fact-badge">
      <span className={`fact-badge__chip fact-badge__chip--${confidence}`} data-confidence={confidence} tabIndex={0} aria-describedby={tipId}>
        <span aria-hidden>{CONFIDENCE_SYMBOL[confidence]}</span>
        <span className="fact-badge__word">{t(`confidence.${confidence}`)}</span>
      </span>
      <span role="tooltip" id={tipId} className="fact-badge__tip">
        <span className="fact-badge__tip-line">{sourceLine}</span>
        {notes.map((n, i) => (
          <span key={i} className="fact-badge__tip-line fact-badge__tip-note">
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}

export type FactValueProps<T> = {
  fact: Fact<T>;
  sources: Record<SourceId, Source>;
  render(value: T): ReactNode;
  /** Shown instead of the rendered value, whatever the value (e.g. a relationship's description). */
  display?: ReactNode;
  /** Extra notes for the tooltip, after the fact's own note. */
  extraNotes?: string[];
};

/** A fact's value (or "Unknown") with its confidence badge. */
export function FactValue<T>({ fact, sources, render, display, extraNotes = [] }: FactValueProps<T>) {
  const { t } = useTranslation();
  const known = fact.value !== null && fact.value !== undefined;
  const confidence = known ? fact.confidence : UNKNOWN;
  const notes = [...(fact.note ? [fact.note] : []), ...extraNotes];
  let content: ReactNode;
  if (display !== undefined) content = display;
  else if (known) content = render(fact.value as T);
  else content = <span className="fact-value__unknown">{t('fact.unknown')}</span>;
  return (
    <span className="fact-value">
      <span className="fact-value__text">{content}</span>
      <ConfidenceBadge confidence={confidence} sources={sourceTitles(fact.sources, sources)} notes={notes} />
    </span>
  );
}
