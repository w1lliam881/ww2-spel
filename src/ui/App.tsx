// Stub translator until Task 9 wires i18next: returns the key unchanged.
const t = (key: string): string => key;

export function App() {
  return (
    <main>
      <h1>{t('app.title')}</h1>
    </main>
  );
}
