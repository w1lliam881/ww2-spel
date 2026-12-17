import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en/ui.json';
import sv from './locales/sv/ui.json';
import { useUiStore, type UiLanguage } from '../ui/store';

let unsubscribe: (() => void) | undefined;

export async function initI18n(lang: UiLanguage = useUiStore.getState().uiLanguage): Promise<void> {
  // Subscribe first so a store change during init is not lost, then make the store authoritative.
  unsubscribe?.();
  unsubscribe = useUiStore.subscribe((state) => {
    if (i18n.isInitialized && state.uiLanguage !== i18n.language) void i18n.changeLanguage(state.uiLanguage);
  });
  useUiStore.setState({ uiLanguage: lang });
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
  const current = useUiStore.getState().uiLanguage;
  if (current !== i18n.language) await i18n.changeLanguage(current);
}

export { i18n };
