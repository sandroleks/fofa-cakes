// Is there room for the navigation on the left, and for the list beside the cake? The styles ask
// the same with `@media (min-width: 1024px)`.
import { createContext, useSyncExternalStore } from 'react';

const query = window.matchMedia('(min-width: 1024px)');

export const isWide = () => query.matches;

export const useWide = (): boolean => useSyncExternalStore((listener) => {
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}, isWide);

/** The address of a cake's own page, which then stands beside the list. */
export const isCakePage = (path: string) => /^\/cakes\/(?!new\/?$)[^/]+\/?$/.test(path);

/** True for what stands beside its own list: the way back is there already. */
export const BesideList = createContext(false);
