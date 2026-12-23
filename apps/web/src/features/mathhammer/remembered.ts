import { useState } from 'react';
import type { z } from 'zod';

const PREFIX = 'mathhammer:';
const SIDES = ['Attacker', 'Defender'] as const;

/** A value kept in this browser; null when there is none or it no longer fits (an older version). */
export function readRemembered<T>(key: string, schema: z.ZodType<T>): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null'));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function remember(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private mode, storage off or full: it lasts until the page is closed.
  }
}

export function forget(...keys: string[]): void {
  try {
    for (const key of keys) localStorage.removeItem(PREFIX + key);
  } catch {
    // Nothing was kept.
  }
}

/** State that comes back as it was left, also after a reload. */
export function useRemembered<T>(
  key: string,
  schema: z.ZodType<T>,
  initial: () => T,
): [T, (next: T) => void] {
  const [value, setValue] = useState(() => readRemembered(key, schema) ?? initial());
  return [
    value,
    (next) => {
      setValue(next);
      remember(key, next);
    },
  ];
}

/** Forgets what was chosen in both sides' pickers. The lists pasted there stay. */
export const forgetPicks = () => {
  forget(...SIDES.flatMap((side) => [`source:${side}`, `unit:${side}`, `list-unit:${side}`]));
};
