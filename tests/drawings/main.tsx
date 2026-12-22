// Every drawing on its tint, at the sizes the app uses, to judge them side by side.
// It is served by a development server and is no part of the app's build.
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/ui/tokens.css';
import { CAKES } from '../../src/drawings/cakes';
import { INGREDIENTS } from '../../src/drawings/ingredients';
import { CAKE_TINTS, INGREDIENT_TINTS } from '../../src/drawings/tints';
import { CakeTile } from '../../src/ui/CakePicture';

const query = new URLSearchParams(location.search);
const only = query.get('only')?.split(',');
const pick = <Name extends string>(all: Record<Name, () => ReactElement>) =>
  (Object.keys(all) as Name[]).filter((name) => !only || only.includes(name));

const cakes = (width: number, pad: number, round: number) => pick(CAKES).map((name) => (
  <svg key={name} viewBox="0 0 200 160" width={width} style={{ padding: pad, borderRadius: round, background: `var(--tint-${CAKE_TINTS[name]})` }}>
    <title>{name}</title>
    {CAKES[name]()}
  </svg>
));

const ingredients = (size: number) => pick(INGREDIENTS).map((name) => (
  <svg key={name} viewBox="-6.5 -6.5 109 109" width={size} style={{ borderRadius: size * 0.32, background: `var(--tint-${INGREDIENT_TINTS[name]})` }}>
    <title>{name}</title>
    {INGREDIENTS[name]()}
  </svg>
));

const NAMES = ['Basque cheesecake', 'Pistachio cheesecake', 'Lemon cake', 'Chocolate and raspberry', 'Tiramisu', 'Medovik', 'Bolo de bolacha', 'Bolo de noz', 'Tarte de maçã', 'Pastéis de nata'];

const SHEETS: Record<string, () => ReactElement[]> = {
  cakes: () => cakes(262, 14, 24),
  tiles: () => cakes(88, 0, 16).map((svg) => <div key={svg.key} style={{ width: 92, height: 92, display: 'grid', placeItems: 'center', borderRadius: 16, background: svg.props.style.background }}>{svg}</div>),
  ingredients: () => ingredients(96),
  small: () => ingredients(44),
  scroll: () => Array.from({ length: 40 }, (_, i) => (
    <div key={i} style={{ width: '100%', display: 'flex', gap: 12 }}><CakeTile cake={{ name: NAMES[i % NAMES.length]!, type: 'cake' }} /><b>{NAMES[i % NAMES.length]}</b></div>
  )),
};

createRoot(document.getElementById('root')!).render(
  <div id="sheet" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: 16 }}>{SHEETS[query.get('show') ?? 'cakes']!()}</div>,
);
