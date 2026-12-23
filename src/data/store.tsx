// Who is here, her workspace as this device holds it, and the hooks for saving
// (see saver.ts for how a change is saved). Her cakes are
// shown from the copy on the device without waiting for the network or for
// supabase-js, which can take 25 seconds to admit there's no connection.
import { QueryClient, useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { Session } from '@supabase/supabase-js';
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ReactNode,
} from 'react';
import { costCake, type CakeCost, type CostInput } from '../domain/cost';
import { samePrice } from '../domain/price';
import { madeFrom } from '../domain/versions';
import type { Cake, Ingredient, Settings, ShownCake } from '../domain/types';
import { forget, remember, remembered, whoIsHere, type Account, type Who } from './account';
import { cachePersister, closeCache, ownsCache, purgeCaches } from './cache';
import { dropStoredSession, forgetRefreshFailure, storedUserId, supabase } from './client';
import { createDamaged, type DamagedWork } from './damaged';
import { clearForms, readForms } from './forms';
import { clearMenuTexts, readMenuTexts } from './menuText';
import { clearSettingsForms, isStored, readSettingsForms } from './settingsForms';
import { changeDrafts, dropAllDrafts, dropDraft, dropIfSame, isUnsaved, keepDraft, readDrafts } from './drafts';
import { withLimit } from './limit';
import { deviceOutbox } from './outbox';
import type { MenuQuestion, PriceQuestion } from './conflicts';
import type { MenuFields } from './fields';
import type { Report, SaveProblem } from './reports';
import { createSaver, UNREADABLE, type Saver, type SaveState } from './saver';
import { sendChange } from './send';
import { dropAllTyped, readTyped, type Typed } from './typed';
import { createTyping, type Typing } from './typing';
import { isMember, loadWorkspace, type Workspace } from './workspace';

export type { Kind } from './layers';
export { explain, type Report, type SaveOutcome, type SaveProblem } from './reports';
export type { MenuQuestion, PriceQuestion } from './conflicts';
export type { MenuFields } from './fields';
export type { SaveState } from './saver';
export type { Typed } from './typed';

/** How long a remembered account is shown without any notice while its session is checked. */
const QUIET = 3000;
/** How often to try again while something can't be reached. */
const AGAIN = 15_000;

/** Shorter in tests. `limit` is how long one save may take, `every` the pause before trying again. */
export interface Timing {
  limit?: number;
  every?: number;
}

/** Someone whose data can be shown. 'checking': from the device, before supabase-js has answered. */
export type Here = { account: Account; recheck(): Promise<void>; leave(): Promise<void> } & (
  | { kind: 'signed-in' | 'offline' }
  /** `late` once it has taken long enough to say something. */
  | { kind: 'checking'; late: boolean }
);

export type Visitor = { kind: 'loading' } | { kind: 'signed-out' } | Here;

type State = Who | { kind: 'loading' } | { kind: 'checking'; account: Account };

/** What the device alone can say, without waiting. */
function atStart(): State {
  const account = remembered();
  return account && storedUserId() === account.id ? { kind: 'checking', account } : { kind: 'loading' };
}

export function useWho(): Visitor {
  const [state, setState] = useState(atStart);
  const [late, setLate] = useState(false);
  const turn = useRef(0);
  const leaving = useRef(false);
  const rechecking = useRef(false);

  const settle = useCallback(async (session: Session | null) => {
    if (leaving.current) return;
    const mine = ++turn.current;
    const who = await whoIsHere(supabase, session);
    if (mine !== turn.current) return;
    // Another person's copy goes before anything of this one is shown.
    if (who.kind === 'signed-out') forget();
    await purgeCaches(who.kind === 'signed-out' ? null : who.account.id);
    if (mine !== turn.current) return;
    setState((old) => (old.kind === who.kind && 'account' in old && 'account' in who
      && old.account.id === who.account.id ? old : who));
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      // Later: calling supabase.auth from inside its own callback would lock it up.
      setTimeout(() => void settle(session));
    });
    return () => data.subscription.unsubscribe();
  }, [settle]);

  const recheck = useCallback(async () => {
    if (rechecking.current) return;
    rechecking.current = true;
    try {
      await settle(null);
    } finally {
      rechecking.current = false;
    }
  }, [settle]);

  const { kind } = state;
  useEffect(() => {
    if (kind !== 'checking') return;
    const timer = setTimeout(() => setLate(true), QUIET);
    return () => clearTimeout(timer);
  }, [kind]);

  useEffect(() => {
    if (kind !== 'offline' && kind !== 'checking') return;
    const back = () => {
      forgetRefreshFailure();
      void recheck();
    };
    const look = () => { if (document.visibilityState === 'visible') void recheck(); };
    window.addEventListener('online', back);
    document.addEventListener('visibilitychange', look);
    const timer = kind === 'offline' ? setInterval(look, AGAIN) : undefined;
    return () => {
      window.removeEventListener('online', back);
      document.removeEventListener('visibilitychange', look);
      clearInterval(timer);
    };
  }, [kind, recheck]);

  const accountId = 'account' in state ? state.account.id : null;
  /** Removes her copy and her unsaved changes from this device, then signs out. */
  const leave = useCallback(async () => {
    if (!accountId) return;
    leaving.current = true;
    turn.current += 1;
    closeCache();
    await dropAllDrafts(accountId);
    await purgeCaches(null);
    forget();
    // 'local' works without a connection. With an expired session and none, the
    // library can take half a minute, so she doesn't wait for it.
    await withLimit(supabase.auth.signOut({ scope: 'local' }), null, 1000);
    dropStoredSession();
    leaving.current = false;
    setState({ kind: 'signed-out' });
  }, [accountId]);

  return useMemo<Visitor>(() => {
    if (state.kind === 'loading' || state.kind === 'signed-out') return state.kind === 'loading' ? { kind: 'loading' } : { kind: 'signed-out' };
    const shared = { account: state.account, recheck, leave };
    return state.kind === 'checking' ? { ...shared, kind: state.kind, late } : { ...shared, kind: state.kind };
  }, [state, late, recheck, leave]);
}

function subscribeOnline(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

/** What shows instead of the app while there is nothing of hers to show. */
export type Fallback = 'loading' | 'private' | 'unreachable';

interface Store {
  account: Account;
  canSave: boolean;
  workspace: WorkspaceValue | undefined;
  saver: Saver;
  notice: 'offline' | 'unreachable' | null;
  saveState: SaveState;
  reports: readonly Report[];
  typing: Typing;
  damaged: DamagedWork;
  /** Prices she began to type and never finished. */
  left: readonly Typed[];
  /** True when her data was read again. */
  refresh(): Promise<boolean>;
  retry(): Promise<void>;
  signOut(): Promise<void>;
}

const StoreContext = createContext<Store | null>(null);

function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('This needs a StoreProvider around it');
  return store;
}

interface StoreProps {
  who: Here;
  timing?: Timing;
  fallback: (view: Fallback) => ReactNode;
  children: ReactNode;
}

/** Everything inside belongs to one account: another one starts afresh. */
export function StoreProvider(props: StoreProps) {
  return <AccountStore key={props.who.account.id} {...props} />;
}

function AccountStore(props: StoreProps) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } }));
  const [persistOptions] = useState(() => ({
    persister: cachePersister(props.who.account.id),
    maxAge: Infinity,
    // Raise this whenever the Workspace type changes.
    buster: '2',
    dehydrateOptions: {
      // Also after a failed refresh, when react-query would leave her data out.
      shouldDehydrateQuery: (query: { queryKey: readonly unknown[]; state: { data?: unknown } }) =>
        query.queryKey[0] === 'workspace' && query.state.data !== undefined,
    },
  }));
  return (
    <PersistQueryClientProvider client={client} persistOptions={persistOptions}>
      <Loaded {...props} />
    </PersistQueryClientProvider>
  );
}

function Loaded({ who, timing, fallback, children }: StoreProps) {
  const { account } = who;
  const client = useQueryClient();
  const restoring = useIsRestoring();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  const [leaving, setLeaving] = useState(false);
  const signedIn = who.kind === 'signed-in' && online && !leaving;
  const key = useMemo(() => ['workspace', account.id], [account.id]);

  const load = useCallback(async () => {
    const workspace = await loadWorkspace(supabase);
    if (ownsCache(account.id)) remember(account);
    return workspace;
  }, [account]);

  // Asked once per visit. Nothing is loaded, and so nothing kept, before a yes.
  const member = useQuery({
    queryKey: ['member', account.id], queryFn: () => isMember(supabase), enabled: signedIn,
    staleTime: Infinity, retry: false, networkMode: 'always',
  });
  const query = useQuery({
    queryKey: key, queryFn: load, enabled: signedIn && member.data === true,
    refetchOnWindowFocus: 'always', refetchOnReconnect: 'always', retry: false, networkMode: 'always',
  });
  const stranger = member.data === false;

  const [saver] = useState(() => createSaver(client, ['workspace', account.id], (...change) => sendChange(supabase, ...change), {
    outbox: deviceOutbox(account.id),
    drafts: {
      keep: (cake, source, changedAt) => keepDraft(account.id, cake, source, changedAt),
      drop: (cakeId, source) => dropDraft(account.id, cakeId, source),
      dropIfSame: (cakeId, saved) => dropIfSame(account.id, cakeId, saved),
      change: (cakeId, change) => changeDrafts(account.id, cakeId, change),
    },
    // Another tab may have signed someone else in: nothing of hers goes out as them.
    owner: async () => (await supabase.auth.getSession()).data.session?.user.id === account.id,
    limit: timing?.limit,
    // The connection evidently works: ask again if the first time failed.
    onSaved: () => {
      if (client.getQueryData(['member', account.id]) === undefined) {
        void client.refetchQueries({ queryKey: ['member', account.id] });
      }
    },
  }));
  const view = useSyncExternalStore(saver.subscribe, saver.view);
  const saveState = useSyncExternalStore(saver.subscribe, saver.state);
  const failures = useSyncExternalStore(saver.subscribe, saver.reports);

  useEffect(() => {
    if (!stranger) return;
    client.removeQueries({ queryKey: key });
    forget();
    void purgeCaches(null);
  }, [stranger, client, key]);

  const workspace = useWorkspaceValue(view);
  const canSave = who.kind === 'signed-in' && online && !leaving && !stranger;
  /** Waiting changes are only mentioned as such once it's clear that they must wait. */
  const held = who.kind === 'offline' || !online || (who.kind === 'checking' && who.late);

  useEffect(() => {
    void saver.start();
    // Each time she comes back: another tab may have left a change behind.
    const back = () => { if (document.visibilityState === 'visible') void saver.start(); };
    document.addEventListener('visibilitychange', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      saver.stop();
    };
  }, [saver]);
  // Before any effect of a screen, which may save as soon as `canSave` says so.
  // A change is taken without a connection too: she may finish what she began.
  useLayoutEffect(() => {
    saver.setAllowed(!leaving && !stranger);
    saver.setSending(canSave, held);
  }, [saver, canSave, held, leaving, stranger]);

  const failed = member.isError || query.isError;
  const notice: Store['notice'] =
    who.kind === 'checking' ? (who.late ? (online ? 'unreachable' : 'offline') : null)
      : who.kind === 'offline' || !online ? 'offline'
        : failed ? 'unreachable' : null;

  const { refetch: askAgain } = member;
  const { refetch } = query;
  const isThere = member.data === true;
  const refresh = useCallback(async () => (await refetch()).isSuccess, [refetch]);
  const retry = useCallback(async () => {
    if (who.kind !== 'signed-in') {
      forgetRefreshFailure();
      await who.recheck();
    } else if (isThere) {
      await refetch({ cancelRefetch: false });
    } else {
      await askAgain({ cancelRefetch: false });
    }
    void saver.kick();
  }, [who, isThere, askAgain, refetch, saver]);

  // While something is waiting or unreachable, keep trying: the phone may say
  // it is online all along, so no event announces that the connection is back.
  const unreachable = notice === 'unreachable' && who.kind === 'signed-in';
  const trying = unreachable || saveState.kind !== 'idle' || saveState.unreadable
    || failures.some((report) => report.keepOpen);
  const again = useRef(retry);
  useEffect(() => { again.current = retry; });
  useEffect(() => {
    if (!trying) return;
    const look = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (unreachable) void again.current();
      else void saver.kick();
    };
    window.addEventListener('online', look);
    document.addEventListener('visibilitychange', look);
    const timer = setInterval(look, timing?.every ?? AGAIN);
    return () => {
      window.removeEventListener('online', look);
      document.removeEventListener('visibilitychange', look);
      clearInterval(timer);
    };
  }, [trying, unreachable, saver, timing?.every]);

  const signOut = useCallback(async () => {
    setLeaving(true);
    await client.cancelQueries();
    // She has confirmed that waiting changes are lost.
    await saver.discard();
    await dropAllTyped(account.id);
    await clearForms(account.id);
    await clearMenuTexts(account.id);
    await clearSettingsForms(account.id);
    await who.leave();
    // Another tab may have stored something before it heard about this.
    await saver.discard();
    await dropAllDrafts(account.id);
    await dropAllTyped(account.id);
    await clearForms(account.id);
    await clearMenuTexts(account.id);
    await clearSettingsForms(account.id);
  }, [client, saver, who, account.id]);

  const [typing] = useState(() => createTyping(account.id));
  useEffect(() => void typing.start(), [typing]);
  const typed = useSyncExternalStore(typing.subscribe, typing.left);
  const [damaged] = useState(() => createDamaged(account.id));
  useEffect(() => void damaged.start(), [damaged]);
  const unread = useSyncExternalStore(damaged.subscribe, damaged.reports);
  const cakes = view?.cakes;
  // Not what the cake costs already: it was saved in the moment she left.
  const left = useMemo(() => typed.filter(({ cake, price }) =>
    cakes?.find((item) => item.id === cake.id)?.myPrice !== price), [typed, cakes]);

  useEffect(() => {
    for (const { cake, price } of typed) {
      if (cakes?.find((item) => item.id === cake.id)?.myPrice !== price) continue;
      typing.done(cake.id);
    }
  }, [typed, cakes, typing]);
  const reports = useMemo(() => [...failures, ...unread], [failures, unread]);

  // A price that wasn't saved, but is what the cake costs by now: there is nothing left to tell.
  useLayoutEffect(() => {
    for (const { id, about, price } of failures) {
      const cake = workspace?.cakes.find((item) => item.id === about);
      // Not while a change of hers is still on its way.
      if (price === undefined || !workspace || !cake || cake.after !== undefined) continue;
      // As she sees them: the suggested price may show the same as the one she typed.
      const [stored, hers] = [workspace.costOf(cake), workspace.costOf({ ...cake, myPrice: price })];
      const isSame = cake.myPrice === price || (stored.problems.length === 0 && samePrice(stored.price, hers.price));
      if (isSame) void saver.giveUp(madeFrom(cake, id));
    }
  }, [failures, workspace, saver]);

  const store = useMemo<Store>(
    () => ({ account, canSave, workspace, saver, notice, saveState, reports, typing, damaged, left, refresh, retry, signOut }),
    [account, canSave, workspace, saver, notice, saveState, reports, typing, damaged, left, refresh, retry, signOut],
  );

  let content = children;
  if (stranger) {
    content = fallback('private');
  } else if (!workspace) {
    // An error counts until there is data, so that "Try again" doesn't flicker.
    const gaveUp = !restoring && (notice !== null
      || (member.errorUpdateCount > 0 && member.data === undefined) || query.errorUpdateCount > 0);
    content = fallback(gaveUp ? 'unreachable' : 'loading');
  }
  return <StoreContext value={store}>{content}</StoreContext>;
}

type WorkspaceValue = Workspace & {
  costOf(cake: CostInput): CakeCost;
  ingredient(id: string): Ingredient | undefined;
};

/** Costs are kept per cake, until an ingredient or her hourly rate changes. */
function useWorkspaceValue(view: Workspace | undefined): WorkspaceValue | undefined {
  const ingredients = view?.ingredients;
  const hourlyRate = view?.settings.hourlyRate;
  const prices = useMemo(() => {
    const byId = new Map(ingredients?.map((item) => [item.id, item]));
    const ingredient = (id: string) => byId.get(id);
    const known = new WeakMap<CostInput, CakeCost>();
    const costOf = (cake: CostInput) => {
      let cost = known.get(cake);
      if (!cost) known.set(cake, cost = costCake(cake, ingredient, { hourlyRate: hourlyRate ?? 0 }));
      return cost;
    };
    return { ingredient, costOf };
  }, [ingredients, hourlyRate]);
  return useMemo(() => view && { ...view, ...prices }, [view, prices]);
}

/** Only inside the app, where there is always a workspace. */
export function useWorkspace(): WorkspaceValue {
  const { workspace } = useStore();
  if (!workspace) throw new Error('The workspace has not loaded');
  return workspace;
}

/**
 * `canSave`: she may start to change something. False without a connection. What she
 * has begun she may always finish, correct or undo: `useSave` takes it at any time.
 */
export function useAccount(): { account: Account; canSave: boolean } {
  const { account, canSave } = useStore();
  return useMemo(() => ({ account, canSave }), [account, canSave]);
}

/** `onProblem`: this screen deals with a problem itself, also one that comes later. */
export interface SaveOptions {
  onProblem?(problem: SaveProblem): void;
}

/**
 * Each change is shown at once, kept on the phone, and sent after the ones before
 * it. The promise settles after the first try and never rejects. The shell tells
 * her about every problem, unless the screen took it with `onProblem` and is still
 * there. Her version of a cake that failed is always kept as a draft.
 */
export function useSave() {
  const { saver, typing } = useStore();
  const [screen] = useState(() => ({}));
  useEffect(() => {
    saver.enter(screen);
    return () => saver.leave(screen);
  }, [saver, screen]);
  return useMemo(() => {
    const whileHere = ({ onProblem }: SaveOptions) => onProblem && { screen, onProblem };
    return {
      cake: (cake: ShownCake, options: SaveOptions = {}) => saver.cake(cake, whileHere(options)),
      /**
       * The price she chose, once she is done typing it, or takes one back. `from` is the
       * cake as it was when she began; for Undo, the one the save returned. Ends `useTyping`.
       * What another device changed about the rest stays. When it changed the price too,
       * nothing is overwritten: see `usePriceQuestions`.
       */
      price: (from: ShownCake, price: number | null) => {
        const outcome = saver.price(from, price);
        // Only now: the change itself is safe on the phone.
        typing.done(from.id);
        return outcome;
      },
      /**
       * The switch, the weight and the description: only the ones she changed. `from` is the cake
       * as it was when she began; for Undo, the one the save returned. An unfinished recipe of the
       * cake gets them too. When another device changed the same text, nothing is overwritten:
       * see `useMenuQuestions`. Those never go to `onProblem`, only a refusal does.
       */
      menu: (from: ShownCake, fields: MenuFields, options: SaveOptions = {}) => saver.menu(from, fields, whileHere(options)),
      /** The stored version after all: the problem of `mine` is settled, and its draft goes. */
      giveUp: (mine: ShownCake) => saver.giveUp(mine),
      /** Her version after all, over the one `changed-elsewhere` returned. */
      keepMine: (mine: ShownCake, theirs: Cake | null, options: SaveOptions = {}) =>
        saver.keepMine(mine, theirs, whileHere(options)),
      /**
       * `from`: the ingredient as it was when she began (null for a new one), or, for Undo,
       * as she saved it. Then only what she changed is written. When another device changed
       * the same, nothing is overwritten, and the shell asks her.
       */
      ingredient: (item: Ingredient, from?: Ingredient | null) => saver.ingredient(item, from),
      /** `from`: the values as they were when she began, or, for Undo, as she saved them. As for an ingredient. */
      settings: (settings: Settings, from?: Settings) => saver.settings(settings, from),
 remove: saver.remove, restore: saver.restore,
    };
  }, [saver, screen, typing]);
}

/**
 * For a price field, while she types. Nothing here is ever sent: "7" may be the
 * beginning of "75". Only `save.price` says that she is done.
 */
export function useTyping() {
  const { typing, left } = useStore();
  const [field] = useState(() => ({}));
  useEffect(() => () => typing.leave(field), [typing, field]);
  return useMemo(() => ({
    /**
     * Never finished: typed before Fofa was last closed, or in a field that went away
     * since. Ask her, and call `save.price` or `drop`.
     */
    left,
    /** With every change of the field, whatever is in it. False when this phone can't keep it. */
    keep(from: ShownCake, price: number | null): boolean {
      return typing.keep(field, from, price);
    },
    /** She goes back to the price it had. */
    drop(cakeId: string): void {
      typing.done(cakeId);
    },
  }), [typing, field, left]);
}

/**
 * Prices that another device changed too, oldest first, also from before a restart.
 * Answer with `save.keepMine(mine, theirs)` or `save.giveUp(mine)`; until then a
 * question stays. While no screen uses this, the shell reports them.
 */
export function usePriceQuestions(): readonly PriceQuestion[] {
  const { saver } = useStore();
  useEffect(() => saver.askPrices(), [saver]);
  return useSyncExternalStore(saver.subscribe, saver.questions);
}

/**
 * The same for the texts of the menu. `fields` says which ones both changed, with hers. `theirs`
 * is null when the cake was deleted. While no screen uses this, the shell asks.
 */
export function useMenuQuestions(): readonly MenuQuestion[] {
  const { saver } = useStore();
  useEffect(() => saver.askMenu(), [saver]);
  return useSyncExternalStore(saver.subscribe, saver.menuQuestions);
}

/** What is still on its way. */
export function useSaveState(): SaveState & { tryNow(): void } {
  const { saveState, retry } = useStore();
  return useMemo(() => ({ ...saveState, tryNow: () => void retry() }), [saveState, retry]);
}

/** Failures that no screen took. For the shell. `insist`: her value after all. */
export function useProblems(): { reports: readonly Report[] } & Pick<Saver, 'dismiss' | 'insist'> {
  const { reports, saver, damaged } = useStore();
  return useMemo(() => ({
    reports, insist: saver.insist,
    dismiss: async (id: string) => { if (!damaged.dismiss(id)) await saver.dismiss(id); },
  }), [reports, saver, damaged]);
}

/** For the notice about the connection. */
export function useConnection(): Pick<Store, 'notice' | 'retry' | 'refresh'> {
  const { notice, retry, refresh } = useStore();
  return { notice, retry, refresh };
}

export function useSignOut() {
  const { account, saver, signOut } = useStore();
  /** What signing out would lose: drafts, and changes that aren't saved. */
  const unsaved = useCallback(async () => {
    const [stored, { typed, damaged }, forms, menuTexts, settingsForms] = await Promise.all([
      readDrafts(account.id), readTyped(account.id), readForms(account.id), readMenuTexts(account.id),
      readSettingsForms(account.id), saver.start(),
    ]);
    const now = saver.view();
    const drafts = stored.drafts.filter(({ cake }) => !now || isUnsaved(cake, now.cakes, now.settings));
    const names = [
      ...[...drafts, ...typed].map(({ cake }) => cake.name.trim() || 'a new cake'),
      ...[...stored.damaged, ...damaged].map(({ name }) => name?.trim() || UNREADABLE),
      ...forms.found.map(({ name }) => name),
      ...menuTexts.map(({ cake }) => cake.name),
      ...settingsForms.filter((one) => !now || !isStored(one, now.settings)).map(({ form }) => (form === 'rate' ? 'your hourly rate' : 'your usual costs')),
      ...(stored.unreadable || forms.damaged > 0 ? [UNREADABLE] : []),
      ...saver.unsaved(),
    ];
    return [...new Set(names)];
  }, [account.id, saver]);
  return { unsaved, signOut };
}
