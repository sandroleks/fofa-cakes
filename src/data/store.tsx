// Who is here, her workspace as this device holds it, and the hooks for saving
// (see saver.ts for how a change is saved). Her cakes are
// shown from the copy on the device without waiting for the network or for
// supabase-js, which can take 25 seconds to admit there's no connection.
import { QueryClient, useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { Session } from '@supabase/supabase-js';
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode,
} from 'react';
import { costCake, type CakeCost, type CostInput } from '../domain/cost';
import type { Ingredient } from '../domain/types';
import { forget, remember, remembered, whoIsHere, type Account, type Who } from './account';
import { cachePersister, closeCache, ownsCache, purgeCaches } from './cache';
import { remove, restore, saveIngredient, saveSettings, trySave } from './changes';
import { dropStoredSession, forgetRefreshFailure, storedUserId, supabase } from './client';
import { allDrafts, dropDraft, findDraft, keepDraft } from './drafts';
import { withLimit } from './limit';
import { deviceOutbox } from './outbox';
import { createSaver, type Changes, type Saver, type SaveState } from './saver';
import { isMember, loadWorkspace, type Workspace } from './workspace';

export { explain, type CakeOutcome, type Changes, type SaveState, type Sent } from './saver';
export type { Kind } from './changes';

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
    const drafts = await allDrafts(accountId);
    await Promise.all(drafts.map((draft) => dropDraft(accountId, draft.cake.id)));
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
  problems: readonly string[];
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

  const [saver] = useState(() => createSaver(client, ['workspace', account.id], {
    load: () => loadWorkspace(supabase),
    cake: (cake) => trySave(supabase, cake),
    ingredient: (item) => saveIngredient(supabase, item),
    settings: (settings) => saveSettings(supabase, settings),
    remove: (kind, id) => remove(supabase, kind, id),
    restore: (kind, id) => restore(supabase, kind, id),
  }, {
    outbox: deviceOutbox(account.id),
    drafts: {
      find: (cakeId) => findDraft(account.id, cakeId),
      keep: (cake) => keepDraft(account.id, cake),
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
  const problems = useSyncExternalStore(saver.subscribe, saver.problems);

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
    return () => saver.stop();
  }, [saver]);
  useEffect(() => {
    saver.setAllowed(canSave);
    saver.setSending(canSave, held);
  }, [saver, canSave, held]);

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
    saver.kick();
  }, [who, isThere, askAgain, refetch, saver]);

  // While something is waiting or unreachable, keep trying: the phone may say
  // it is online all along, so no event announces that the connection is back.
  const unreachable = notice === 'unreachable' && who.kind === 'signed-in';
  const trying = unreachable || saveState.kind !== 'idle';
  const again = useRef(retry);
  useEffect(() => { again.current = retry; });
  useEffect(() => {
    if (!trying) return;
    const look = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (unreachable) void again.current();
      else saver.kick();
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
    await who.leave();
  }, [client, saver, who]);

  const store = useMemo<Store>(
    () => ({ account, canSave, workspace, saver, notice, saveState, problems, refresh, retry, signOut }),
    [account, canSave, workspace, saver, notice, saveState, problems, refresh, retry, signOut],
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

/** `canSave` is false without a connection: disable what would save. */
export function useAccount(): { account: Account; canSave: boolean } {
  const { account, canSave } = useStore();
  return useMemo(() => ({ account, canSave }), [account, canSave]);
}

/**
 * Each change is kept on the phone, shown at once and sent after the ones before
 * it. The promise settles after the first try: saved, `waiting` (kept and sent
 * again), `changed-elsewhere` for a cake, or a rejection when refused (the
 * stored value is back: show `explain(problem)`). A failure nobody listens to is
 * reported by the shell.
 */
export function useSave(): Changes {
  const { saver } = useStore();
  return useMemo(() => ({
    cake: saver.cake, keepMine: saver.keepMine, ingredient: saver.ingredient,
    settings: saver.settings, remove: saver.remove, restore: saver.restore,
  }), [saver]);
}

/** What is still on its way. */
export function useSaveState(): SaveState & { tryNow(): void } {
  const { saveState, retry } = useStore();
  return useMemo(() => ({ ...saveState, tryNow: () => void retry() }), [saveState, retry]);
}

/** Changes that failed with no screen there to say so. For the shell. */
export function useProblems(): { names: readonly string[]; dismiss(): void } {
  const { problems, saver } = useStore();
  return useMemo(() => ({ names: problems, dismiss: saver.dismiss }), [problems, saver]);
}

/** For the notice about the connection. */
export function useConnection(): Pick<Store, 'notice' | 'retry' | 'refresh'> {
  const { notice, retry, refresh } = useStore();
  return { notice, retry, refresh };
}

export function useSignOut() {
  const { account, saver, signOut } = useStore();
  /** What signing out would lose: drafts and changes still on their way. */
  const unsaved = useCallback(async () => {
    const drafts = await allDrafts(account.id);
    await saver.start();
    const names = [...drafts.map((draft) => draft.cake.name), ...saver.state().names];
    return [...new Set(names.map((name) => name.trim() || 'a new cake'))];
  }, [account.id, saver]);
  return { unsaved, signOut };
}
