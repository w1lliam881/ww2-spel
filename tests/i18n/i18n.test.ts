import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../guardrails/root';
import i18n from 'i18next';
import { initI18n } from '../../src/i18n';
import { useGameStore } from '../../src/store/gameStore';
import { localize, formatGameDate } from '../../src/i18n/localize';
import en from '../../src/i18n/locales/en/ui.json';
import sv from '../../src/i18n/locales/sv/ui.json';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('i18n', () => {
  afterEach(async () => {
    await initI18n('en');
  });

  it('localize falls back to English', () => {
    expect(localize({ en: 'Poland' }, 'sv')).toBe('Poland');
    expect(localize({ en: 'Poland', sv: 'Polen' }, 'sv')).toBe('Polen');
  });

  it('formats game dates in UTC', () => {
    expect(formatGameDate('1936-01-01', 'en')).toBe('1 January 1936');
  });

  it('localize indexes by language', () => {
    expect(localize({ en: 'Poland', sv: 'Polen' }, 'en')).toBe('Poland');
    expect(localize({ en: 'Poland' }, 'de')).toBe('Poland');
  });

  it('formats sv dates and year-end', () => {
    expect(formatGameDate('1936-01-01', 'sv')).toBe('1 januari 1936');
    expect(formatGameDate('1936-12-31', 'en')).toBe('31 December 1936');
  });

  it('initI18n syncs the store and a store change switches language', async () => {
    await initI18n('sv');
    expect(useGameStore.getState().lang).toBe('sv');
    useGameStore.getState().setLang('en');
    await vi.waitFor(() => expect(i18n.language).toBe('en'));
  });

  it('falls back to English when the sv catalogue lacks a key', async () => {
    await initI18n('sv');
    expect(i18n.language).toBe('sv');
    expect(i18n.t('select.title')).toBe((en as Record<string, string>)['select.title']);
    expect(i18n.t('select.title')).not.toBe('select.title');
  });

  it('every Stage 2 UI key (time bar, saves, Why?, simulated values) exists in sv', () => {
    const stage2 = Object.keys(en).filter((k) => /^(time|saves|why)\./.test(k) || ['panel.now', 'panel.notSimulated', 'panel.why'].includes(k));
    expect(stage2.length).toBeGreaterThan(20);
    for (const key of stage2) expect(sv, key).toHaveProperty([key]);
  });

  it('every sv key exists in en', () => {
    for (const key of Object.keys(sv)) expect(en).toHaveProperty([key]);
  });

  it('every t() key literal in src/ui exists in en', () => {
    const keys = new Set<string>();
    for (const file of walk(join(ROOT, 'src/ui')).filter((f) => /\.tsx?$/.test(f))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/\bt\(\s*['"]([\w.-]+)['"]/g)) keys.add(m[1]!);
    }
    expect(keys.size).toBeGreaterThan(0);
    for (const key of keys) expect(en, key).toHaveProperty([key]);
  });
});
