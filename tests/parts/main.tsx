// A page only the browser tests open, to try the shared parts on their own.
// It is served by a development server and is no part of the app's build.
import '@fontsource/dm-serif-display/400.css';
import '@fontsource-variable/figtree/wght.css';
import { Ellipsis } from 'lucide-react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Route, Router, Switch, useLocation } from 'wouter';
import '../../src/ui/tokens.css';
import '../../src/ui/base.css';
import { Button, IconButton } from '../../src/ui/Button';
import { useAppLocation, useBack } from '../../src/ui/history';
import { NumberField } from '../../src/ui/NumberField';
import { Page } from '../../src/ui/Page';
import { Sheet } from '../../src/ui/Sheet';
import { ToastProvider, useToast } from '../../src/ui/Toast';

const log: string[] = [];
(window as unknown as { log: string[] }).log = log;

const pause = () => new Promise((done) => setTimeout(done, 50));

function Start() {
  const [, navigate] = useLocation();
  return <Page title="Start" main><Button onClick={() => navigate('/parts')}>Go to parts</Button></Page>;
}

function ToastButtons({ where }: { where: string }) {
  const toast = useToast();
  return (
    <>
      <Button kind="outline" onClick={() => toast({ text: 'Saved' })}>{where} plain</Button>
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
    </>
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
        <Switch>
          <Route path="/parts" component={Parts} />
          <Route path="/done"><Page title="Done" back="/">All done</Page></Route>
          <Route component={Start} />
        </Switch>
      </ToastProvider>
    </Router>
  </StrictMode>,
);
