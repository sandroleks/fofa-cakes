// Icons drawn for Fofa, where the icon set has none that fits. They work like any icon of the set.
import { createLucideIcon } from 'lucide-react';

export const CakeIcon = createLucideIcon('FofaCake', [
  ['path', { d: 'M4 20v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7M2.5 20h19M12 11V7M12 4v.01', key: 'cake' }],
  ['path', { d: 'M4 15.5c2 1.6 3.3 1.6 5.3 0 2 1.6 3.4 1.6 5.4 0 2 1.6 3.3 1.6 5.3 0', key: 'icing' }],
]);

export const JarIcon = createLucideIcon('FofaJar', [
  ['path', { d: 'M7 3h10v3H7zM7 6c-1.5 1-2 2-2 4v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9c0-2-.5-3-2-4M5 12h14', key: 'jar' }],
]);

export const MenuIcon = createLucideIcon('FofaMenu', [
  ['rect', { x: 6, y: 3, width: 12, height: 18, rx: 2, key: 'card' }],
  ['path', { d: 'M9.5 8h5M9.5 12h5M9.5 16h3', key: 'lines' }],
]);
