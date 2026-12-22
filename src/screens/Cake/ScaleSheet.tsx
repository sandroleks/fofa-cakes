// The recipe for another tin, or more or less of everything. She sees every amount, the cost and
// the price before she decides, worked out from just the amounts that will be saved.
import { useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useSave, useWorkspace, type SaveOutcome } from '../../data/store';
import { amountText, eur, numberText } from '../../domain/format';
import { together } from '../../domain/package';
import { duplicateCake } from '../../domain/recipe';
import type { Cake, ShownCake } from '../../domain/types';
import { Amount } from '../../ui/Amount';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { navigate } from '../../ui/history';
import { IngredientTile } from '../../ui/IngredientTile';
import { NumberField } from '../../ui/NumberField';
import { Sheet } from '../../ui/Sheet';
import { About, useToast } from '../../ui/Toast';
import { useTyping } from '../../ui/typing';
import { showDraft } from '../EditCake/opening';
import { useUnfinished } from '../EditCake/useDraft';
import { COMMON_TIMES, commonSizes, nameFor, scaledCake, sizeText, type Scale } from './scaling';
import styles from './ScaleSheet.module.css';

const arrived = ({ kind }: SaveOutcome) => kind === 'saved' || kind === 'waiting';

/** On the cake's own page a message needs no name. */
function Saved({ cake }: { cake: Cake }) {
  const [location] = useLocation();
  return location === `/cakes/${cake.id}` ? 'Saved as a new cake' : <About name={cake.name}> saved</About>;
}
function Scaled({ cake, to }: { cake: Cake; to: Scale }) {
  const [location] = useLocation();
  const what = 'tin' in to ? `to ${sizeText(to)}` : sizeText(to);
  return location === `/cakes/${cake.id}` ? `Scaled ${what}` : <About name={cake.name}> scaled {what}</About>;
}

export function ScaleSheet({ cake, onClose }: { cake: ShownCake; onClose: () => void }) {
  const { cakes, ingredient, costOf } = useWorkspace();
  const save = useSave();
  const toast = useToast();
  const typing = useTyping();
  const unfinished = useUnfinished();
  const field = useRef<HTMLInputElement>(null);
  const [number, setNumber] = useState<number | null>(null);
  /** She has tried to go on without a size. */
  const [tried, setTried] = useState(false);

  const { tinCm } = cake;
  const to: Scale = tinCm === null ? { times: number } : { tin: number };
  const scaled = scaledCake(cake, to);
  const now = costOf(cake);
  const next = scaled && costOf({ ...scaled, myPrice: null });
  const known = now.problems.length === 0;

  const newName = nameFor(cake, to, cakes.map(({ name }) => name));
  const sizeAt = newName.lastIndexOf(' (');

  const same = number !== null && number === (tinCm ?? 1);
  const wrong = same
    ? tinCm === null ? 'That’s what it is now. Enter another number.' : `It’s ${numberText(tinCm)} cm already. Enter another size.`
    : tinCm === null ? 'Enter a number, like 1,5.' : 'Enter a tin size, like 22.';
  const options = tinCm === null
    ? COMMON_TIMES.map((value) => ({ value, text: `× ${numberText(value)}` }))
    : commonSizes(tinCm).map((value) => ({ value, text: `${value} cm` }));

  const orSay = (go: (scaledNow: ShownCake) => void) => () => {
    if (scaled) {
      go(scaled);
      return;
    }
    setTried(true);
    field.current?.focus();
  };

  const saveNew = orSay((result) => {
    const made: Cake = {
      ...duplicateCake(result, crypto.randomUUID(), []),
      name: newName,
      // Both were chosen for the other size.
      myPrice: null, weightLabel: '',
    };
    void save.cake(made).then((outcome) => {
      if (outcome.kind === 'saved') toast({ text: <Saved cake={made} /> });
    });
    // The panel closes along with it.
    navigate(`/cakes/${made.id}`);
  });

  const change = orSay(async (result) => {
    onClose();
    const outcome = await save.cake(result);
    if (!arrived(outcome)) return; // the app says so
    const { cake: saved } = outcome as { cake: ShownCake };
    toast({
      text: <Scaled cake={cake} to={to} />,
      about: cake.id,
      // From the cake as it was saved: what another device has changed since is never written over.
      undo: () => void save.cake({ ...saved, lines: cake.lines, tinCm }),
    });
  });

  return (
    <Sheet title="Scale this cake" open onClose={onClose}>
      <div className={styles.size}>
        <NumberField
          ref={field}
          label={tinCm === null ? 'Multiply every amount by' : 'New tin size'}
          unit={tinCm === null ? undefined : 'cm'}
          hint={tinCm !== null && !(tried && !scaled) && `Now ${numberText(tinCm)} cm`}
          value={number}
          enterKeyHint="done"
          maxLength={6}
          error={tried && !scaled && wrong}
          onChange={setNumber}
          onEnter={() => field.current?.blur()}
        />
        <div role="group" aria-label={tinCm === null ? 'Common choices' : 'Common sizes'} className={styles.chips}>
          {options.map(({ value, text }) => (
            <Chip key={value} selected={number === value} onClick={() => setNumber(value)}>{text}</Chip>
          ))}
        </div>
      </div>

      {known ? (
        <dl className={styles.result}>
          <div>
            <dt>Cost</dt>
            <dd>{next && <span className={styles.before}>{eur(now.total)} → </span>}<Amount value={(next ?? now).total} /></dd>
          </div>
          <div className={styles.price}>
            <dt>Suggested price</dt>
            <dd><Amount value={(next ?? now).suggestedPrice} /></dd>
          </div>
        </dl>
      ) : <p className={styles.note}>This recipe isn’t complete yet, so there is no price.</p>}
      <div className={styles.note}>
        <p>Your time and the box stay the same.</p>
        {cake.myPrice !== null && (
          <p>Your own price, {eur(cake.myPrice)}, stays with this cake. A new cake starts with the suggested price.</p>
        )}
      </div>

      <ul className={styles.amounts} aria-label="Amounts">
        {cake.lines.map((line, index) => {
          const name = (line.ingredientId !== null && ingredient(line.ingredientId)?.name) || 'Unknown ingredient';
          const after = scaled?.lines[index];
          return (
            <li key={index}>
              <IngredientTile ingredient={{ name }} />
              <span className={styles.name}>{together(name)}</span>{' '}
              <span className={styles.amount}>
                {after && line.amount !== null && <span className={styles.before}>{amountText(line.amount, line.unit)} → </span>}
                <strong>{amountText((after ?? line).amount, line.unit)}</strong>
              </span>
            </li>
          );
        })}
      </ul>

      <div className={styles.actions} data-typing={typing || undefined}>
        {/* Its place is kept, so that nothing moves when the name comes. */}
        <p className={styles.newName}>
          {scaled ? <>New cake: <b className={styles.bare}>{newName.slice(0, sizeAt)}</b><b>{newName.slice(sizeAt)}</b></> : 'Choose a size first.'}
        </p>
        <Button full onClick={saveNew}>Save as a new cake</Button>
        {unfinished.has(cake.id) ? (
          <div className={styles.unfinished}>
            <p>You have unsaved changes to this recipe. Finish them before you change this cake.</p>
            <Button
              kind="outline" full
              onClick={() => {
                showDraft(cake.id);
                navigate(`/cakes/${cake.id}/edit`);
              }}
            >
              Finish the recipe
            </Button>
          </div>
        ) : <Button kind="outline" full disabled={!unfinished.ready} onClick={change}>Change this cake</Button>}
      </div>
    </Sheet>
  );
}
