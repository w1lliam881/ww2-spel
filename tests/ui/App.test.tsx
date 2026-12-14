import { render, screen } from '@testing-library/react';
import { App } from '../../src/ui/App';

it('renders the stubbed title heading', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'app.title' })).toBeInTheDocument();
});
