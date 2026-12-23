// A page only the browser tests open, to try the shared parts on their own.
// It is served by a development server and is no part of the app's build.
import '@fontsource/dm-serif-display/400.css';
import '@fontsource-variable/figtree/wght.css';
import { Clock, Ellipsis } from 'lucide-react';
import { StrictMode, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Route, Router, Switch, useLocation } from 'wouter';
import '../../src/ui/tokens.css';
import '../../src/ui/base.css';
import { parseAmount } from '../../src/domain/format';
import { Placeholder } from '../../src/app/Placeholder';
import { Amount } from '../../src/ui/Amount';
import { Button, ButtonLink, IconButton } from '../../src/ui/Button';
import { ActionBar } from '../../src/ui/ActionBar';
import { CakePicture } from '../../src/ui/CakePicture';
import { Card, CardButton, CardLink } from '../../src/ui/Card';
import { Field } from '../../src/ui/Field';
import { CardList, CardRow } from '../../src/ui/CardRow';
import { FilterRow } from '../../src/ui/Chip';
import { CoverPage } from '../../src/ui/CoverPage';
import { useAppLocation, useBack } from '../../src/ui/history';
import { IconTile } from '../../src/ui/IconTile';
import { Nav } from '../../src/ui/Nav';
import { NumberField } from '../../src/ui/NumberField';
import { useOpened } from '../../src/ui/opened';
import { Segments } from '../../src/screens/EditCake/Segments';
import { Switch as OnOff } from '../../src/screens/Menu/Switch';
import { Page } from '../../src/ui/Page';
import { rowMoves, useRows } from '../../src/ui/rows';
import { SearchField } from '../../src/ui/SearchField';
import { Sheet } from '../../src/ui/Sheet';
import { UnitPicker } from '../../src/ui/UnitPicker';
import { ToastProvider, useNewsRead, useToast } from '../../src/ui/Toast';
import { TopLine, useTopLinePlace } from '../../src/ui/TopLine';

const log: string[] = [];
(window as unknown as { log: string[] }).log = log;

const pause = () => new Promise((done) => setTimeout(done, 50));

function Start() {
  const [, navigate] = useLocation();
  return <Page title="Start" main><Button onClick={() => navigate('/parts')}>Go to parts</Button></Page>;
}

const LONG = 'Your change to the price of the three layer raspberry and white chocolate cake '
  + 'is not saved yet. Fofa keeps trying, and keeps it on this phone until then.';

function LongMessage() {
  const toast = useToast();
  return (
    <Button kind="outline" onClick={() => toast({ text: LONG, undo: () => {} })}>Long message</Button>
  );
}

function ToastButtons({ where }: { where: string }) {
  const toast = useToast();
  return (
    <>
      <Button kind="outline" onClick={() => toast({ text: 'Saved' })}>{where} plain</Button>
      <Button kind="outline" onClick={() => toast({ text: 'Cake saved', ahead: true })}>{where} ahead</Button>
      <Button kind="outline" onClick={() => toast({ text: 'Deleted', undo: () => { log.push('undo'); } })}>
        {where} undo
      </Button>
      <Button kind="outline" onClick={() => toast({ text: 'Not saved', tone: 'problem' })}>{where} problem</Button>
    </>
  );
}

function Numbers() {
  const [price, setPrice] = useState<number | null>(149.38271604938272);
  // A screen that keeps its value while the text isn't a number.
  const [kept, setKept] = useState<number | null>(5);
  // A screen whose value comes back half a second later.
  const [slow, setSlow] = useState<number | null>(null);
  // Read as the unit beside it says.
  const [grams, setGrams] = useState<number | null>(null);
  return (
    <>
      <NumberField label="Price" unit="€" big value={price}
        onChange={(value, valid) => { log.push(`${value} ${valid}`); setPrice(value); }} />
      <Button kind="outline" onClick={() => setPrice(65)}>Use 65</Button>
      <Button kind="outline" onClick={() => setPrice(null)}>Clear price</Button>
      <NumberField label="Kept" value={kept}
        onChange={(value, valid) => { if (valid) setKept(value); }} />
      <Button kind="outline" onClick={() => setKept(null)}>Clear kept</Button>
      <NumberField label="Slow" value={slow}
        onChange={(value) => { setTimeout(() => setSlow(value), 500); }} />
      <NumberField label="Grams" unit="g" value={grams} read={(text) => parseAmount(text, 'g')}
        onChange={(value, valid) => { log.push(`${value} ${valid}`); setGrams(value); }} />
    </>
  );
}

const BAKES = ['Lemon cake', 'Tiramisu', 'Pavlova', 'Honey cake'];
const SHAPES = ['All', 'Round ones', 'Square ones', 'Small ones', 'Tall ones'].map((text) => ({ value: text, text }));

/** A list of cards under a header with a search field and filters. */
function Cards() {
  const [query, setQuery] = useState('');
  const [shape, setShape] = useState('All');
  const { open, moves } = useOpened('bakes');
  const [shown, setShown] = useState<readonly string[]>([]);
  return (
    <>
      <Nav />
      <Page title="Cards" pink main wide actions={<ButtonLink href="/done">Add card</ButtonLink>}
        tools={<SearchField label="Find a card" value={query} onChange={setQuery} />}
        edge={<FilterRow label="Show" options={SHAPES} value={shape} onChange={setShape} />}>
        <p>Showing {shape}, “{query}”</p>
        <CardList>
          {BAKES.map((name) => (
            <CardRow key={name} name={name} tint="var(--tint-butter)" picture={<CakePicture cake={{ name, type: 'cake' }} size={88} />}
              href={`/cover/${name}`} onOpen={() => open(name)} moves={moves(name)} note="A note" value="64,89 €"
              side={(
                <input type="checkbox" role="switch" aria-label={`${name} on the menu`} style={{ width: 44, height: 44 }}
                  checked={shown.includes(name)}
                  onChange={() => setShown(shown.includes(name) ? shown.filter((other) => other !== name) : [...shown, name])} />
              )} />
          ))}
          <CardRow name="A panel" tint="var(--tint-lilac)" picture={<CakePicture cake={{ name: '', type: 'dessert' }} size={88} />}
            onClick={() => log.push('panel')} />
        </CardList>
        <CardButton onClick={() => log.push('card button')}><p style={{ padding: 20 }}>A card button</p></CardButton>
        <CardLink href="/edit"><p style={{ padding: 20 }}>Edit something</p></CardLink>
      </Page>
    </>
  );
}

/** A form with its own Save, and Cancel in the place of Back. */
function Edit() {
  const toast = useToast();
  const [amount, setAmount] = useState<number | null>(600);
  const place = useTopLinePlace();
  const [line, setLine] = useState(false);
  return (
    <Page title="Edit" cancel="/cards" pink>
      <Button kind="outline" onClick={() => setLine(true)}>Show the line</Button>
      {line && place && <TopLine place={place} text="Not saved. See why" urgent onClick={() => { log.push('line'); setLine(false); }} />}
      <NumberField label="Amount of flour" hideLabel unit="g" value={amount} onChange={setAmount} />
      {Array.from({ length: 20 }, (_, i) => <p key={i} style={{ padding: 12 }}>Row {i + 1}</p>)}
      <ActionBar bottom>
        <Button full kind="outline" onClick={() => toast({ text: 'Checked' })}>Check</Button>
        <Button full>Save</Button>
      </ActionBar>
    </Page>
  );
}

function Over() {
  return <Page title="Over" pink main edge><Card large>Over the edge</Card></Page>;
}

/** A thing's own page, with a price field whose result must stay in sight. */
function Cover({ name }: { name: string }) {
  const [price, setPrice] = useState<number | null>(64.8864);
  const [wrong, setWrong] = useState(false);
  const result = useRef<HTMLElement>(null);
  return (
    <div className="inset">
    <CoverPage list="bakes" id={name} title={name} subtitle="A cake" back="/cards" tint="var(--tint-butter)"
      picture={<CakePicture cake={{ name, type: 'cake' }} size={262} />}
      actions={<IconButton label="More actions" icon={Ellipsis} />}
      buttons={<><Button full>Edit</Button><Button full kind="outline" onClick={() => log.push('share')}>Share</Button></>}
      lead={<NumberField label="Cover price" format="price" big unit="€" value={price} together={result}
        error={wrong && 'Enter a number.'}
        onChange={(value, valid) => { log.push(`${value} ${valid}`); setPrice(value); setWrong(false); }}
        onBlur={() => setWrong(price === null)} />}
    >
      <Card ref={result} large aria-label="Result">Result: {price}</Card>
      {Array.from({ length: 12 }, (_, i) => (
        <p key={i} style={{ display: 'flex', gap: 12, marginTop: 10 }}><IconTile icon={Clock} tint="lilac" />Row {i + 1}</p>
      ))}
    </CoverPage>
    </div>
  );
}

/** A message that leads on, and what a new screen does with the news of the last one. */
function News() {
  const toast = useToast();
  const read = useNewsRead();
  return (
    <>
      <Button kind="outline" onClick={() => toast({ text: 'Cake saved', next: { text: 'Add another', on: '/parts', run: () => { log.push('next'); } } })}>
        Page next
      </Button>
      <Button kind="outline" onClick={read}>Page news read</Button>
    </>
  );
}

const UNITS = [{ value: 'g', text: 'g' }, { value: 'kg', text: 'kg' }, { value: 'piece', text: 'pieces', short: 'pc' }] as const;

/** A panel with this title, already open. */
function Titled({ title }: { title: string }) {
  const [open, setOpen] = useState(true);
  return (
    <Page title="Titled">
      <Sheet title={title} open={open} onClose={() => setOpen(false)} footer={<Button>Save</Button>}><p>What it is about.</p></Sheet>
    </Page>
  );
}

/** Every state of the fields, on a card as they stand everywhere. */
function Fields() {
  const [text, setText] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [unit, setUnit] = useState<(typeof UNITS)[number]['value'] | null>(null);
  const [wrong, setWrong] = useState<number | null>(null);
  const plain = (label: string, more: object = {}, error?: string) => (
    <Field label={label} error={error}>{(id, describedBy) => <input id={id} type="text" aria-describedby={describedBy} {...more} />}</Field>
  );
  return (
    <Page title="Fields" pink edge>
      <Card large>
        <div style={{ display: 'grid', gap: 18 }}>
          {plain('Empty', { value: text, onChange: (event: { target: { value: string } }) => setText(event.target.value) })}
          {plain('Filled', { defaultValue: 'Cream cheese' })}
          {plain('Read only', { value: 'Pingo Doce', readOnly: true })}
          {plain('Read only and empty', { value: '', readOnly: true })}
          {plain('Wrong text', { defaultValue: '', 'aria-invalid': true }, 'Enter a name.')}
          <Field label="Several lines">{(id) => <textarea id={id} rows={2} defaultValue="Burnt top, creamy centre." />}</Field>
          <NumberField label="Price paid" format="price" unit="€" value={3.19} onChange={() => {}} />
          <NumberField label="Read only number" unit="€" value={12} readOnly onChange={() => {}} />
          <NumberField label="Wrong number" value={wrong} onChange={setWrong} error="Enter a number." />
          <div style={{ position: 'relative' }}>
            <NumberField label="Package" value={amount} onChange={setAmount} />
            <div style={{ position: 'absolute', top: 35, right: 8 }}>
              <UnitPicker label="Unit" options={UNITS} value={unit} onChange={setUnit} ask={amount !== null && unit === null} />
            </div>
          </div>
        </div>
      </Card>
    </Page>
  );
}

/** A field whose value is empty already, put back from outside. */
function Resettable() {
  const [reset, setReset] = useState(0);
  return (
    <>
      <NumberField label="Reset" value={null} resetKey={reset} onChange={() => {}} />
      <Button kind="outline" onClick={() => setReset(reset + 1)}>Reset field</Button>
    </>
  );
}

/** Longer than the screen, as a list of cakes would be. */
function Long({ main, title = main ? 'Main list' : 'Long list' }: { main?: boolean; title?: string }) {
  const [location, navigate] = useLocation();
  const [value, setValue] = useState<number | null>(5);
  const [sheet, setSheet] = useState(false);
  return (
    <>
      <Nav />
      <Page title={title} back={main ? undefined : '/'} main={main} pink
        actions={<Button onClick={() => setSheet(true)}>Add item</Button>}>
        {Array.from({ length: 30 }, (_, i) => (
          <p key={i}><Button kind="quiet" onClick={() => navigate('/done')}>Item {i + 1}</Button></p>
        ))}
        <NumberField label="Last" value={value} onChange={setValue} enterKeyHint="next"
          onEnter={() => log.push('enter')} />
        <label>Notes <textarea style={{ maxWidth: '100%' }} /></label>
        <label><input type="checkbox" /> Gluten free</label>
        <label>Photo <input type="file" style={{ maxWidth: '100%' }} /></label>
        <Button kind="outline" onClick={() => navigate(location)}>Open this page</Button>
        <div style={{ height: 120 }} />
        <Sheet title="Tall" open={sheet} onClose={() => setSheet(false)}>
          {Array.from({ length: 6 }, (_, i) => (
            <NumberField key={i} label={`Field ${i + 1}`} value={i} onChange={() => {}} />
          ))}
          <LongMessage />
          <Button kind="outline" onClick={() => navigate(location)}>Open this page from here</Button>
        </Sheet>
      </Page>
    </>
  );
}

function Extras() {
  const [amount, setAmount] = useState(9.99);
  const [busy, setBusy] = useState(false);
  return (
    <Page title="Extras" back="/">
      <p style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>You keep</span>
        <Amount value={amount} />
      </p>
      <Button kind="outline" onClick={() => setAmount(1234.5)}>Raise</Button>
      <Button kind="outline" onClick={() => setAmount(2)}>Lower</Button>
      <Button busy={busy && 'Saving…'} onClick={() => { log.push('save'); setBusy(true); }}>Save</Button>
      <Button kind="danger" onClick={() => setBusy(false)}>Finish</Button>
      <Button kind="quiet">Quiet one</Button>
      <Button>Primary one</Button>
    </Page>
  );
}

/** A list that she changes, or another device does. */
function Rows() {
  const [names, setNames] = useState(['Almonds', 'Bread', 'Cream', 'Dates', 'Eggs']);
  const list = useRows<HTMLUListElement>(names);
  const remove = (name: string) => setNames((now) => now.filter((other) => other !== name));
  return (
    <Page title="Rows" pink edge>
      <ul ref={list} style={{ position: 'relative', listStyle: 'none', margin: 0, padding: 0 }}>
        {names.map((name) => <li key={name} style={{ height: 60 }}>{name}</li>)}
      </ul>
      <Button kind="outline" onClick={() => { rowMoves('Bread'); remove('Bread'); }}>She deletes Bread</Button>
      <Button kind="outline" onClick={() => rowMoves('Bread')}>She changes Bread</Button>
      <Button kind="outline" onClick={() => remove('Bread')}>Bread goes elsewhere</Button>
      <Button kind="outline" onClick={() => remove('Cream')}>Cream goes elsewhere</Button>
    </Page>
  );
}

/** Controls whose thumb moves. */
function Controls() {
  const [on, setOn] = useState(false);
  const [type, setType] = useState('Cheesecake');
  const [charge, setCharge] = useState<number | null>(50);
  const types = ['Cheesecake', 'Cake', 'Dessert'].map((text) => ({ value: text, text }));
  return (
    <Page title="Controls" pink edge>
      <Card large>
        <Segments label="Type" options={types} value={type} onChange={setType} />
        <OnOff label="On the menu" on={on} onChange={(next) => { log.push(`${next}`); setOn(next); }} />
        <OnOff label="Refused" on={false} onChange={() => { log.push('refused'); }} />
        <OnOff label="Locked" on={false} disabled onChange={() => { log.push('locked'); }} />
        <NumberField label="Charge" value={charge} onChange={setCharge} />
        {/* As the suggested prices: a tap leaves the focus in the field. */}
        <Button kind="outline" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()}
          onClick={() => setCharge(80)}>Charge 80</Button>
        <p>You keep <Amount value={(charge ?? 0) - 40} /></p>
      </Card>
    </Page>
  );
}

function Parts() {
  const [, navigate] = useLocation();
  const back = useBack('/');
  const [sheet, setSheet] = useState<'one' | 'two' | null>(null);
  const [child, setChild] = useState(false);
  const close = () => setSheet(null);
  return (
    <Page title="Parts" back="/" pink actions={<IconButton label="More actions" icon={Ellipsis} />}>
      <Button onClick={() => setSheet('one')}>Open sheet</Button>
      <Numbers />
      <ToastButtons where="Page" />
      <News />
      <Resettable />
      <Sheet title="First" open={sheet === 'one'} onClose={close}>
        <Button onClick={() => setSheet('two')}>Next sheet</Button>
        <Button onClick={() => setChild(true)}>Child sheet</Button>
        <Button onClick={() => navigate('/done')}>Leave</Button>
        <Button onClick={() => { close(); navigate('/done'); }}>Close and leave</Button>
        <Button onClick={back}>Back with the sheet open</Button>
        <Button onClick={() => { close(); back(); }}>Close and go back</Button>
        <Button onClick={async () => { close(); await pause(); back(); }}>Close, wait, go back</Button>
        <ToastButtons where="Sheet" />
        <Sheet title="Child" open={child} onClose={() => setChild(false)}>
          <Button onClick={() => { setChild(false); close(); }}>Close both</Button>
          <Button onClick={() => navigate('/done')}>Leave from child</Button>
        </Sheet>
      </Sheet>
      <Sheet title="Second" open={sheet === 'two'} onClose={close}>
        <label>Note <input data-autofocus /></label>
      </Sheet>
    </Page>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router hook={useAppLocation}>
      <ToastProvider>
        {/* Room for the navigation, as in the app. */}
        <style>{'.inset { padding-bottom: var(--nav-height) } @media (min-width: 1024px) { .inset { padding: 0 0 0 var(--side) } }'}</style>
        <Switch>
          <Route path="/parts" component={Parts} />
          <Route path="/long"><Long /></Route>
          <Route path="/main"><Long main /></Route>
          <Route path="/pantry"><Long main title="Pantry list" /></Route>
          <Route path="/menu"><Long main title="Menu list" /></Route>
          <Route path="/extras" component={Extras} />
          <Route path="/fields" component={Fields} />
          <Route path="/controls" component={Controls} />
          <Route path="/rows" component={Rows} />
          <Route path="/waiting"><Placeholder known at="/" /></Route>
          <Route path="/waiting/cake"><Placeholder known at="/cakes/1" /></Route>
          <Route path="/waiting/unknown"><Placeholder known={false} at="/" /></Route>
          <Route path="/titled/:title">{({ title }) => <Titled title={decodeURIComponent(title!)} />}</Route>
          <Route path="/cards"><div className="inset"><Cards /></div></Route>
          <Route path="/over" component={Over} />
          <Route path="/edit"><div className="inset"><Edit /></div></Route>
          <Route path="/cover/:name">{({ name }) => <Cover name={decodeURIComponent(name!)} />}</Route>
          <Route path="/done"><Page title="Done" back="/">All done</Page></Route>
          <Route component={Start} />
        </Switch>
      </ToastProvider>
    </Router>
  </StrictMode>,
);
