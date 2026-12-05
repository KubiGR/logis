import { act, fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test/render';
import { SearchField } from './SearchField';

function Filter({ count }: { count?: string }) {
  const [value, setValue] = useState('');
  return (
    <SearchField
      aria-label="Filter players"
      value={value}
      count={count}
      onChange={(e) => {
        setValue(e.currentTarget.value);
      }}
    />
  );
}

/** A touch screen (or not), and a visual viewport that the test resizes as the keyboard opens. */
function stubScreen(coarse: boolean) {
  const matchMedia = window.matchMedia;
  vi.stubGlobal('matchMedia', (query: string) =>
    Object.assign(matchMedia(query), { matches: coarse && query === '(pointer: coarse)' }),
  );
  const viewport = new EventTarget();
  vi.stubGlobal('visualViewport', viewport);
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  return { viewport, scrollIntoView };
}

describe('SearchField', () => {
  const original = Element.prototype.scrollIntoView;
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    Element.prototype.scrollIntoView = original;
  });

  it('asks for the keyboard’s Search key and a search keyboard', () => {
    renderWithProviders(<Filter />);
    const input = screen.getByRole('searchbox', { name: 'Filter players' });
    expect(input).toHaveAttribute('enterkeyhint', 'search');
    expect(input).toHaveAttribute('inputmode', 'search');
    expect(input).toHaveAttribute('type', 'search');
  });

  it('Enter closes the keyboard and keeps what was typed', () => {
    renderWithProviders(<Filter />);
    const input = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Filter players' });
    input.focus();
    fireEvent.change(input, { target: { value: 'kubi' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).not.toHaveFocus();
    expect(input.value).toBe('kubi');
  });

  it('shows the match count by the field', () => {
    renderWithProviders(<Filter count="23 players" />);
    expect(screen.getByText('23 players')).toBeInTheDocument();
  });

  it('on a touch screen, scrolls the field to the top once the keyboard has opened', () => {
    const { viewport, scrollIntoView } = stubScreen(true);
    renderWithProviders(<Filter />);
    fireEvent.focus(screen.getByRole('searchbox', { name: 'Filter players' }));
    expect(scrollIntoView).not.toHaveBeenCalled();
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    // The whole field, its label too, not just the box.
    const input = screen.getByRole('searchbox', { name: 'Filter players' });
    expect(scrollIntoView.mock.contexts[0]).not.toBe(input);
    expect(scrollIntoView.mock.contexts[0]).toContainElement(input);
    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
    // The fallback timer doesn't scroll a second time.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('on a touch screen whose viewport doesn’t resize, scrolls after a short wait', () => {
    const { scrollIntoView } = stubScreen(true);
    renderWithProviders(<Filter />);
    fireEvent.focus(screen.getByRole('searchbox', { name: 'Filter players' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('on a touch screen, stays in view while focused', () => {
    stubScreen(true);
    renderWithProviders(<Filter />);
    const input = screen.getByRole('searchbox', { name: 'Filter players' });
    fireEvent.focus(input);
    expect(input.closest('[data-sticky]')).not.toBeNull();
    fireEvent.blur(input);
    expect(input.closest('[data-sticky]')).toBeNull();
  });

  it('with a mouse, focusing doesn’t scroll', () => {
    const { viewport, scrollIntoView } = stubScreen(false);
    renderWithProviders(<Filter />);
    fireEvent.focus(screen.getByRole('searchbox', { name: 'Filter players' }));
    act(() => {
      viewport.dispatchEvent(new Event('resize'));
      vi.advanceTimersByTime(1000);
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
