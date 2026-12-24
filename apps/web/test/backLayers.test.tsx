// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backClosedLayer, pushScreen, useBackLayer } from '../src/backLayers';

const TAB = { kavanuTab: 'calendar' };

function Layer({ onBack }: { onBack: () => void }) {
  useBackLayer(true, onBack);
  return null;
}

describe('useBackLayer', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    pushScreen(TAB); // takes over an entry a test left behind
  });

  it('closes the layer on Back, and leaves the next Back to the screen', () => {
    history.replaceState(TAB, '');
    const onBack = vi.fn();
    const { unmount } = render(<Layer onBack={onBack} />);
    expect(history.state).toEqual({ ...TAB, kavanuLayer: true });

    expect(backClosedLayer(TAB)).toBe(true);
    unmount();

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(backClosedLayer(TAB)).toBe(false);
  });

  it('still answers Back when the layer stays open after one', async () => {
    const onBack = vi.fn();
    render(<Layer onBack={onBack} />);

    backClosedLayer(TAB);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));

    expect(backClosedLayer(TAB)).toBe(true);
    expect(onBack).toHaveBeenCalledTimes(2);
  });

  it('skips the entry of a layer that was closed another way', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    render(<Layer onBack={() => {}} />).unmount();

    expect(backClosedLayer(TAB)).toBe(true);

    expect(back).toHaveBeenCalledTimes(1);
  });

  it('gives the entry a closed layer left behind to the next screen', () => {
    render(<Layer onBack={() => {}} />).unmount();
    const entries = history.length;

    pushScreen({ kavanuTab: 'tracks' });

    expect(history.length).toBe(entries);
    expect(backClosedLayer(TAB)).toBe(false);
  });
});
