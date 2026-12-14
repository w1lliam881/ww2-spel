import type { Fact, LocalizedText, Source, SourceId } from '../schema';
import { hasKey, type Issues } from './issues';

/** Number of independent sources: all Wikimedia sources together count as one. */
export function independentSourceCount(sources: Source[]): number {
  const wikimedia = sources.some((s) => s.kind === 'wikimedia');
  return sources.filter((s) => s.kind !== 'wikimedia').length + (wikimedia ? 1 : 0);
}

/**
 * Applies the Fact confidence rules at `path`. 'gameplay' confidence is a design value, not a
 * historical claim, so it is only accepted where `allowGameplay` is set (regimeCategory).
 */
export function checkFact<T>(
  out: Issues,
  path: string,
  fact: Fact<T>,
  registry: Record<SourceId, Source>,
  allowGameplay = false,
): void {
  const known: Source[] = [];
  const distinct = [...new Set(fact.sources)];
  for (const id of distinct) {
    const s = hasKey(registry, id) ? registry[id] : undefined;
    if (s) known.push(s);
    else out.error(path, `unknown source "${id}"`);
  }

  const hasValue = fact.value !== null && fact.value !== undefined;
  if (fact.confidence === 'unknown') {
    if (hasValue) out.error(path, "confidence 'unknown' requires value null");
  } else if (!hasValue) {
    out.error(path, "a null value requires confidence 'unknown'");
  }

  if (fact.confidence === 'gameplay' && !allowGameplay) {
    out.error(path, "'gameplay' confidence is only allowed for regimeCategory; historical facts must be verified, estimated or unknown");
  }
  if (fact.confidence === 'verified' && independentSourceCount(known) < 2) {
    out.error(path, "'verified' needs at least 2 independent sources (Wikidata and Wikipedia count as one)");
  }
  if (fact.confidence === 'estimated') {
    if (distinct.length < 1) out.error(path, "'estimated' needs at least 1 source");
    if (fact.note === undefined || fact.note.trim() === '') out.error(path, "'estimated' needs a note");
  }
}

/** Reports an empty `en` text at `path.en`. */
export function checkText(out: Issues, path: string, text: LocalizedText | null | undefined): void {
  if (text && (typeof text.en !== 'string' || text.en.trim() === '')) out.error(`${path}.en`, 'LocalizedText.en must be non-empty');
}
