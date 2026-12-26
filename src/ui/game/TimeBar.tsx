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

/** Marks the play/pause button (`data-play-toggle`): Space on it is left to the browser, whose click toggles once. */
const PLAY_TOGGLE_ATTR = 'data-play-toggle';
/** Save errors that can happen with the dialog closed (a failed tick, a failed autosave), so the time bar shows them too. */
const BACKGROUND_ERRORS = new Set(['simFailed', 'storageUnavailable', 'storageFailed']);

/**
 * Who Space belongs to when `target` has focus:
 * - `element`: typing in a field, anything inside a dialog (Space must not reach the game behind a
 *   modal), or the play/pause button (the browser turns Space into its click, which toggles once);
 * - `game`: everywhere else, focused buttons included, so a button clicked earlier with the mouse
 *   (a speed, Why?, Saves, Change country) neither swallows Space nor is activated by it.
 */
function spaceOwner(target: EventTarget | null): 'element' | 'game' {
  if (!(target instanceof HTMLElement)) return 'game';
  if (target.isContentEditable) return 'element';
  const owned = `input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [${PLAY_TOGGLE_ATTR}]`;
  return target.closest(owned) !== null ? 'element' : 'game';
}

const isSpace = (e: KeyboardEvent): boolean => e.key === ' ' || e.code === 'Space';
const hasModifier = (e: KeyboardEvent): boolean => e.ctrlKey || e.altKey || e.metaKey;

/**
 * Space toggles pause anywhere on the game screen, except where Space belongs to the focused element,
 * and never while `modalOpen` is true: a modal blocks the game behind it wherever focus is (it may
 * have fallen to `body`, or been tabbed out of the dialog). Space is then left to the browser.
 */
function useSpaceTogglesPause(modalOpen: boolean): void {
  const blocked = useRef(modalOpen);
  useEffect(() => {
    blocked.current = modalOpen;
  }, [modalOpen]);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSpace(e) || hasModifier(e) || e.defaultPrevented || blocked.current) return;
      if (spaceOwner(e.target) === 'element') return;
      // Stops page scrolling and a focused button's own activation.
      e.preventDefault();
      if (!e.repeat) useGameStore.getState().togglePause();
    };
    // Browsers activate a focused button on Space's keyup: suppress that as well.
    const onKeyUp = (e: KeyboardEvent) => {
      if (!isSpace(e) || hasModifier(e) || e.defaultPrevented || blocked.current) return;
      if (spaceOwner(e.target) === 'game') e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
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
  const saveError = useGameStore((s) => s.saveError);
  const [savesOpen, setSavesOpen] = useState(false);
  const savesButton = useRef<HTMLButtonElement>(null);
  useSpaceTogglesPause(savesOpen);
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
        data-play-toggle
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
      {!savesOpen && saveError !== null && BACKGROUND_ERRORS.has(saveError) && (
        <p role="alert" className="time-bar__alert">
          {t(`time.alert.${saveError}`)}
        </p>
      )}
      {savesOpen && <SavesDialog onClose={closeSaves} />}
    </div>
  );
}
