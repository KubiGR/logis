import { Text, TextInput, type TextInputProps } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useEffect, useRef, useState } from 'react';
import classes from './SearchField.module.css';

/** How long to wait for the keyboard when the browser doesn't report the viewport shrinking. */
const KEYBOARD_WAIT_MS = 300;

interface SearchFieldProps extends Omit<TextInputProps, 'type' | 'inputMode' | 'enterKeyHint'> {
  /** How many match, shown by the field ("23 players"); leave out where the list has no count. */
  count?: string;
}

/**
 * A free-text search that leaves its matches in view above a phone's keyboard. On a touch screen,
 * focusing it waits for the keyboard (the visual viewport shrinking) and then scrolls the field to
 * the top, under the app header, where it stays while focused so the results scroll beneath it. The
 * keyboard's Search key closes the keyboard and keeps the results.
 */
export function SearchField({
  count,
  onFocus,
  onBlur,
  onKeyDown,
  className,
  ...props
}: SearchFieldProps) {
  const coarse = useMediaQuery('(pointer: coarse)', false, { getInitialValueInEffect: false });
  const [focused, setFocused] = useState(false);
  const cancelScroll = useRef<(() => void) | null>(null);

  const stopWaiting = () => {
    cancelScroll.current?.();
    cancelScroll.current = null;
  };
  useEffect(() => stopWaiting, []);

  /** Once the keyboard is up (or after a short wait), brings the field to the top of the view. */
  const scrollWhenKeyboardOpens = (field: Element) => {
    stopWaiting();
    const viewport = window.visualViewport;
    const scroll = () => {
      stopWaiting();
      field.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    const timer = window.setTimeout(scroll, KEYBOARD_WAIT_MS);
    viewport?.addEventListener('resize', scroll);
    cancelScroll.current = () => {
      window.clearTimeout(timer);
      viewport?.removeEventListener('resize', scroll);
    };
  };

  return (
    <TextInput
      {...props}
      className={className ? `${classes.root} ${className}` : classes.root}
      mod={{ sticky: coarse && focused }}
      type="search"
      inputMode="search"
      enterKeyHint="search"
      rightSection={
        count === undefined ? undefined : (
          <Text size="xs" c="dimmed" className={classes.count}>
            {count}
          </Text>
        )
      }
      rightSectionWidth={count === undefined ? undefined : 'auto'}
      rightSectionPointerEvents="none"
      onFocus={(event) => {
        setFocused(true);
        // The whole field, label included, with the header's offset from the root's CSS.
        if (coarse)
          scrollWhenKeyboardOpens(
            event.currentTarget.closest(`.${classes.root}`) ?? event.currentTarget,
          );
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        stopWaiting();
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          // Search as you type: Enter only closes the keyboard, keeping the results.
          event.preventDefault();
          event.currentTarget.blur();
        }
        onKeyDown?.(event);
      }}
    />
  );
}
