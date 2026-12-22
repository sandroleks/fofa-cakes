import type { CSSProperties } from 'react';

/**
 * How long the longest word is, for a style sheet that makes a name smaller rather than break a
 * word: `font-size: clamp(14px, 100cqi / var(--letters) * 1.7, 18px)`.
 */
export function longestWord(text: string): CSSProperties {
  return { '--letters': Math.max(1, ...text.split(/[\s-]+/).map((word) => word.length)) } as CSSProperties;
}
