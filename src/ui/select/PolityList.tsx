import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { WORLD_AREAS, type PolityData, type PolityId, type WorldArea } from '../../content/schema';
import { localize } from '../../i18n/localize';
import { searchPolities } from './searchPolities';
import './PolityList.css';

export type PolityListProps = {
  polities: PolityData[];
  lang: string;
  selected: PolityId | null;
  onSelect(id: PolityId): void;
};

const NAV_ATTR = 'data-list-nav';

/**
 * Search box, playable polities grouped by area (collapsible), and a toggle for non-playable ones.
 * Every entry is a button; Up/Down arrows move between entries and group headers.
 */
export function PolityList({ polities, lang, selected, onSelect }: PolityListProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const [query, setQuery] = useState('');
  const [showNonPlayable, setShowNonPlayable] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<WorldArea>>(new Set());
  const selectedRef = useRef<HTMLButtonElement>(null);
  const scrollPending = useRef(false);

  const groups = useMemo(() => {
    const visible = searchPolities(
      polities.filter((p) => showNonPlayable || p.playability.playable),
      query,
      lang,
    );
    return WORLD_AREAS.map((area) => ({ area, items: visible.filter((p) => p.area === area) })).filter((g) => g.items.length > 0);
  }, [polities, showNonPlayable, query, lang]);

  const searching = query.trim() !== '';

  // A selection made elsewhere (the map) must be visible here: open its group and, for a
  // non-playable polity, switch the toggle on. Scrolling runs after that render.
  useEffect(() => {
    const p = polities.find((x) => x.id === selected);
    if (!p) return;
    scrollPending.current = true;
    setCollapsed((prev) => {
      if (!prev.has(p.area)) return prev;
      const next = new Set(prev);
      next.delete(p.area);
      return next;
    });
    if (!p.playability.playable) setShowNonPlayable(true);
  }, [selected, polities]);

  useEffect(() => {
    if (!scrollPending.current || !selectedRef.current) return;
    scrollPending.current = false;
    selectedRef.current.scrollIntoView?.({ block: 'nearest' });
  }, [selected, showNonPlayable, collapsed]);

  const toggle = (area: WorldArea): void =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(area)) next.delete(area);
      else next.add(area);
      return next;
    });

  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const nav = [...e.currentTarget.querySelectorAll<HTMLElement>(`[${NAV_ATTR}]`)];
    const i = nav.indexOf(e.target as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    nav[Math.max(0, Math.min(nav.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  return (
    <nav className="polity-list" aria-label={t('select.countries')}>
      <div className="polity-list__search">
        <input
          type="search"
          className="polity-list__input"
          aria-label={t('select.search')}
          placeholder={t('select.searchPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="polity-list__scroll" onKeyDown={onKeyDown}>
        {groups.length === 0 && <p className="polity-list__empty">{t('select.noMatch', { query: query.trim() })}</p>}
        {groups.map(({ area, items }) => {
          const open = searching || !collapsed.has(area);
          const listId = `${baseId}-${area}`;
          return (
            <section key={area} className="polity-list__group">
              <h2 className="polity-list__group-heading">
                <button
                  type="button"
                  className="polity-list__group-toggle"
                  aria-expanded={open}
                  aria-controls={listId}
                  onClick={() => toggle(area)}
                  {...{ [NAV_ATTR]: '' }}
                >
                  <span className="polity-list__chevron" aria-hidden />
                  {t('select.group', { area: t(`area.${area}`), count: items.length })}
                </button>
              </h2>
              {open && (
                <ul id={listId} className="polity-list__items">
                  {items.map((p) => {
                    const isSelected = p.id === selected;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          ref={isSelected ? selectedRef : undefined}
                          className={`polity-list__item${isSelected ? ' is-selected' : ''}${p.playability.playable ? '' : ' is-unplayable'}`}
                          aria-current={isSelected ? true : undefined}
                          onClick={() => onSelect(p.id)}
                          {...{ [NAV_ATTR]: '' }}
                        >
                          <span className="polity-list__swatch" style={{ backgroundColor: p.color }} aria-hidden />
                          <span className="polity-list__name">{localize(p.name, lang)}</span>
                          {!p.playability.playable && <span className="polity-list__mark">{t('select.notPlayableMark')}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <label className="polity-list__toggle">
        <input type="checkbox" checked={showNonPlayable} onChange={(e) => setShowNonPlayable(e.target.checked)} />
        <span>{t('select.showNonPlayable')}</span>
      </label>
    </nav>
  );
}
