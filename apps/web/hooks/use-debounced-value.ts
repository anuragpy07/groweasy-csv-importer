'use client';

import { useEffect, useState } from 'react';

/**
 * Returns a copy of `value` that only updates after `delayMs` of no further changes. Used for
 * the results-table search box so filtering a large record set doesn't re-run on every
 * keystroke — only once the user pauses typing.
 */
export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timeout);
  }, [value, delayMs]);

  return debounced;
}
