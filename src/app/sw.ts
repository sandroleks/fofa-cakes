// Fofa's service worker: it keeps a copy of the app on the phone, so that Fofa opens without a
// connection. It holds the app's own files and nothing else. What Supabase answers, and her
// sign-in, never pass through here. It also never touches what she typed or saved: that is in
// localStorage and IndexedDB.
//
// Each version has a copy of its own, and a page only gets files of one version:
// - A new version is loaded beside the one in use. It counts only once all of it is there. If the
//   connection breaks or the phone is full, it is thrown away, and she stays on the old one.
// - It then waits until Fofa is closed, or until she taps "Update" (newVersion.ts).
// - The version before stays too, for another tab that still has it open.

/** Filled in by the build: every file of this version (see vite.config.ts). */
const FILES = (self as unknown as { __WB_MANIFEST: { url: string; revision: string | null }[] }).__WB_MANIFEST;

interface WorkerEvent extends Event { waitUntil(work: Promise<unknown>): void }
interface FetchEvent extends WorkerEvent { request: Request; respondWith(answer: Promise<Response>): void }
interface Worker {
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: 'install' | 'activate', listener: (event: WorkerEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}
const worker = self as unknown as Worker;

const PREFIX = 'fofa-app-';
const COPY = PREFIX + sumOf(FILES.map(({ url, revision }) => `${url} ${revision}`).join('\n'));
const PAGE = '/index.html';
const PATHS = FILES.map(({ url }) => `/${url}`);
/** Notes in a copy: all of it is there; and when it was last taken into use. */
const WHOLE = '/__whole';
const USED = '/__used';
/** The copy takes a little over 1 MB. With less room than this, what is left is for what she types and saves. */
const ROOM = 8 * 1024 * 1024;

worker.addEventListener('install', (event) => event.waitUntil(load()));
worker.addEventListener('activate', (event) => event.waitUntil(takeOver()));
worker.addEventListener('message', ({ data }) => { if (data === 'update') void worker.skipWaiting(); });
worker.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname, searchParams } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // A file opened by its address isn't a page of the app.
    if (!/\.\w+$/.test(pathname)) event.respondWith(page(request, searchParams.has('fresh')));
  } else if (pathname.startsWith('/assets/')) {
    event.respondWith(file(event, pathname));
  }
});

async function load(): Promise<void> {
  const copy = await caches.open(COPY);
  // This very version is here already, perhaps in use.
  if (await copy.match(WHOLE)) return;
  try {
    // Chrome doesn't tell how much room there is, whatever `estimate` says. So this tries it.
    await copy.put('/__room', new Response(new Uint8Array(ROOM)));
    await copy.delete('/__room');
    const left = [...PATHS];
    const next = async () => {
      for (let path = left.shift(); path; path = left.shift()) await add(copy, path);
    };
    await Promise.all([next(), next(), next(), next()]);
    await copy.put(WHOLE, new Response());
    if (!(await caches.has(COPY))) throw new Error('The copy was removed meanwhile');
  } catch (error) {
    await caches.delete(COPY);
    throw error;
  }
}

async function add(copy: Cache, path: string): Promise<void> {
  // An earlier version may have the same file: its name says what is in it.
  const known = path === PAGE ? undefined : await kept(path);
  const answer = known ?? await download(path);
  if (!answer) throw new Error(`Couldn’t load ${path}`);
  if (path === PAGE) {
    // Another release may have come out since this worker was loaded, and its page needs other files.
    // Or it isn't Fofa at all, but the sign-in page of a hotel.
    const needed = (await answer.clone().text()).match(/\/assets\/[^"']+/g) ?? [];
    if (needed.length === 0 || !needed.every((name) => PATHS.includes(name))) throw new Error('This page belongs to another version');
  }
  await copy.put(path, answer);
}

async function takeOver(): Promise<void> {
  const mine = await caches.open(COPY);
  const names = (await caches.keys()).filter((name) => name.startsWith(PREFIX));
  const used = new Map(await Promise.all(names.map(async (name) => {
    const note = await (await caches.open(name)).match(USED);
    return [name, note ? Number(await note.text()) : 0] as const;
  })));
  used.delete(COPY);
  const before = [...used].filter(([, time]) => time > 0).sort(([, a], [, b]) => b - a)[0]?.[0];
  // A copy that came after this one and was never used may still be loading.
  const old = names.filter((name, index) => name !== COPY && name !== before
    && !(used.get(name) === 0 && index > names.indexOf(COPY)));
  await Promise.all(old.map((name) => caches.delete(name)));
  await mine.put(USED, new Response(String(Date.now())));
  // Also the page of the first visit, so that posters work when the signal goes right after it.
  await worker.clients.claim();
}

/** `fresh`: Fofa couldn't start from the copy (see index.html). */
async function page(request: Request, fresh: boolean): Promise<Response> {
  const copy = await (await caches.open(COPY)).match(PAGE) ?? await kept(PAGE);
  if (copy && !fresh) return copy;
  try {
    const answer = await fetch(request);
    if (answer.ok || !copy) return answer;
  } catch (error) {
    if (!copy) throw error;
  }
  return copy;
}

async function file(event: FetchEvent, path: string): Promise<Response> {
  const copy = await kept(path);
  if (copy) return copy;
  const answer = await download(path);
  if (!answer) return Response.error();
  if (PATHS.includes(path)) {
    // It went missing from the copy.
    const again = answer.clone();
    event.waitUntil(caches.open(COPY).then((cache) => cache.put(path, again)).catch(() => {}));
  }
  return answer;
}

const kept = (path: string) => caches.match(path, { ignoreVary: true });

/** The real file, or null. A server may answer with a page, or with an error it once had. */
async function download(path: string): Promise<Response | null> {
  for (const cache of ['default', 'reload'] as const) {
    const answer = await fetch(path, { cache: path === PAGE ? 'reload' : cache });
    const isPage = answer.headers.get('content-type')?.startsWith('text/html') ?? false;
    if (answer.ok && isPage === (path === PAGE)) return answer;
  }
  return null;
}

/** A short name for a text (FNV-1a). */
function sumOf(text: string): string {
  let sum = 2166136261;
  for (const letter of text) sum = Math.imul(sum ^ letter.codePointAt(0)!, 16777619);
  return (sum >>> 0).toString(36);
}
