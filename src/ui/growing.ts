import { useLayoutEffect, type RefObject } from 'react';

/**
 * A text field that grows with its text, for browsers without `field-sizing: content` (Safari
 * before 26.2). Its styles give the least and the most.
 */
export function useGrowing(field: RefObject<HTMLTextAreaElement | null>, text: string): void {
  useLayoutEffect(() => {
    const { current } = field;
    if (!current || CSS.supports('field-sizing', 'content')) return;
    const fit = () => {
      current.style.height = 'auto';
      current.style.height = `${current.scrollHeight + current.offsetHeight - current.clientHeight}px`;
    };
    fit();
    // Turning the phone breaks the lines elsewhere.
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [field, text]);
}
