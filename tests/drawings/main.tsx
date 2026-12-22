// Every drawing on its tint, at the sizes the app uses, to judge them side by side.
// It is served by a development server and is no part of the app's build.
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree/wght.css';
import '../../src/ui/tokens.css';
import { CAKES, type CakeDrawingName } from '../../src/drawings/cakes';
import { INGREDIENTS } from '../../src/drawings/ingredients';
import { CakePicture, CakeTile } from '../../src/ui/CakePicture';
import { IngredientTile } from '../../src/ui/IngredientTile';
import { cakeTint } from '../../src/drawings/choose';
import { CAKE_NAMES, INGREDIENT_NAMES } from './names';

const query = new URLSearchParams(location.search);
const show = query.get('show') ?? 'cakes';
const only = query.get('only')?.split(',');
const cakes = (Object.keys(CAKES) as CakeDrawingName[]).filter((name) => !only || only.includes(name)).map((name) => CAKE_NAMES[name]);
const ingredients = (Object.keys(INGREDIENTS) as (keyof typeof INGREDIENTS)[]).filter((name) => !only || only.includes(name)).map((name) => ({ name: INGREDIENT_NAMES[name] }));

function Sheet() {
  if (show === 'scroll') {
    return Array.from({ length: 40 }, (_, i) => (
      <div key={i} style={{ display: 'flex', gap: 12, padding: 10 }}><CakeTile cake={cakes[i % cakes.length]!} /><b>{cakes[i % cakes.length]!.name}</b></div>
    ));
  }
  return (
    <div id="sheet" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: 16 }}>
      {show === 'cakes' && cakes.map((cake) => (
        <div key={cake.name} style={{ padding: 14, borderRadius: 24, background: cakeTint(cake) }}><CakePicture cake={cake} size={262} /></div>
      ))}
      {show === 'tiles' && cakes.map((cake) => <CakeTile key={cake.name} cake={cake} />)}
      {show === 'ingredients' && ingredients.map((one) => <IngredientTile key={one.name} ingredient={one} size={96} />)}
      {show === 'small' && ingredients.map((one) => <IngredientTile key={one.name} ingredient={one} />)}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Sheet />);
