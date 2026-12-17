import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en/ui.json';
import sv from './locales/sv/ui.json';
import { useGameStore, type Lang } from '../store/gameStore';

let unsubscribe: (() => void) | undefined;

export async function initI18n(lang: Lang = useGameStore.getState().lang): Promise<void> {
  // Subscribe first so a store change during init is not lost, then make the store authoritative.
  unsubscribe?.();
  unsubscribe = useGameStore.subscribe((state) => {
    if (i18n.isInitialized && state.lang !== i18n.language) void i18n.changeLanguage(state.lang);
  });
  useGameStore.setState({ lang: lang });
  if (i18n.isInitialized) {
    await i18n.changeLanguage(lang);
  } else {
    await i18n.use(initReactI18next).init({
      lng: lang,
      fallbackLng: 'en',
      resources: { en: { translation: en }, sv: { translation: sv } },
      interpolation: { escapeValue: false },
      returnNull: false,
    });
  }
  // Sync once after init in case the store changed while init was pending.
  const current = useGameStore.getState().lang;
  if (current !== i18n.language) await i18n.changeLanguage(current);
}

export { i18n };
