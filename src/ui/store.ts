import { create } from 'zustand';

export type UiLanguage = 'en' | 'sv';

interface UiState {
  uiLanguage: UiLanguage;
  setUiLanguage: (lang: UiLanguage) => void;
}

export const useUiStore = create<UiState>((set) => ({
  uiLanguage: 'en',
  setUiLanguage: (uiLanguage) => set({ uiLanguage }),
}));
