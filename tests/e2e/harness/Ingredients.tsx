// The ingredient form as another screen uses it, and what that screen hears from it.
import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../../../src/data/store';
import type { Ingredient } from '../../../src/domain/types';
import { IngredientForm } from '../../../src/screens/Pantry/IngredientForm';

export function IngredientForms() {
  const { ingredients } = useWorkspace();
  const [form, setForm] = useState<{ start: Partial<Ingredient>; another?: boolean } | null>(null);
  const [added, setAdded] = useState<Ingredient[]>([]);
  const [unsaved, setUnsaved] = useState<Partial<Ingredient> | null>(null);
  const flour = ingredients.find((item) => item.name.startsWith('Flour'));
  return (
    <div>
      <button type="button" onClick={() => setForm({ start: {} })}>New</button>
      <button type="button" onClick={() => setForm({ start: {}, another: true })}>Several</button>
      <button type="button" onClick={() => setForm({ start: { name: 'farinha 1 kg' } })}>New farinha</button>
      <button type="button" onClick={() => setForm({ start: { id: flour!.id } })}>Change flour</button>
      {unsaved && <button type="button" onClick={() => setForm({ start: unsaved })}>Go on</button>}
      {added.map((item) => <Row key={item.id} item={item} />)}
      {form && (
        <IngredientForm
          {...form}
          onSaved={(item) => setAdded((all) => [...all, item])}
          onClose={(rest) => { setForm(null); setUnsaved(rest ?? null); }}
        />
      )}
    </div>
  );
}

/** Like a new row in a recipe: its amount gets the focus. */
function Row({ item }: { item: Ingredient }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current!.focus(), []);
  return <input ref={field} aria-label={`Amount of ${item.name}`} />;
}
