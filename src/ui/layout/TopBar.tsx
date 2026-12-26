import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import './layout.css';

/** The strip across the top of every screen: game title, a centre slot and actions on the right. */
export function TopBar(props: { centre?: ReactNode; actions?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <header className="top-bar">
      <h1 className="top-bar__title">{t('app.title')}</h1>
      <div className="top-bar__centre">{props.centre}</div>
      <div className="top-bar__actions">{props.actions}</div>
    </header>
  );
}
