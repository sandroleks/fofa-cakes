// The recipe for another tin, or more or less of everything. She sees every amount, the cost and
// the price before she decides, worked out from just the amounts that will be saved.
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { withLimit } from '../../data/limit';
import { useSave, useWorkspace, type SaveOutcome, type SaveProblem } from '../../data/store';
import { amountText, eur, numberText } from '../../domain/format';
import { together } from '../../domain/package';
import { duplicateCake } from '../../domain/recipe';
import type { Cake, ShownCake } from '../../domain/types';
import { Amount } from '../../ui/Amount';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { navigate, useBack } from '../../ui/history';
import { NumberField } from '../../ui/NumberField';
import { Sheet } from '../../ui/Sheet';
import { About, useToast } from '../../ui/Toast';
import { useTyping } from '../../ui/typing';
import { showDraft } from '../EditCake/opening';
import { useUnfinished } from '../EditCake/useDraft';
import { COMMON_TIMES, commonSizes, inRange, nameFor, scaledCake, sizeText, TIMES_RANGE, TIN_RANGE, type Scale } from './scaling';
import styles from './ScaleSheet.module.css';

/** She doesn't wait longer than this for an answer, in ms. The new cake is kept until there is one. */
const PATIENCE = 5000;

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
  const back = useBack(`/cakes/${cake.id}`);
  const field = useRef<HTMLInputElement>(null);
  const [number, setNumber] = useState<number | null>(null);
  /** She has left the field with something in it, or tried to go on. */
  const [tried, setTried] = useState(false);
  /** The name of the new cake that is on its way. */
  const [saving, setSaving] = useState<string | null>(null);
  /** The new cake that couldn't be saved. She is still here, and can try again. */
  const [failed, setFailed] = useState<{ name: string; problem: SaveProblem } | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const { tinCm } = cake;
  const to: Scale = tinCm === null ? { times: number } : { tin: number };
  const scaled = scaledCake(cake, to);
  const now = costOf(cake);
  const next = scaled && costOf({ ...scaled, myPrice: null });
  const known = now.problems.length === 0;
  // On its way it is in her list already, and must not count as another one.
  const newName = saving ?? nameFor(cake, to, cakes.map(({ name }) => name));
  const sizeAt = newName.lastIndexOf(' (');

  const [least, most] = (tinCm === null ? TIMES_RANGE : TIN_RANGE).map(numberText);
  const wrong = !inRange(to)
    ? tinCm === null ? `Enter a number from ${least} to ${most}.` : `Enter a size from ${least} to ${most} cm.`
    : tinCm === null ? 'That’s what it is now. Enter another number.' : `It’s ${numberText(tinCm)} cm already. Enter another size.`;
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

  /** The one that failed is dealt with: nobody has to tell her about it again. */
  const settleFailed = () => {
    const mine = failed?.problem.mine;
    if (mine) void save.giveUp(mine);
    setFailed(null);
  };
  const close = () => {
    settleFailed();
    onClose();
  };

  const saveNew = orSay(async (result) => {
    if (saving) return;
    settleFailed();
    const made: Cake = {
      ...duplicateCake(result, crypto.randomUUID(), []),
      name: newName,
      // Both were chosen for the other size.
      myPrice: null, weightLabel: '',
    };
    setSaving(made.name);
    // She goes on to the new cake only when there is one, or when it is kept until there is.
    const saved = save.cake(made, { onProblem: (problem) => setFailed({ name: made.name, problem }) });
    const outcome = await withLimit(saved, null, PATIENCE);
    setSaving(null);
    if (outcome && !arrived(outcome)) return;
    // The panel closes along with it.
    if (here.current) navigate(`/cakes/${made.id}`);
    const { kind } = outcome ?? await saved;
    if (kind === 'saved') toast({ text: <Saved cake={made} /> });
    // Refused after all. The app says so, and she isn't left on the page of a cake that isn't there.
    else if (kind !== 'waiting' && window.location.pathname === `/cakes/${made.id}`) back();
  });

  const change = orSay(async (result) => {
    close();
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
    <Sheet title="Scale this cake" open onClose={close}>
      <div className={styles.size}>
        <NumberField
          ref={field}
          label={tinCm === null ? 'Multiply every amount by' : (
            <>New tin size <span className={styles.now}>now {numberText(tinCm)} cm</span></>
          )}
          unit={tinCm === null ? undefined : 'cm'}
          value={number}
          enterKeyHint="done"
          maxLength={6}
          error={tried && !scaled && wrong}
          onChange={(value, valid) => {
            setNumber(value);
            // An empty field is no mistake until she goes on.
            setTried(tried && !(valid && value === null));
          }}
          onBlur={({ target }) => { if (target.value.trim() !== '') setTried(true); }}
          onEnter={() => field.current?.blur()}
        />
        <div role="group" aria-label={tinCm === null ? 'Common choices' : 'Common sizes'} className={styles.chips}>
          {options.map(({ value, text }) => (
            <Chip key={value} selected={number === value} onClick={() => setNumber(value)}>{text}</Chip>
          ))}
        </div>
      </div>

      <div>
        {known ? (
          <>
            <p className={next ? `${styles.price} ${styles.answer}` : styles.price}>
              <span>Suggested price</span>
              <span data-suggested><Amount value={(next ?? now).suggestedPrice} /></span>
            </p>
            <p className={styles.note}>It costs you {next && `${eur(now.total)} → `}{eur((next ?? now).total)}</p>
          </>
        ) : <p className={styles.note}>This recipe isn’t complete yet, so there is no price.</p>}
        {cake.myPrice !== null && (
          <p className={styles.note}>Your own price, {eur(cake.myPrice)}, stays with this cake. A new cake starts with the suggested price.</p>
        )}
      </div>

      <ul className={styles.amounts} aria-label="Amounts">
        {cake.lines.map((line, index) => {
          const name = (line.ingredientId !== null && ingredient(line.ingredientId)?.name) || 'Unknown ingredient';
          const after = scaled?.lines[index];
          return (
            <li key={index}>
              <span className={styles.name}>{together(name)}</span>{' '}
              <span className={styles.amount}>
                {after && line.amount !== null && <span className={styles.before}>{amountText(line.amount, line.unit)} → </span>}
                <strong>{amountText((after ?? line).amount, line.unit)}</strong>
              </span>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>Your time and the box stay the same.</p>

      <div className={styles.actions} data-actions data-typing={typing || undefined}>
        {unfinished.has(cake.id) && <p>You have unsaved changes to this recipe. Finish them before you change this cake.</p>}
        <div aria-live="assertive">
          {failed && <p role="alert" className={styles.failed}>Couldn’t save {failed.name}. Nothing was changed.</p>}
        </div>
        {/* Its place is kept, so that nothing moves when the name comes. Small phones need the room. */}
        {!failed && (
          <p className={styles.newName}>
            {scaled && <>New cake: <b className={styles.bare}>{newName.slice(0, sizeAt)}</b><b>{newName.slice(sizeAt)}</b></>}
          </p>
        )}
        {unfinished.has(cake.id) ? (
          <Button
            kind="quiet"
            onClick={() => {
              showDraft(cake.id);
              navigate(`/cakes/${cake.id}/edit`);
            }}
          >
            Finish the recipe
          </Button>
        ) : <Button kind="quiet" disabled={!unfinished.ready || saving !== null} onClick={change}>Change this cake</Button>}
        <Button busy={saving !== null && 'Saving…'} onClick={saveNew}>{failed ? 'Try again' : 'Save as a new cake'}</Button>
      </div>
    </Sheet>
  );
}
