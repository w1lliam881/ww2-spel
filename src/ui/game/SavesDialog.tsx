import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { ScenarioBundle } from '../../content/schema';
import { formatGameDate, formatWallTime, localize } from '../../i18n/localize';
import { SAVE_SLOTS, type SaveSlot } from '../../persistence/saveFormat';
import type { SaveSlotInfo } from '../../persistence/saveStore';
import { useGameStore } from '../../store/gameStore';
import './SavesDialog.css';

function countryName(bundle: ScenarioBundle | null, id: string, lang: string): string {
  const p = bundle && Object.hasOwn(bundle.polities, id) ? bundle.polities[id] : undefined;
  return p ? localize(p.name, lang) : id;
}

function SlotDetails(props: { info: SaveSlotInfo | undefined }) {
  const { t } = useTranslation();
  const bundle = useGameStore((s) => s.bundle);
  const lang = useGameStore((s) => s.lang);
  const { info } = props;
  if (!info) return <p className="save-slot__empty">{t('saves.empty')}</p>;
  if (info.status === 'unreadable') return <p className="save-slot__unreadable">{t(`saves.unreadable.${info.reason}`)}</p>;
  const { meta } = info;
  return (
    <div className="save-slot__details">
      <p className="save-slot__date">{formatGameDate(meta.date, lang)}</p>
      <p className="save-slot__country">{meta.playerPolity === null ? t('saves.noCountry') : countryName(bundle, meta.playerPolity, lang)}</p>
      <p className="save-slot__saved">{t('saves.savedAt', { time: formatWallTime(meta.savedAt, lang) })}</p>
    </div>
  );
}

function SlotRow(props: { slot: SaveSlot; info: SaveSlotInfo | undefined; onLoaded(): void }) {
  const { t } = useTranslation();
  const saveTo = useGameStore((s) => s.saveTo);
  const loadFrom = useGameStore((s) => s.loadFrom);
  const [confirming, setConfirming] = useState(false);
  const headingId = useId();
  const saveButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  // The button that had focus is replaced each way, so focus would fall to <body>: move it on purpose,
  // to Cancel (the safe choice) when the question appears, and back to Save when it goes.
  useEffect(() => {
    if (confirming) cancelButton.current?.focus();
    else if (wasConfirming.current) saveButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
  const { slot, info } = props;
  const name = t(`saves.slot.${slot}`);
  const occupied = info !== undefined;
  const loadable = info?.status === 'ok';

  const save = () => {
    // Saving over any occupied slot, readable or not, asks first.
    if (occupied) setConfirming(true);
    else void saveTo(slot);
  };
  const load = async () => {
    await loadFrom(slot);
    if (useGameStore.getState().saveError === null) props.onLoaded();
  };

  return (
    <li className="save-slot" aria-labelledby={headingId}>
      <h3 id={headingId} className="save-slot__name">
        {name}
      </h3>
      {slot === 'auto' && <p className="save-slot__note">{t('saves.autoNote')}</p>}
      <SlotDetails info={info} />
      {confirming ? (
        <div className="save-slot__confirm">
          <p className="save-slot__question">{t('saves.confirm', { slot: name })}</p>
          <div className="save-slot__actions">
            <button
              type="button"
              className="button button--primary"
              onClick={() => {
                setConfirming(false);
                void saveTo(slot);
              }}
            >
              {t('saves.replace')}
            </button>
            <button ref={cancelButton} type="button" className="button button--quiet" onClick={() => setConfirming(false)}>
              {t('saves.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="save-slot__actions">
          {slot !== 'auto' && (
            <button ref={saveButton} type="button" className="button button--primary" aria-label={t('saves.saveTo', { slot: name })} onClick={save}>
              {t('saves.save')}
            </button>
          )}
          <button type="button" className="button button--quiet" aria-label={t('saves.loadFrom', { slot: name })} disabled={!loadable} onClick={() => void load()}>
            {t('saves.load')}
          </button>
        </div>
      )}
    </li>
  );
}

/** The four save slots: save to a manual slot (asking before replacing one) or load any readable save. */
export function SavesDialog(props: { onClose(): void }) {
  const { t } = useTranslation();
  const saves = useGameStore((s) => s.saves);
  const saveError = useGameStore((s) => s.saveError);
  const refreshSaves = useGameStore((s) => s.refreshSaves);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const { onClose } = props;

  useEffect(() => {
    dialogRef.current?.focus();
    void refreshSaves();
  }, [refreshSaves]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    onClose();
  };

  return createPortal(
    <div className="saves-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="saves-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}>
        <header className="saves-dialog__header">
          <h2 id={titleId} className="saves-dialog__title">
            {t('saves.title')}
          </h2>
          <button type="button" className="button button--quiet" onClick={onClose}>
            {t('saves.close')}
          </button>
        </header>
        {saveError !== null && (
          <p role="alert" className="saves-dialog__error">
            {t(`saves.error.${saveError}`)}
          </p>
        )}
        <ul className="saves-dialog__slots">
          {SAVE_SLOTS.map((slot) => (
            <SlotRow key={slot} slot={slot} info={saves.find((s) => s.slot === slot)} onLoaded={onClose} />
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
