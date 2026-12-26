import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatGameDate } from '../../i18n/localize';
import { useGameStore } from '../../store/gameStore';
import { daysPerSecond, type SpeedIndex } from '../../worker/simHost';
import { SavesDialog } from './SavesDialog';
import './TimeBar.css';

const SPEED_INDICES: readonly SpeedIndex[] = [1, 2, 3, 4, 5];
/** Glyphs of the play button: shown while paused (press to play) and while running (press to pause). */
const GLYPH_PLAY = '▶';
const GLYPH_PAUSE = '❚❚';

/**
 * Whether Space on `target` must be left to the element: typing in a field, or a button's own
 * activation (a browser turns Space on a focused button into a click, so the play button toggles once
 * and any other button does its own job).
 */
function spaceBelongsTo(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.closest('input, textarea, select, button, [contenteditable]:not([contenteditable="false"])') !== null;
}

/** Space toggles pause anywhere on the game screen, except where Space belongs to the focused element. */
function useSpaceTogglesPause(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.code !== 'Space') return;
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
      if (spaceBelongsTo(e.target)) return;
      // Space would otherwise scroll the page.
      e.preventDefault();
      useGameStore.getState().togglePause();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

/** The game date, play/pause, the five speeds and the Saves button. */
export function TimeBar() {
  const { t } = useTranslation();
  const date = useGameStore((s) => s.state?.date ?? null);
  const lang = useGameStore((s) => s.lang);
  const running = useGameStore((s) => s.running);
  const speed = useGameStore((s) => s.speed);
  const togglePause = useGameStore((s) => s.togglePause);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const [savesOpen, setSavesOpen] = useState(false);
  const savesButton = useRef<HTMLButtonElement>(null);
  useSpaceTogglesPause();
  if (date === null) return null;

  const closeSaves = () => {
    setSavesOpen(false);
    savesButton.current?.focus();
  };

  return (
    <div className="time-bar" role="group" aria-label={t('time.label')}>
      <time className="top-bar__date time-bar__date" dateTime={date}>
        {formatGameDate(date, lang)}
      </time>
      <button
        type="button"
        className={`time-bar__play${running ? ' is-running' : ''}`}
        aria-label={t('time.play')}
        aria-pressed={running}
        title={t('time.playHint')}
        onClick={togglePause}
      >
        <span aria-hidden>{running ? GLYPH_PAUSE : GLYPH_PLAY}</span>
      </button>
      <div className="time-bar__speeds" role="group" aria-label={t('time.speeds')}>
        {SPEED_INDICES.map((n) => (
          <button
            key={n}
            type="button"
            className="time-bar__speed"
            aria-label={t('time.speed', { n })}
            aria-pressed={speed === n}
            title={t('time.speedHint', { days: daysPerSecond(n) })}
            onClick={() => setSpeed(n)}
          >
            <span aria-hidden>{n}</span>
          </button>
        ))}
      </div>
      <button ref={savesButton} type="button" className="button button--ghost time-bar__saves" onClick={() => setSavesOpen(true)}>
        {t('time.saves')}
      </button>
      {savesOpen && <SavesDialog onClose={closeSaves} />}
    </div>
  );
}
