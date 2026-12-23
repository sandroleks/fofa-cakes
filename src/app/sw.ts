// Fofa's service worker: it keeps a copy of the app on the phone, so that Fofa opens without a
// connection. It holds the app's own files and nothing else. What Supabase answers, and her
// sign-in, never pass through here. It also never touches what she typed or saved: that is in
// localStorage and IndexedDB.
//
// Each version has a copy of its own, and a page only gets files of one version:
// - A new version is loaded beside the one in use. It counts only once all of it is there. If the
//   connection breaks or the phone is full, it is thrown away, and she stays on the old one.
// - It then waits until Fofa is closed, or until the page takes it over (newVersion.ts).
// - The version before stays too, for another tab that still has it open.
//
// Once this runs on her phone it stands before every start, and nobody can take it away from here. So
// it trusts nothing for ever: when the phone's storage fails, when a file isn't what the build made, or
// when a version doesn't get to its start twice, the network takes over.

/** Filled in by the build: every file of this version, with the SHA-256 of what is in it (vite.config.ts). */
const FILES = (self as unknown as { __WB_MANIFEST: { url: string; revision: string }[] }).__WB_MANIFEST
  // Only the phone asks for this one, when it installs Fofa.
  .filter(({ url }) => url !== 'manifest.webmanifest');

interface WorkerEvent extends Event { waitUntil(work: Promise<unknown>): void }
interface FetchEvent extends WorkerEvent { request: Request; respondWith(answer: Promise<Response>): void }
interface Worker {
  skipWaiting(): Promise<void>;
  registration: { installing: unknown };
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', listener: (event: WorkerEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent & WorkerEvent) => void): void;
}
const worker = self as unknown as Worker;

const PREFIX = 'fofa-app-';
const COPY = PREFIX + sumOf(FILES.map(({ url, revision }) => `${url} ${revision}`).join('\n'));
const PAGE = '/index.html';
const SUMS = new Map(FILES.map(({ url, revision }) => [`/${url}`, revision]));
/**
 * Notes in a copy: all of it is there, and when that was last checked; when this version last got to its
 * start; and how often it was opened since without a word of that.
 */
const WHOLE = '/__whole';
const USED = '/__used';
const TRIED = '/__tried';
/** So many starts in a row may come to nothing before the network is asked for something better. */
const TRIES = 2;
/** The copy takes a little over 1 MB. With less room than this, what is left is for what she types and saves. */
const ROOM = 8 * 1024 * 1024;
/** How long the phone's storage may take before the network is asked, in ms. Once it has failed to answer, hardly at all. */
const PATIENCE = 3000;
let patience = PATIENCE;
/** The same for the network, when there is a copy after all. */
const ANSWER = 5000;
/** A file that takes longer than this doesn't come any more. */
const FILE = 30_000;
/** How often the files of the copy are looked through for damaged ones, in ms. */
const CHECK = 7 * 24 * 60 * 60 * 1000;

worker.addEventListener('install', (event) => event.waitUntil(load()));
worker.addEventListener('activate', (event) => event.waitUntil(takeOver()));
worker.addEventListener('message', (event) => {
  const { data, ports } = event;
  if (data === 'update') void worker.skipWaiting();
  else if (typeof data?.started === 'string') event.waitUntil(started(data.started, ports[0]));
});
worker.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname, searchParams } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // A file opened by its address isn't a page of the app.
    if (!/\.\w+$/.test(pathname)) event.respondWith(page(event, searchParams.has('fresh')));
  } else if (request.headers.has('x-fofa-renew')) {
    // index.html wants it from the server, because the one here didn't work.
    event.respondWith(renew(request, pathname));
  } else if (pathname.startsWith('/assets/')) {
    event.respondWith(file(event, pathname));
  }
});

let loading: Promise<void> | undefined;
/** Makes the copy whole: all of it, or what is missing. */
function load(): Promise<void> {
  return loading ??= fill().finally(() => { loading = undefined; });
}

async function fill(): Promise<void> {
  const copy = await caches.open(COPY);
  const there = new Set((await copy.keys()).map(({ url }) => new URL(url).pathname));
  // Browsers refuse a page that was sent on from another address.
  if ((await copy.match(PAGE))?.redirected) there.delete(PAGE);
  const checked = Number(await (await copy.match(WHOLE))?.text() ?? 0);
  const due = there.has(WHOLE) && Date.now() - checked > CHECK && navigator.onLine;
  if (due) {
    for (const path of SUMS.keys()) {
      const file = await copy.match(path);
      if (file && !(await isRight(path, file))) there.delete(path);
    }
  }
  const left = [...SUMS.keys()].filter((path) => !there.has(path));
  if (left.length === 0 && there.has(WHOLE) && !due) return;
  try {
    // Chrome doesn't tell how much room there is, whatever `estimate` says. So this tries it.
    await copy.put('/__room', new Response(new Uint8Array(ROOM)));
    await copy.delete('/__room');
    const next = async () => {
      for (let path = left.shift(); path; path = left.shift()) {
        // An earlier version may have the same file. A damaged one isn't taken along.
        const known = path === PAGE ? undefined : await kept(path);
        const answer = known && await isRight(path, known) ? known : await download(path);
        if (!answer) throw new Error(`Couldn’t load ${path}`);
        await copy.put(path, answer);
      }
    };
    await Promise.all([next(), next(), next(), next()]);
    await copy.put(WHOLE, new Response(String(Date.now())));
    if (!(await caches.has(COPY))) throw new Error('The copy was removed meanwhile');
  } catch (error) {
    // What was whole before is still good for most of a start.
    if (!there.has(WHOLE)) await caches.delete(COPY);
    throw error;
  }
}

async function takeOver(): Promise<void> {
  await within(ANSWER, tidy().catch(() => {}));
  // Also the page of the first visit, so that posters work when the signal goes right after it.
  await worker.clients.claim();
}

/**
 * Removes the copies nobody needs. Three can stay: this one, the last other one that worked (another
 * tab may have it open), and the newest one that waits. Beside them, one may be loading right now.
 */
async function tidy(): Promise<void> {
  const [names, [before]] = await Promise.all([copies(), usedBefore()]);
  const others = await Promise.all(names.map(async (name, index) => ({
    name, used: await usedAt(name), later: index > names.indexOf(COPY), whole: Boolean(await noteIn(name, WHOLE)),
  })));
  const waiting = others.findLast(({ used, later, whole }) => later && whole && used === 0)?.name;
  const loading = worker.registration.installing ? others.at(-1)?.name : undefined;
  await Promise.all(names.filter((name) => ![COPY, before, waiting, loading].includes(name)).map((name) => caches.delete(name)));
}

const copies = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX));
/** Not by opening the copy: that would bring one back that was removed in this moment. */
const noteIn = (name: string, note: string) => caches.match(note, { cacheName: name });
const usedAt = async (name: string) => Number(await (await noteIn(name, USED))?.text() ?? 0);
/** The other versions that got to their start here, the last one first. */
async function usedBefore(): Promise<string[]> {
  const found = await Promise.all((await copies()).map(async (name) => ({ name, used: await usedAt(name) })));
  return found.filter(({ name, used }) => name !== COPY && used > 0).sort((a, b) => b.used - a.used).map(({ name }) => name);
}

/** A page says that it has started, and which script it runs. The answer: whether that is this version. */
async function started(script: string, answer: MessagePort | undefined): Promise<void> {
  const mine = SUMS.has(script);
  answer?.postMessage(mine);
  // The page came from the network and is newer than this worker, or older.
  if (!mine) return tidy().catch(() => {});
  // It has this version already, so nothing changes for her when a waiting worker moves in.
  void worker.skipWaiting();
  await count(0);
  await load().catch(() => {}); // no connection or no room: at the next start
  await tidy().catch(() => {});
}

let counting: Promise<unknown> = Promise.resolve();
/** Notes how many starts have come to nothing. None: this one has worked. */
const count = (tries: number) => counting = counting.then(async () => {
  const copy = await caches.open(COPY);
  if (tries === 0) await Promise.all([copy.delete(TRIED), copy.put(USED, new Response(String(Date.now())))]);
  else await copy.put(TRIED, new Response(String(tries)));
}).catch(() => {});

/** `fresh`: Fofa couldn't start from the copy (see index.html). */
async function page(event: FetchEvent, fresh: boolean): Promise<Response> {
  const looking = (async () => {
    const own = await caches.open(COPY);
    const copy = await own.match(PAGE) ?? await kept(PAGE);
    return { copy: copy?.redirected ? undefined : copy, tries: Number(await (await own.match(TRIED))?.text() ?? 0) };
  })().catch(() => undefined);
  const { copy, tries = 0 } = await soon(looking) ?? {};
  if (copy && !fresh && tries < TRIES) {
    event.waitUntil(count(tries + 1));
    return copy;
  }
  const asking = fetch(event.request);
  const answer = asking.then(async (found) => (await isFofa(found) ? found : undefined));
  if (copy) {
    const found = await within(ANSWER, answer.catch(() => undefined));
    // No connection, and this version doesn't start here: the last one that did.
    return found ?? (tries >= TRIES ? await soon(pageBefore().catch(() => undefined)) : undefined) ?? copy;
  }
  // No storage, or a slow one that is needed after all. At last whatever came: perhaps a hotel's sign-in page.
  return await first(answer, looking.then((found) => found?.copy)) ?? await within(ANSWER, asking.catch(() => undefined)) ?? Response.error();
}

async function pageBefore(): Promise<Response | undefined> {
  // This version has worked here. An older one could stumble over what it has kept.
  if (await noteIn(COPY, USED)) return undefined;
  const [name] = await usedBefore();
  return name === undefined ? undefined : caches.match(PAGE, { cacheName: name });
}

async function file(event: FetchEvent, path: string): Promise<Response> {
  const looking = kept(path).catch(() => undefined);
  const copy = await soon(looking);
  if (copy) return copy;
  const downloading = download(path).then((answer) => {
    // It went missing from the copy.
    if (answer && SUMS.has(path)) event.waitUntil(put(path, answer.clone()));
    return answer;
  });
  return await first(downloading, looking) ?? Response.error();
}

/** From the server, and into the copy in the place of what is there. */
async function renew(request: Request, path: string): Promise<Response> {
  const answer = await fetch(request);
  if (SUMS.has(path) && await isRight(path, answer)) await within(ANSWER, put(path, answer.clone()));
  return answer;
}

const put = (path: string, answer: Response) => caches.open(COPY).then((copy) => copy.put(path, answer)).catch(() => {});

/** From this version's copy, or else from another one: a file with the same name there may be damaged. */
const kept = async (path: string) => await caches.match(path, { ignoreVary: true, cacheName: COPY })
  ?? caches.match(path, { ignoreVary: true });

/** What comes first and is something. Nothing waits for ever. */
const first = (...works: Promise<Response | null | undefined>[]) => within(FILE, Promise.any(works.map(async (work) => {
  const found = await work;
  if (!found) throw new Error('Nothing there');
  return found;
})).catch(() => undefined));

/** From the phone's storage, as long as that answers in time. */
async function soon<T>(work: Promise<T>): Promise<T | undefined> {
  let answered = false;
  void work.then(() => { answered = true; patience = PATIENCE; });
  const found = await within(patience, work);
  if (!answered) patience = 100;
  return found;
}

function within<T>(time: number, work: Promise<T>): Promise<T | undefined> {
  return Promise.race([work, new Promise<undefined>((resolve) => { setTimeout(resolve, time); })]);
}

/** The real file, or null. The browser may still have a damaged one, or an error the server once had. */
async function download(path: string): Promise<Response | null> {
  for (const cache of path === PAGE ? ['reload'] as const : ['default', 'reload'] as const) {
    const answer = await fetch(path, { cache, signal: AbortSignal.timeout(FILE) });
    if (await isRight(path, answer)) return answer;
  }
  return null;
}

/** Whether this is what the build made, and not half of it, a page of another version, or the sign-in page of a hotel. */
async function isRight(path: string, answer: Response): Promise<boolean> {
  if (!answer.ok || answer.redirected) return false;
  if (path === PAGE) {
    // Not by its sum: Vercel adds a line of its own on test links. Only by the files from this address.
    const needed = [...(await answer.clone().text()).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(([, name]) => name!);
    return needed.length > 0 && needed.every((name) => SUMS.has(name)) && isFofa(answer);
  }
  const sum = SUMS.get(path);
  // Of another version, for a page that came from the network.
  if (!sum) return !answer.headers.get('content-type')?.startsWith('text/html');
  const found = await crypto.subtle.digest('SHA-256', await answer.clone().arrayBuffer());
  return [...new Uint8Array(found)].map((byte) => byte.toString(16).padStart(2, '0')).join('') === sum;
}

/** A page of Fofa, of whichever version. */
const isFofa = async (answer: Response) => answer.ok && (await answer.clone().text()).includes('id="root"');

/** A short name for a text (FNV-1a). */
function sumOf(text: string): string {
  let sum = 2166136261;
  for (const letter of text) sum = Math.imul(sum ^ letter.codePointAt(0)!, 16777619);
  return (sum >>> 0).toString(36);
}
