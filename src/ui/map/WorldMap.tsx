import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { select } from 'd3-selection';
import { zoom, type D3ZoomEvent } from 'd3-zoom';
import type { PolityId, ScenarioBundle } from '../../content/schema';
import type { GameState } from '../../engine/core/types';
import { localize } from '../../i18n/localize';
import { useGameStore } from '../../store/gameStore';
import { mapAttributionItems } from './attribution';
import { fillFor, HATCH_ID } from './mapStyle';
import { computeMarkers, MARKER_RADIUS_PX, type Marker } from './markers';
import { buildMapGeometry, type MapGeometry, type ProjectedRegion } from './projection';
import './WorldMap.css';

export type WorldMapProps = { highlight?: PolityId | null; onSelect(id: PolityId | null): void };

export const ZOOM_EXTENT: [number, number] = [1, 40];

type Target = { kind: 'region' | 'polity'; id: string };
type T = TFunction;

const LAYER_BASE = 'base';
const LAYER_HOVER = 'hover';
const LAYER_SELECTED = 'selected';
const SEA_TEST_ID = 'map-sea';

function tryBuild(topology: unknown): MapGeometry | null {
  if (topology === null || topology === undefined) return null;
  try {
    return buildMapGeometry(topology);
  } catch {
    return null;
  }
}

function polityName(bundle: ScenarioBundle, id: string, lang: string): string {
  const p = Object.hasOwn(bundle.polities, id) ? bundle.polities[id] : undefined;
  return p ? localize(p.name, lang) : id;
}

/**
 * Everything the map reads from a state: each region's owner, controller, kind and claims, and each
 * polity's playability, overlords and legal status. Population and the logs are not in it.
 */
function mapKeyOf(s: GameState): string {
  const parts: string[] = [];
  for (const id of s.regionIds) {
    const r = s.regions[id];
    if (r) parts.push(`${id}:${r.kind}:${r.owner ?? ''}:${r.controller ?? ''}:${r.claims.join(',')}`);
  }
  for (const id of s.polityIds) {
    const p = s.polities[id];
    if (p) parts.push(`${id}:${p.playable ? 1 : 0}:${p.legalStatus ?? ''}:${p.overlords.join(',')}`);
  }
  return parts.join('|');
}

/**
 * The state the map draws: the given one, or the one drawn before if nothing the map reads has changed.
 * Every sim snapshot is a new state object, so without this each snapshot would recompute every fill,
 * label and marker (re-projecting the capitals) and re-render all region paths.
 */
function useMapState(state: GameState | null): GameState | null {
  const last = useRef<{ key: string; state: GameState } | null>(null);
  if (state === null) return null;
  if (last.current?.state !== state) {
    const key = mapKeyOf(state);
    if (last.current?.key !== key) last.current = { key, state };
  }
  return last.current!.state;
}

/** The 222 region paths. Memoised: hover and zoom never re-render it, only fills or labels do. */
const RegionLayer = memo(function RegionLayer(props: { regions: ProjectedRegion[]; fills: Record<string, string>; labels: Record<string, string> }) {
  return (
    <g data-layer={LAYER_BASE} className="world-map__regions">
      {props.regions.map((r) => (
        <path key={r.id} data-region={r.id} d={r.d} fill={props.fills[r.id]} aria-label={props.labels[r.id]} />
      ))}
    </g>
  );
});

function Tooltip(props: { target: Target; bundle: ScenarioBundle; state: GameState; lang: string; t: T }) {
  const { target, bundle, state, lang, t } = props;
  const name = (id: string): string => polityName(bundle, id, lang);
  const lines: string[] = [];
  let title: string;

  const polityLines = (id: string): void => {
    const status = Object.hasOwn(bundle.polities, id) ? bundle.polities[id]?.legalStatus.value : null;
    lines.push(status ? t(`legalStatus.${status}`) : t('legalStatus.unknown'));
    const overlord = Object.hasOwn(state.polities, id) ? state.polities[id]?.overlords[0] : undefined;
    if (overlord !== undefined) lines.push(t('map.tooltip.overlord', { name: name(overlord) }));
  };

  if (target.kind === 'polity') {
    title = name(target.id);
    polityLines(target.id);
  } else {
    const region = Object.hasOwn(state.regions, target.id) ? state.regions[target.id] : undefined;
    const data = Object.hasOwn(bundle.regions, target.id) ? bundle.regions[target.id] : undefined;
    const geoName = data?.geoName ? localize(data.geoName, lang) : undefined;
    const owner = region?.owner ?? null;
    if (region?.kind === 'disputed_zone') {
      title = geoName ?? t('map.tooltip.disputed');
      if (geoName) lines.push(t('map.tooltip.disputed'));
      if (region.claims.length > 0) lines.push(t('map.tooltip.claimedBy', { names: region.claims.map(name).join(', ') }));
    } else if (region?.kind === 'undefined_zone') {
      title = geoName ?? t('map.tooltip.undefined');
      if (geoName) lines.push(t('map.tooltip.undefined'));
      if (region.claims.length > 0) lines.push(t('map.tooltip.claimedBy', { names: region.claims.map(name).join(', ') }));
    } else if (owner !== null) {
      title = name(owner);
      if (geoName) lines.push(geoName);
      polityLines(owner);
    } else {
      title = geoName ?? t('map.tooltip.noOwner');
    }
    const controller = region?.controller ?? null;
    if (controller !== null && controller !== owner) lines.push(t('map.tooltip.controlledBy', { name: name(controller) }));
    if (data?.boundaryBasis === 'approximate') lines.push(t('map.boundary.approximate'));
    if (data?.boundaryBasis === 'constructed') lines.push(t('map.boundary.constructed'));
  }

  return (
    <>
      <strong className="world-map__tooltip-title">{title}</strong>
      {lines.map((line, i) => (
        <span key={i} className="world-map__tooltip-line">
          {line}
        </span>
      ))}
    </>
  );
}

function AttributionLine(props: { bundle: ScenarioBundle; t: T; onCredits(): void }) {
  const items = useMemo(() => mapAttributionItems(props.bundle), [props.bundle]);
  return (
    <footer role="contentinfo" className="world-map__attribution">
      <span className="world-map__attribution-label">{props.t('map.attribution.label')}</span>
      {items.map((item) => (
        <span key={item.key} className="world-map__attribution-item">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noreferrer">
              {item.text}
            </a>
          ) : (
            item.text
          )}
        </span>
      ))}
      <button type="button" className="world-map__credits" onClick={props.onCredits}>
        {props.t('map.attribution.credits')}
      </button>
    </footer>
  );
}

export function WorldMap({ highlight = null, onSelect }: WorldMapProps) {
  const { t } = useTranslation();
  const status = useGameStore((s) => s.status);
  const bundle = useGameStore((s) => s.bundle);
  const state = useMapState(useGameStore((s) => s.state));
  const lang = useGameStore((s) => s.lang);
  const hoveredPolity = useGameStore((s) => s.hoveredPolity);
  const hover = useGameStore((s) => s.hover);
  const openCredits = useGameStore((s) => s.openCredits);

  const topology = bundle?.topology;
  const geometry = useMemo(() => tryBuild(topology), [topology]);

  const fills = useMemo(() => {
    const out: Record<string, string> = {};
    if (!geometry || !state || !bundle) return out;
    for (const r of geometry.regions) {
      const region = Object.hasOwn(state.regions, r.id) ? state.regions[r.id] : undefined;
      if (region) out[r.id] = fillFor(region, state, bundle.polities);
    }
    return out;
  }, [geometry, state, bundle]);

  const labels = useMemo(() => {
    const out: Record<string, string> = {};
    if (!geometry || !state || !bundle) return out;
    for (const r of geometry.regions) {
      const region = Object.hasOwn(state.regions, r.id) ? state.regions[r.id] : undefined;
      const data = Object.hasOwn(bundle.regions, r.id) ? bundle.regions[r.id] : undefined;
      const owner =
        region?.kind === 'disputed_zone'
          ? t('map.tooltip.disputed')
          : region?.kind === 'undefined_zone'
            ? t('map.tooltip.undefined')
            : region?.owner
              ? polityName(bundle, region.owner, lang)
              : t('map.tooltip.noOwner');
      out[r.id] = data?.geoName ? t('map.region.aria', { owner, region: localize(data.geoName, lang) }) : owner;
    }
    return out;
  }, [geometry, state, bundle, lang, t]);

  /** Projected regions of each owner, for the hover and selection overlays. */
  const regionsByOwner = useMemo(() => {
    const out = new Map<string, ProjectedRegion[]>();
    if (!geometry || !state) return out;
    for (const r of geometry.regions) {
      const owner = Object.hasOwn(state.regions, r.id) ? state.regions[r.id]?.owner : null;
      if (!owner) continue;
      const list = out.get(owner) ?? [];
      list.push(r);
      out.set(owner, list);
    }
    return out;
  }, [geometry, state]);

  const markers = useMemo<Marker[]>(() => {
    if (!geometry || !state || !bundle) return [];
    const capitals: Record<string, { lon: number; lat: number } | null> = {};
    for (const id of state.polityIds) capitals[id] = Object.hasOwn(bundle.polities, id) ? (bundle.polities[id]?.capital.value ?? null) : null;
    return computeMarkers({
      polityIds: state.polityIds,
      regions: geometry.regions.map((r) => ({ ...r, owner: (Object.hasOwn(state.regions, r.id) ? state.regions[r.id]?.owner : null) ?? null })),
      capitals,
      project: geometry.project,
    });
  }, [geometry, state, bundle]);

  const markerFills = useMemo(() => {
    const out: Record<string, string> = {};
    if (!state || !bundle) return out;
    for (const m of markers) out[m.polity] = fillFor({ id: '', kind: 'territory', owner: m.polity, controller: m.polity, claims: [] }, state, bundle.polities);
    return out;
  }, [markers, state, bundle]);

  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<SVGGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [target, setTarget] = useState<Target | null>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !geometry) return;
    const extent: [[number, number], [number, number]] = [
      [0, 0],
      [geometry.width, geometry.height],
    ];
    const behaviour = zoom<SVGSVGElement, unknown>()
      .scaleExtent(ZOOM_EXTENT)
      .extent(extent)
      .translateExtent(extent)
      .on('zoom', (e: D3ZoomEvent<SVGSVGElement, unknown>) => {
        zoomRef.current?.setAttribute('transform', e.transform.toString());
        setScale(e.transform.k);
      });
    const selection = select(svg);
    selection.call(behaviour);
    return () => {
      selection.on('.zoom', null);
    };
  }, [geometry]);

  const targetOf = useCallback((el: EventTarget | null): Target | null => {
    if (!(el instanceof Element)) return null;
    const region = el.getAttribute('data-region');
    if (region) return { kind: 'region', id: region };
    const polity = el.getAttribute('data-polity');
    if (polity) return { kind: 'polity', id: polity };
    return null;
  }, []);

  const polityOf = useCallback(
    (tg: Target | null): PolityId | null => {
      if (!tg) return null;
      if (tg.kind === 'polity') return tg.id;
      return (state && Object.hasOwn(state.regions, tg.id) ? state.regions[tg.id]?.owner : null) ?? null;
    },
    [state],
  );

  const onOver = useCallback(
    (e: MouseEvent<SVGSVGElement>) => {
      // Bound on the svg so that moving onto the sea (no data-region/data-polity) clears the hover.
      const next = targetOf(e.target);
      setTarget((prev) => (prev?.kind === next?.kind && prev?.id === next?.id ? prev : next));
      const polity = polityOf(next);
      if (useGameStore.getState().hoveredPolity !== polity) hover(polity);
    },
    [targetOf, polityOf, hover],
  );

  const onLeave = useCallback(() => {
    setTarget(null);
    if (useGameStore.getState().hoveredPolity !== null) hover(null);
  }, [hover]);

  const onMove = useCallback((e: MouseEvent<HTMLDivElement>) => {
    const tip = tooltipRef.current;
    if (!tip) return;
    const box = e.currentTarget.getBoundingClientRect();
    tip.style.transform = `translate(${e.clientX - box.left + 14}px, ${e.clientY - box.top + 14}px)`;
  }, []);

  const onClick = useCallback(
    (e: MouseEvent<SVGGElement>) => {
      const tg = targetOf(e.target);
      if (tg) onSelect(polityOf(tg));
    },
    [targetOf, polityOf, onSelect],
  );

  if (status === 'error') return <p className="world-map__status">{t('map.error')}</p>;
  if (!bundle || !state) return <p className="world-map__status">{t('map.loading')}</p>;
  if (!geometry) return <p className="world-map__status">{t('map.error')}</p>;

  const hovered = hoveredPolity ? (regionsByOwner.get(hoveredPolity) ?? []) : [];
  const selected = highlight ? (regionsByOwner.get(highlight) ?? []) : [];
  const markerRadius = MARKER_RADIUS_PX / scale;

  return (
    <div className="world-map" onMouseMove={onMove}>
      <svg
        ref={svgRef}
        className="world-map__svg"
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        role="group"
        aria-label={t('map.label')}
        onMouseOver={onOver}
        onMouseLeave={onLeave}
      >
        <defs>
          <pattern id={HATCH_ID} patternUnits="userSpaceOnUse" width="3" height="3" patternTransform="rotate(45)">
            <rect width="3" height="3" className="world-map__hatch-bg" />
            <line x1="0" y1="0" x2="0" y2="3" className="world-map__hatch-line" />
          </pattern>
        </defs>
        <rect data-testid={SEA_TEST_ID} className="world-map__sea" width={geometry.width} height={geometry.height} onClick={() => onSelect(null)} />
        <g ref={zoomRef}>
          <g onClick={onClick}>
            <RegionLayer regions={geometry.regions} fills={fills} labels={labels} />
            <g className="world-map__markers">
              {markers.map((m) => (
                <circle
                  key={m.polity}
                  data-polity={m.polity}
                  cx={m.x}
                  cy={m.y}
                  r={markerRadius}
                  fill={markerFills[m.polity]}
                  className={m.polity === highlight ? 'is-selected' : m.polity === hoveredPolity ? 'is-hovered' : undefined}
                  aria-label={t('map.marker.aria', { name: polityName(bundle, m.polity, lang) })}
                />
              ))}
            </g>
          </g>
          <g data-layer={LAYER_SELECTED} className="world-map__selected">
            {selected.map((r) => (
              <path key={r.id} d={r.d} />
            ))}
          </g>
          <g data-layer={LAYER_HOVER} className="world-map__hover">
            {hovered.map((r) => (
              <path key={r.id} d={r.d} />
            ))}
          </g>
        </g>
      </svg>
      <div ref={tooltipRef} role="tooltip" className="world-map__tooltip" hidden={target === null}>
        {target && <Tooltip target={target} bundle={bundle} state={state} lang={lang} t={t} />}
      </div>
      <AttributionLine bundle={bundle} t={t} onCredits={openCredits} />
    </div>
  );
}
