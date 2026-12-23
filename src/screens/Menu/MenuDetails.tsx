// The weight and the description of one cake: what a poster and a ticket say beside its price.
import { useRef, useState, type KeyboardEvent } from 'react';
import { graphemes } from '../../artwork/canvas';
import type { MenuFields } from '../../data/store';
import type { ShownCake } from '../../domain/types';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { useGrowing } from '../../ui/growing';
import { Sheet } from '../../ui/Sheet';
import { MOST_DESCRIPTION, MOST_WEIGHT, usedRoom } from './fitPoster';
import styles from './MenuDetails.module.css';
import type { MenuText } from './useMenuChange';

const MOST = { weightLabel: MOST_WEIGHT, description: MOST_DESCRIPTION } as const;
const TOO_LONG = {
  weightLabel: `Keep it to ${MOST_WEIGHT} characters, so that the price fits beside it.`,
  description: 'Too long for a poster. It has room for two lines.',
} as const;
type Key = keyof MenuText;

/** Of the room on a poster, in signs. */
const used = (key: Key, text: string) => (key === 'weightLabel' ? graphemes(text.trim()).length : usedRoom(text));

export function MenuDetails({ name, from, start, locked, onType, onSave, onSame, onClose }: {
  name: string;
  /** The cake as it was when she opened this: only what differs from it is her change. */
  from: ShownCake;
  /** What she had typed before and not saved. */
  start?: MenuText;
  /** Why nothing can be changed now. She can only look. */
  locked?: string | false;
  /** With every change, so that a reload loses nothing. Null when it is again what it was. */
  onType: (text: MenuText | null) => void;
  /** What she changed. */
  onSave: (fields: MenuFields) => void;
  /** She pressed Save, and it is what is stored already. */
  onSame: () => void;
  /** `unsaved`: what she had typed and not saved. */
  onClose: (unsaved?: MenuText) => void;
}) {
  const [text, setText] = useState<MenuText>(start ?? { weightLabel: from.weightLabel, description: from.description });
  const [tried, setTried] = useState(false);
  const weight = useRef<HTMLInputElement>(null);
  const description = useRef<HTMLTextAreaElement>(null);
  useGrowing(description, text.description);

  const changedIn = (now: MenuText) => (Object.keys(MOST) as Key[]).filter((key) => now[key].trim() !== from[key].trim());
  const changed = changedIn(text);
  const tooLong = (key: Key) => used(key, text[key]) > MOST[key];
  /** An older text may stay as it is. */
  const wrong = (key: Key) => changed.includes(key) && tooLong(key);
  const set = (fields: Partial<MenuText>) => {
    const next = { ...text, ...fields };
    setText(next);
    onType(changedIn(next).length > 0 ? next : null);
  };

  const submit = () => {
    if (locked) return;
    const first = wrong('weightLabel') ? weight : wrong('description') ? description : null;
    if (first) {
      setTried(true);
      first.current?.focus();
      return;
    }
    if (changed.length > 0) onSave(Object.fromEntries(changed.map((key) => [key, text[key].trim()])));
    else onSame();
    onClose();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    submit();
  };

  const field = (key: Key) => ({
    error: wrong(key) && (tried || used(key, text[key]) > MOST[key] + 10) ? TOO_LONG[key] : undefined,
    // A weight is a few letters: its count would only be noise until there is little left.
    hint: (key === 'description' || used(key, text[key]) > MOST[key] - 10) && (
      <span className={wrong(key) ? styles.over : undefined}>
        {used(key, text[key])} of {MOST[key]}{tooLong(key) && !wrong(key) && '. Posters show only the beginning.'}
      </span>
    ),
  });

  return (
    <Sheet
      title={name} open onClose={() => onClose(changed.length > 0 && !locked ? text : undefined)}
      footer={locked ? <p className={styles.locked}>{locked}</p>
        // The field keeps the focus, so that the keyboard doesn't move the button away.
        : <Button onMouseDown={(event) => event.preventDefault()} onClick={submit}>Save</Button>}
    >
      <div className={styles.form} onKeyDown={onKeyDown}>
        <Field label="Weight" {...field('weightLabel')}>
          {(id, describedBy) => (
            <input
              ref={weight} id={id} type="text" aria-describedby={describedBy} aria-invalid={field('weightLabel').error ? true : undefined}
              data-autofocus={locked ? undefined : true} readOnly={Boolean(locked)}
              placeholder={locked ? undefined : 'Such as 1,2 kg'} autoComplete="off" spellCheck={false} enterKeyHint="next"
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
    </Sheet>
  );
}
