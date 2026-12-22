// The weight and the description of one cake: what a poster and a ticket say beside its price.
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ShownCake } from '../../domain/types';
import { cakeTint } from '../../drawings/choose';
import { Button } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import styles from './MenuDetails.module.css';
import type { MenuFields, MenuText } from './useMenuChange';

const MOST = { weightLabel: 40, description: 160 } as const;
type Key = keyof MenuText;

/** As the database counts: an emoji is one or a few signs, not twice as many. */
const lengthOf = (text: string) => [...text].length;

export function MenuDetails({ cake, price, start, locked, onType, onSave, onClose }: {
  cake: ShownCake;
  /** Under the name, so that she sees what the text stands beside. */
  price: ReactNode;
  /** What she had typed before and not saved. */
  start?: MenuText;
  /** Why nothing can be changed now. She can only look. */
  locked?: string | false;
  /** With every change, so that a reload loses nothing. */
  onType: (text: MenuText) => void;
  /** What she changed, and what it was when she opened this. */
  onSave: (fields: MenuFields, seen: MenuText) => void;
  /** `unsaved`: what she had typed and not saved. */
  onClose: (unsaved?: MenuText) => void;
}) {
  const [seen] = useState<MenuText>({ weightLabel: cake.weightLabel, description: cake.description });
  const [text, setText] = useState<MenuText>(start ?? seen);
  const [tried, setTried] = useState(false);
  const weight = useRef<HTMLInputElement>(null);
  const description = useRef<HTMLTextAreaElement>(null);

  const changed = (Object.keys(MOST) as Key[]).filter((key) => text[key].trim() !== seen[key].trim());
  const tooLong = (key: Key) => lengthOf(text[key].trim()) > MOST[key];
  const set = (fields: Partial<MenuText>) => {
    const next = { ...text, ...fields };
    setText(next);
    onType(next);
  };

  const submit = () => {
    if (locked) return;
    const wrong = tooLong('weightLabel') ? weight : tooLong('description') ? description : null;
    if (wrong) {
      setTried(true);
      wrong.current?.focus();
      return;
    }
    if (changed.length > 0) onSave(Object.fromEntries(changed.map((key) => [key, text[key].trim()])), seen);
    onClose();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    submit();
  };

  const field = (key: Key) => ({
    error: tooLong(key) && (tried || lengthOf(text[key]) > MOST[key] + 10)
      ? `Keep the ${key === 'description' ? 'description' : 'weight'} to ${MOST[key]} characters.` : undefined,
    hint: <span className={tooLong(key) ? styles.over : undefined}>{lengthOf(text[key])} of {MOST[key]}</span>,
  });

  return (
    <Sheet title={cake.name} open onClose={() => onClose(changed.length > 0 && !locked ? text : undefined)}>
      <div className={styles.form} onKeyDown={onKeyDown}>
        <div className={styles.about}>
          <span className={styles.tile} style={{ background: cakeTint(cake) }}><CakePicture cake={cake} size={72} /></span>
          <p>{price}<span>On your posters and tickets, beside the price.</span></p>
        </div>
        <Field label="Weight" {...field('weightLabel')}>
          {(id, describedBy) => (
            <input
              ref={weight} id={id} type="text" aria-describedby={describedBy} aria-invalid={field('weightLabel').error ? true : undefined}
              data-autofocus={locked ? undefined : true} readOnly={Boolean(locked)}
              placeholder={locked ? undefined : '1,2 kg'} autoComplete="off" spellCheck={false} enterKeyHint="next"
              value={text.weightLabel} onChange={(event) => set({ weightLabel: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return;
                event.preventDefault();
                description.current?.focus();
              }}
            />
          )}
        </Field>
        <Field label="Description" {...field('description')}>
          {(id, describedBy) => (
            <textarea
              ref={description} id={id} rows={3} aria-describedby={describedBy} aria-invalid={field('description').error ? true : undefined}
              readOnly={Boolean(locked)} placeholder={locked ? undefined : 'A short line for your customers'} autoCapitalize="sentences"
              value={text.description} onChange={(event) => set({ description: event.target.value })}
            />
          )}
        </Field>
      </div>
      <div className={styles.actions}>
        {locked ? <p>{locked}</p>
          // The field keeps the focus, so that the keyboard doesn't move the button away.
          : <Button full onMouseDown={(event) => event.preventDefault()} onClick={submit}>Save</Button>}
      </div>
    </Sheet>
  );
}
