import { render, screen, within } from '@testing-library/react';
import { initI18n } from '../../../src/i18n';
import { toScenarioInput } from '../../../src/content/toScenarioInput';
import { advance, createInitialState, type GameState } from '../../../src/engine';
import type { ScenarioBundle } from '../../../src/content/schema';
import { useGameStore } from '../../../src/store/gameStore';
import { WhyPanel } from '../../../src/ui/game/WhyPanel';
import { minimalBundle } from '../../content/fixtures/minimalBundle';
import { bundleWithReal } from '../realData';

function gameAfter(b: ScenarioBundle, days: number): GameState {
  let s = createInitialState(toScenarioInput(b), { playerPolity: 'GER', seed: 1 });
  for (let i = 0; i < days; i++) s = advance(s, []);
  return s;
}

function show(b: ScenarioBundle, state: GameState): void {
  useGameStore.setState({ status: 'ready', bundle: b, state, screen: 'game', lang: 'en', selectedPolity: 'GER', hoveredPolity: null });
}

beforeAll(() => initI18n('en'));

describe('WhyPanel', () => {
  it('explains a monthly population change with the Maddison source and the gameplay variation', () => {
    const b = bundleWithReal(['GER']);
    const state = gameAfter(b, 31);
    show(b, state);
    render(<WhyPanel polityId="GER" />);
    const entries = screen.getAllByRole('article');
    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    const effect = state.eventLog.find((e) => e.type === 'population.monthly' && e.subjects[0] === 'GER')!.effects[0]!;
    expect(entry).toHaveTextContent('1 February 1936');
    expect(entry).toHaveTextContent(`${effect.from.toLocaleString('en-GB')} → ${effect.to.toLocaleString('en-GB')}`);
    expect(within(entry).getByText(/Maddison Project Database 2023/)).toBeInTheDocument();
    expect(entry).toHaveTextContent('historical estimate');
    expect(entry).toHaveTextContent('gameplay value');
    expect(entry).toHaveTextContent('Base growth');
    expect(entry).toHaveTextContent('+0.57% per year');
    expect(entry.textContent).not.toMatch(/NaN|undefined|null|fact:|gameplay:/);
  });

  it('shows the last 12 monthly entries for the polity, newest first', () => {
    const b = bundleWithReal(['GER']);
    // 1936 is a leap year: 425 days reach 1 March 1937, the 14th monthly step.
    const state = gameAfter(b, 425);
    show(b, state);
    render(<WhyPanel polityId="GER" />);
    const entries = screen.getAllByRole('article');
    expect(entries).toHaveLength(12);
    expect(entries[0]).toHaveTextContent('1 March 1937');
    expect(entries[11]).toHaveTextContent('1 April 1936');
  });

  it('says when there is no change yet', () => {
    const b = minimalBundle();
    show(b, createInitialState(toScenarioInput(b), { playerPolity: 'AAA', seed: 1 }));
    render(<WhyPanel polityId="AAA" />);
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(screen.getByText(/No changes yet/)).toBeInTheDocument();
  });
});
