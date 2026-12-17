import { render, screen } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { initI18n } from '../../src/i18n';

beforeAll(() => initI18n('en'));

it('renders the translated title heading', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'World at War – 1936' })).toBeInTheDocument();
});
