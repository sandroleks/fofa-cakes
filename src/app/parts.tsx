// The screens that aren't needed for the list of cakes. Each is a file of its own, so that the list
// is there sooner. The rest is loaded quietly afterwards; until then a screen shows its header, so
// that nothing is ever empty.
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { useWorkspace } from '../data/store';
import { Button } from '../ui/Button';
import { Page, type PageProps } from '../ui/Page';
import styles from './App.module.css';

interface Part<Props> {
  (props: Props): ReactNode;
  load(): Promise<unknown>;
}

/** `useHeader`: as the screen itself has it. Without one the part shows nothing until it is there. */
function part<Props extends object>(load: () => Promise<ComponentType<Props>>, useHeader?: (props: Props) => PageProps): Part<Props> {
  let Screen: ComponentType<Props> | undefined;
  let coming: Promise<unknown> | undefined;
  const get = () => coming ??= load().then((loaded) => { Screen = loaded; }).catch((error: unknown) => {
    coming = undefined;
    throw error;
  });
  function Here(props: Props) {
    const [state, setState] = useState<'coming' | 'slow' | 'there' | 'failed'>('coming');
    useEffect(() => {
      if (Screen) return;
      let left = false;
      get().then(() => { if (!left) setState('there'); }, () => { if (!left) setState('failed'); });
      const slow = window.setTimeout(() => setState((now) => (now === 'coming' ? 'slow' : now)), 1000);
      return () => {
        left = true;
        window.clearTimeout(slow);
      };
    }, []);
    // Not `lazy`: that shows the header for a moment also when the screen is there already.
    if (Screen) return <Screen {...props} />;
    return useHeader ? <Header use={useHeader} of={props}>{state === 'failed' ? <Failed /> : state === 'slow' && <p>Loading…</p>}</Header> : null;
  }
  return Object.assign(Here, { load: get });
}

function Header<Props>({ use: useHeader, of, children }: { use: (props: Props) => PageProps; of: Props; children: ReactNode }) {
  const header = useHeader(of);
  // Words don't lie over the header's edge, as a card does.
  return <Page {...header} edge={children ? undefined : header.edge} pink>{children}</Page>;
}

function Failed() {
  const [trying, setTrying] = useState(false);
  const tryAgain = async () => {
    setTrying(true);
    // A browser doesn't ask twice for the same file: the page has to be loaded again, and the file with it.
    if (window.startFresh) await window.startFresh(true);
    else window.location.reload();
    setTrying(false);
  };
  return (
    <div role="alert" className={styles.notice}>
      <p className={styles.problem}>Couldn’t open this page. Check your connection and try again.</p>
      <Button kind="outline" busy={trying && 'Trying…'} onClick={tryAgain}>Try again</Button>
    </div>
  );
}

declare global {
  interface Window {
    /** Loads the app from the network (index.html), with `all` also its screens. False: there is no connection. */
    startFresh?: (all?: boolean) => Promise<boolean>;
  }
}

/**
 * The styles that name the fonts of posters and tickets come with the screens that draw them; the fonts
 * themselves are still loaded only for a picture (artwork/canvas.ts). In Safari a font can't be asked for
 * in the same moment as its styles arrive: every other first poster failed there.
 */
const fonts = () => Promise.all([
  import('@fontsource-variable/fraunces/opsz.css'), import('@fontsource/ibm-plex-mono/400.css'),
  import('@fontsource/ibm-plex-mono/500.css'), import('@fontsource/ibm-plex-mono/600.css'),
]).catch(() => {});

export const Cake = part(() => Promise.all([import('../screens/Cake/Cake'), fonts()]).then(([file]) => file.Cake), ({ id }) => ({
  title: useWorkspace().cakes.find((cake) => cake.id === id)?.name ?? 'Cake', back: '/',
}));
export const EditCake = part(() => import('../screens/EditCake/EditCake').then((file) => file.EditCake), ({ id }) => ({
  title: id === undefined ? 'New cake' : 'Edit recipe', cancel: id === undefined ? '/' : `/cakes/${id}`,
  edge: true, actions: <Button disabled>Save</Button>,
}));
export const Pantry = part(() => import('../screens/Pantry/Pantry').then((file) => file.Pantry),
  () => ({ title: 'Pantry', main: true, wide: true, edge: true }));
export const Menu = part(() => Promise.all([import('../screens/Menu/Menu'), fonts()]).then(([file]) => file.Menu),
  () => ({ title: 'Menu', main: true, wide: true, edge: true }));
export const Settings = part(() => import('../screens/Settings/Settings').then((file) => file.Settings),
  () => ({ title: 'Settings', back: '/', edge: true }));
export const Deleted = part(() => import('../screens/Settings/Deleted').then((file) => file.Deleted),
  () => ({ title: 'Recently deleted', back: '/settings', edge: true }));
export const RestoreAgain = part(() => import('../screens/Settings/RestoreAgain').then((file) => file.RestoreAgain));

/** The screen of the address she opens is asked for at once, beside her cakes. */
export function loadFor(path: string): void {
  const here = path === '/pantry' ? Pantry : path === '/menu' ? Menu : path === '/settings' ? Settings
    : path === '/settings/deleted' ? Deleted : /^\/cakes\/(new|[^/]+\/edit)$/.test(path) ? EditCake
      : path.startsWith('/cakes/') ? Cake : null;
  here?.load().catch(() => {}); // the screen says so
}

const idle = () => new Promise<void>((resolve) => {
  if (window.requestIdleCallback) window.requestIdleCallback(() => resolve(), { timeout: 2000 });
  else window.setTimeout(resolve, 200);
});

/** All the others, one at a time while nothing else is going on. The cake first: it is one tap away. */
export async function loadTheRest(): Promise<void> {
  for (const { load } of [Cake, EditCake, Pantry, Menu, Settings, Deleted]) {
    await idle();
    // One that never answers doesn't hold up the others, nor the copy for starting without a connection.
    await Promise.race([load().catch(() => {}), new Promise((resolve) => { window.setTimeout(resolve, 10_000); })]);
  }
}
