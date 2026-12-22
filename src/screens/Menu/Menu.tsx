// What she sells now: a switch for each cake, the text beside its price, and the posters.
import { Image, Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { drawPoster, fileName, packSlides, type PosterItem } from '../../artwork/poster';
import { useAccount, useConnection, useWorkspace } from '../../data/store';
import { eur } from '../../domain/format';
import { searchByName } from '../../domain/search';
import type { ShownCake } from '../../domain/types';
import { cakeTint } from '../../drawings/choose';
import { Button, ButtonLink } from '../../ui/Button';
import { CakePicture } from '../../ui/CakePicture';
import { Card } from '../../ui/Card';
import { CardList, CardRow } from '../../ui/CardRow';
import { Name } from '../../ui/Name';
import { Page } from '../../ui/Page';
import { PictureSheet } from '../../ui/PictureSheet';
import { SearchField } from '../../ui/SearchField';
import { Sheet } from '../../ui/Sheet';
import { useNewsRead, useToast } from '../../ui/Toast';
import { useKeptText } from '../../ui/useKeptText';
import { today } from './day';
import { fitPoster } from './fitPoster';
import { dropTyped, keepTyped, typedBefore } from './typed';
import styles from './Menu.module.css';
import { MenuDetails } from './MenuDetails';
import { PosterPicture } from './PosterPicture';
import { Switch } from './Switch';
import { useMenuChange, type Clash, type MenuFields, type MenuText } from './useMenuChange';

/** With more cakes than this the list can be searched. */
const FEW = 8;
const FINISH = 'Finish the recipe first.';

export function Menu() {
  const { cakes, costOf } = useWorkspace();
  const { account, canSave } = useAccount();
  const { notice } = useConnection();
  const toast = useToast();
  const { change, clash, answer, refused } = useMenuChange();
  const [query, setQuery] = useKeptText('find');
  /** The cake whose text is open. `text`: what she had typed before. */
  const [open, setOpen] = useState<{ id: string; text?: MenuText; looking: boolean } | null>(() => {
    const typed = typedBefore(account.id);
    return typed && { ...typed, looking: false };
  });
  /** The day she asked for the posters, while they are open. */
  const [day, setDay] = useState<string | null>(null);
  /** The cakes whose text had to be cut for them. */
  const [shortened, setShortened] = useState<string[]>([]);
  const newsRead = useNewsRead();
  const [, navigate] = useLocation();
  /** Nothing was on the menu when she came. Decided once: a card that comes or goes would move the switches under her finger. */
  const [began, setBegan] = useState<boolean | null>(null);
  if (began === null && cakes.length > 0) setBegan(cakes.every(({ onMenu }) => !onMenu));
  // For Undo, which comes later than what it was made from.
  const latest = useRef(cakes);
  useLayoutEffect(() => { latest.current = cakes; });

  /** While the app is starting there is no notice yet, and what she does is taken. */
  const offline = !canSave && notice !== null;
  /** Nothing is sold for 0,00 €. */
  const hasPrice = (cake: ShownCake) => costOf(cake).problems.length === 0 && costOf(cake).price > 0;
  const chosen = cakes.filter(({ onMenu }) => onMenu);
  const priced = chosen.filter(hasPrice);
  const items = priced.map((cake): PosterItem => ({
    id: cake.id, name: cake.name, type: cake.type, weightLabel: cake.weightLabel,
    price: eur(costOf(cake).price), description: cake.description,
  }));
  // They follow the cakes, also while she looks at them: she never sends an old price.
  if (day !== null && items.length === 0) setDay(null);
  const unpriced = chosen.filter((cake) => !hasPrice(cake)).map(({ name }) => name);
  const count = items.length === 0 ? 0 : packSlides(items).length;

  const searching = cakes.length > FEW;
  const text = searching ? query.trim() : '';
  const found = text === '' ? cakes : searchByName(cakes, text);
  const search = searching && <SearchField label="Find a cake" value={query} onChange={setQuery} />;
  const opened = open ? cakes.find(({ id }) => id === open.id) : undefined;

  const finish = ({ id }: ShownCake) => toast({
    text: FINISH, ahead: true, next: { text: 'Edit recipe', on: '', run: () => navigate(`/cakes/${id}/edit`) },
  });
  const make = () => {
    if (chosen.length === 0) toast({ text: 'Choose at least one cake.', ahead: true });
    else if (items.length === 0) finish(chosen[0]!);
    else setDay(today());
  };
  const flip = (cake: ShownCake, on: boolean) => {
    // "Choose at least one cake" would contradict her now.
    if (on && chosen.length === 0) newsRead();
    if (on && !hasPrice(cake)) finish(cake);
    else void change(cake.id, { onMenu: on });
  };
  const show = (id: string, typed?: MenuText) => {
    const last = refused.get(id);
    const text = typed ?? (last && { weightLabel: last.weightLabel, description: last.description });
    if (text) keepTyped(account.id, id, text);
    setOpen({ id, text, looking: offline });
  };
  const save = async ({ id, name }: ShownCake, fields: MenuFields, seen: MenuText) => {
    const arrived = await change(id, fields, seen);
    if (!arrived) return;
    const before = Object.fromEntries(Object.keys(fields).map((key) => [key, seen[key as keyof MenuText]]));
    toast({
      text: arrived === 'saved' ? `${name} saved` : 'Kept on this phone', about: id,
      undo: () => void change(id, before, { ...seen, ...fields }),
    });
  };
  const close = (cake: ShownCake, unsaved?: MenuText) => {
    setOpen(null);
    dropTyped();
    if (unsaved) toast({ text: `Your change to ${cake.name} wasn’t saved`, undo: () => show(cake.id, unsaved) });
  };

  if (cakes.length === 0) return <Page title="Menu" pink main wide edge><Empty /></Page>;
  return (
    <Page
      title="Menu" pink main wide
      actions={<Button icon={Image} className={styles.make} onClick={make}>{count === 0 ? 'Make posters' : `Make ${count} ${count === 1 ? 'poster' : 'posters'}`}</Button>}
      tools={<p className={styles.count}>{chosen.length} of {cakes.length} {cakes.length === 1 ? 'cake' : 'cakes'} on the menu</p>}
      edge={search ? <div className={styles.search}>{search}</div> : true}
    >
      {began && <FirstStep chosen={chosen.length} />}
      <div className={styles.cards}>
        <CardList>
          {found.map((cake) => (
            <Row
              key={cake.id} cake={cake} query={text} price={hasPrice(cake) ? eur(costOf(cake).price) : null}
              unsaved={refused.has(cake.id)}
              // What she has begun without a connection she can take back.
              locked={offline && cake.after === undefined}
              onOpen={() => show(cake.id)} onFlip={(on) => flip(cake, on)}
            />
          ))}
        </CardList>
      </div>
      <div role="status">
        {found.length === 0 && (
          <div className={styles.none}>
            <CakePicture cake={{ name: '', type: 'cake' }} size={132} />
            <p>No cake matches “{text}”.</p>
            <Button kind="outline" onClick={() => setQuery('')}>Show all</Button>
          </div>
        )}
      </div>

      {open && opened && (
        <MenuDetails
          key={open.id} cake={opened} start={open.text}
          locked={open.looking && offline && 'You’re offline. You can look, and change it later.'}
          onType={(typed) => keepTyped(account.id, opened.id, typed)}
          onSave={(fields, seen) => void save(opened, fields, seen)}
          onClose={(unsaved) => close(opened, unsaved)}
        />
      )}
      <PictureSheet
        title={count === 1 ? 'Poster' : 'Posters'} open={day !== null} onClose={() => setDay(null)} of={JSON.stringify(items)}
        draw={async () => {
          const fitted = await fitPoster(items);
          setShortened(fitted.shortened);
          return drawPoster(fitted.items);
        }}
        name={(index, all) => fileName('menu', day!, all > 1 ? index + 1 : undefined)}
        describe={(index, all) => (all > 1 ? `Menu poster ${index + 1} of ${all}` : 'Menu poster')}
        note={(unpriced.length > 0 || shortened.length > 0) && (
          <>
            {unpriced.length > 0 && `${listed.format(unpriced)} ${unpriced.length === 1 ? 'isn’t' : 'aren’t'} on it. ${FINISH} `}
            {shortened.length > 0 && `The text of ${listed.format(shortened)} is shortened to fit.`}
          </>
        )}
      />
      {/* Not over what she is typing. */}
      <Question clash={open ? null : clash} onAnswer={answer} />
    </Page>
  );
}

const listed = new Intl.ListFormat('en-GB', { type: 'conjunction' });

function Row({ cake, query, price, unsaved, locked, onOpen, onFlip }: {
  cake: ShownCake;
  query: string;
  /** Null while it can't be worked out. */
  price: string | null;
  /** The database refused her text. It is in the form. */
  unsaved: boolean;
  locked: boolean;
  onOpen: () => void;
  onFlip: (on: boolean) => void;
}) {
  const { name, onMenu, weightLabel } = cake;
  return (
    <CardRow
      name={name}
      shownName={<Name name={name} query={query} />}
      tint={onMenu ? cakeTint(cake) : 'var(--pale)'}
      picture={<span className={onMenu ? styles.picture : `${styles.picture} ${styles.faded}`}><CakePicture cake={cake} size={88} /></span>}
      note={price === null
        ? <span className={styles.missing}>{FINISH}</span>
        : <span className={styles.price}>{price}</span>}
      footer={<>{weightLabel && <span className={styles.weight}>{weightLabel}</span>}{unsaved && <span className={styles.unsaved}>Text not saved</span>}</>}
      onClick={onOpen}
      side={<Switch label={`${name} on the menu`} on={onMenu} disabled={locked} onChange={onFlip} />}
    />
  );
}

/** Nothing was on the menu when she came. Both texts share one place, so nothing moves when she begins. */
function FirstStep({ chosen }: { chosen: number }) {
  return (
    <Card className={styles.first}>
      <PosterPicture className={styles.poster} />
      <div className={styles.steps}>
        <div data-now={chosen === 0 || undefined} aria-hidden={chosen > 0}>
          <h2>Your menu is empty</h2>
          <p>Switch on the cakes you sell now.</p>
        </div>
        <div data-now={chosen > 0 || undefined} aria-hidden={chosen === 0}>
          <h2>Ready for a poster</h2>
          <p>Make it now, or switch on more cakes.</p>
        </div>
      </div>
    </Card>
  );
}

function Empty() {
  return (
    <Card large className={styles.empty}>
      <div className={styles.stage} aria-hidden="true">
        <PosterPicture />
        <CakePicture cake={{ name: '', type: 'cake' }} size={150} />
      </div>
      <h2>No cakes yet</h2>
      <p>Add your first cake. Then choose here what goes on your posters.</p>
      <ButtonLink href="/cakes/new" icon={Plus} full>Add cake</ButtonLink>
    </Card>
  );
}

/** The same text was changed on two devices. Closing it without an answer keeps the other one. */
function Question({ clash, onAnswer }: { clash: Clash | null; onAnswer: (mine: boolean) => void }) {
  const told = (from: MenuText) => clash!.both.map((key) => from[key as keyof MenuText] || 'no text').join(', ');
  return (
    <Sheet title="Which one is right?" open={clash !== null} onClose={() => onAnswer(false)}>
      {clash && (
        <>
          <p>{clash.theirs.name} was also changed on another device.</p>
          <div className={styles.answers}>
            <Button full onClick={() => onAnswer(true)}>{`Mine: ${told({ ...clash.theirs, ...clash.fields })}`}</Button>
            <Button full kind="outline" onClick={() => onAnswer(false)}>{`Other device: ${told(clash.theirs)}`}</Button>
          </div>
        </>
      )}
    </Sheet>
  );
}
