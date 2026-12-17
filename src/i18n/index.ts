import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en/ui.json';
import sv from './locales/sv/ui.json';
import { useUiStore, type UiLanguage } from '../ui/store';

let unsubscribe: (() => void) | undefined;

export async function initI18n(lang: UiLanguage = useUiStore.getState().uiLanguage): Promise<void> {
  await i18n.use(initReactI18next).init({
    lng: lang,
    fallbackLng: 'en',
    resources: { en: { translation: en }, sv: { translation: sv } },
    interpolation: { escapeValue: false },
    returnNull: false,
  });
  unsubscribe?.();
  unsubscribe = useUiStore.subscribe((state) => {
    if (state.uiLanguage !== i18n.language) void i18n.changeLanguage(state.uiLanguage);
  });
}

export { i18n };
