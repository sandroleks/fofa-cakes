// Who is here, her workspace as this device holds it, and saving. Her cakes are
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
import { allDrafts, dropDraft } from './drafts';
import { withLimit } from './limit';
import { createSaver, type Changes, type Saver } from './saver';
import { isMember, loadWorkspace, type Workspace } from './workspace';

export { explain, type Changes } from './saver';
export type { SaveResult, Kind } from './changes';

const KEY = ['workspace'];
/** How long a remembered account is shown without any notice while its session is checked. */
const QUIET = 3000;
/** How often to look for the connection again while there is none. */
const AGAIN = 15_000;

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
  fallback: (view: Fallback) => ReactNode;
  children: ReactNode;
}

/** Give it `key={who.account.id}`: everything inside belongs to one account. */
export function StoreProvider(props: StoreProps) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } }));
  const [persistOptions] = useState(() => ({
    persister: cachePersister(props.who.account.id),
    maxAge: Infinity,
    // Raise this whenever the Workspace type changes.
    buster: '1',
    dehydrateOptions: {
      // Also after a failed refresh, when react-query would leave her data out.
      shouldDehydrateQuery: (query: { queryKey: readonly unknown[]; state: { data?: unknown } }) =>
        query.queryKey[0] === KEY[0] && query.state.data !== undefined,
    },
  }));
  return (
    <PersistQueryClientProvider client={client} persistOptions={persistOptions}>
      <Loaded {...props} />
    </PersistQueryClientProvider>
  );
}

function Loaded({ who, fallback, children }: StoreProps) {
  const { account } = who;
  const client = useQueryClient();
  const restoring = useIsRestoring();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  const [leaving, setLeaving] = useState(false);
  const signedIn = who.kind === 'signed-in' && online && !leaving;

  const load = useCallback(async () => {
    const workspace = await loadWorkspace(supabase);
    if (ownsCache(account.id)) remember(account);
    return workspace;
  }, [account]);

  // Asked once per visit. Nothing is loaded, and so nothing kept, before a yes.
  const member = useQuery({
    queryKey: ['member'], queryFn: () => isMember(supabase), enabled: signedIn,
    staleTime: Infinity, retry: false, networkMode: 'always',
  });
  const query = useQuery({
    queryKey: KEY, queryFn: load, enabled: signedIn && member.data === true,
    refetchOnWindowFocus: 'always', refetchOnReconnect: 'always', retry: false, networkMode: 'always',
  });
  const stranger = member.data === false;

  const [saver] = useState(() => createSaver(client, KEY, {
    load,
    cake: (cake) => trySave(supabase, cake),
    ingredient: (item) => saveIngredient(supabase, item),
    settings: (settings) => saveSettings(supabase, settings),
    remove: (kind, id) => remove(supabase, kind, id),
    restore: (kind, id) => restore(supabase, kind, id),
  }));
  const view = useSyncExternalStore(saver.subscribe, saver.view);

  useEffect(() => {
    if (!stranger) return;
    client.removeQueries({ queryKey: KEY });
    forget();
    void purgeCaches(null);
  }, [stranger, client]);

  const workspace = useWorkspaceValue(view);
  const canSave = who.kind === 'signed-in' && online && !leaving && !stranger;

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
      await refetch();
    } else {
      await askAgain();
    }
  }, [who, isThere, askAgain, refetch]);

  const signOut = useCallback(async () => {
    setLeaving(true);
    await client.cancelQueries();
    // Changes on their way get a moment to arrive.
    await withLimit(saver.idle(), undefined, 5000);
    saver.close();
    await who.leave();
  }, [client, saver, who]);

  const store = useMemo<Store>(
    () => ({ account, canSave, workspace, saver, notice, refresh, retry, signOut }),
    [account, canSave, workspace, saver, notice, refresh, retry, signOut],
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
 * Each change shows at once and is sent after the ones before it. When it fails,
 * the stored value is back and the promise rejects: show `explain(problem)`.
 */
export function useSave(): Changes {
  const { saver, canSave } = useStore();
  const allowed = useRef(canSave);
  useEffect(() => { allowed.current = canSave; });
  return useMemo(() => {
    const check = () => { if (!allowed.current) throw new Error('No connection to save with.'); };
    return {
      cake: async (cake) => { check(); return saver.cake(cake); },
      ingredient: async (item) => { check(); return saver.ingredient(item); },
      settings: async (settings) => { check(); return saver.settings(settings); },
      remove: async (kind, id) => { check(); return saver.remove(kind, id); },
      restore: async (kind, id) => { check(); return saver.restore(kind, id); },
    };
  }, [saver]);
}

/** For the notice about the connection. */
export function useConnection(): Pick<Store, 'notice' | 'retry' | 'refresh'> {
  const { notice, retry, refresh } = useStore();
  return { notice, retry, refresh };
}

export function useSignOut() {
  const { account, signOut } = useStore();
  /** The cakes with changes that signing out would lose. */
  const unsaved = useCallback(async () => {
    const drafts = await allDrafts(account.id);
    return drafts.map((draft) => draft.cake.name.trim() || 'a new cake');
  }, [account.id]);
  return { unsaved, signOut };
}
