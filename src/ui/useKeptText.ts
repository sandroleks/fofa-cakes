import { useState } from 'react';

/**
 * Text that is still there when she comes back to this screen, such as a search, and gone when
 * she opens it anew. It is kept with the screen's step in the history, under `name`.
 */
export function useKeptText(name: string): [string, (text: string) => void] {
  const [text, setText] = useState(() => String((history.state as Record<string, unknown> | null)?.[name] ?? ''));
  return [text, (next) => {
    setText(next);
    history.replaceState({ ...(history.state as object | null), [name]: next }, '');
  }];
}
