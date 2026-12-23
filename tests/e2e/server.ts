// The built app for the browser tests, served the way Vercel serves it: `vercel.json` says which
// addresses get index.html, and how long each file may be kept.
//
//   node tests/e2e/server.ts <port> <folder>       (the releases of next.config.ts are in <folder>-<name>)
//
// On http://localhost it is the plain app. Every name before `.localhost` is a site of its own (a
// browser knows them all as this computer), so tests side by side can each release a new version,
// lose a file, or cut the connection. They say so with a POST to `/__site`; a GET tells what was asked for.
import { readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

export interface Site {
  /** One of the releases in next.config.ts is out, and the older one's files are gone. */
  release?: string;
  /** Only the page is that release's yet: it comes out while she loads. */
  nextPage?: boolean;
  /** Files that don't exist. Like the rest below: a regular expression for the address. */
  missing?: string;
  /** 404, also where the start page would stand in for a file that doesn't exist. */
  gone?: string;
  /** These stop in the middle, and the connection stays open. */
  stall?: string;
  /** The connection breaks in the middle of these. */
  cut?: string;
  /** These never answer. */
  silent?: string;
  /** These answer after two seconds, or after `slowBy` ms. */
  slow?: string;
  slowBy?: number;
  /** The page comes in two pieces, the one with Fofa's place in it so many ms later. */
  pieces?: number;
  /** A page instead of the file, as a careless server answers. */
  wrong?: string;
  /** The sign-in page of a hotel's Wi-Fi, with status 200. */
  hotel?: string;
  /** Broken contents under the right name. */
  damaged?: string;
  /** The server is out of order. */
  error?: string;
  /** Sent on to the address without its ending, as `cleanUrls` does. */
  redirect?: string;
  /**
   * Someone else's script is in the page, from another address: Vercel adds one to test links, after the end
   * of the page, and a browser's add-on could do the same. It is 'gone' (404), 'silent', it 'throws', or it
   * comes 'first', before Fofa's own, as a module that is gone.
   */
  foreign?: 'gone' | 'silent' | 'throws' | 'first';
  /** What /oldest.json says. */
  oldest?: number;
  /** The worker's storage can be made to fail: `postMessage({ storage: 'fails' | 'silent' | 'slow' | '' })`. */
  storage?: boolean;
}
type Known = Site & { asked: string[] };

interface Rule { source: string }
interface Settings {
  headers?: (Rule & { headers: { key: string; value: string }[] })[];
  rewrites?: (Rule & { destination: string })[];
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml',
};
const TEXT = /^(text|application\/(javascript|json|manifest))|svg/;

const [port, folder] = process.argv.slice(2);
const settings = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as Settings;
const sites = new Map<string, Known>();
const packed = new Map<string, Buffer>();
const matches = (pattern: string | undefined, path: string) => pattern !== undefined && new RegExp(pattern).test(path);
const covers = ({ source }: Rule, path: string) => new RegExp(`^${source}$`).test(path);

function find(root: string, path: string): string | null {
  const file = normalize(join(root, path === '/' ? 'index.html' : path));
  return file.startsWith(root) && statSync(file, { throwIfNoEntry: false })?.isFile() ? file : null;
}

function pack(file: string): Buffer {
  let body = packed.get(file);
  if (!body) packed.set(file, body = brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }));
  return body;
}

async function tell(site: Known, request: IncomingMessage, response: ServerResponse) {
  if (request.method === 'POST') {
    let text = '';
    for await (const part of request) text += part;
    for (const key of Object.keys(site)) delete site[key as keyof Site];
    Object.assign(site, JSON.parse(text), { asked: [] });
  }
  response.setHeader('content-type', 'application/json').end(JSON.stringify(site.asked));
}

/** Put before the worker, for `storage`. */
const TROUBLE = `let trouble = '';
self.addEventListener('message', ({ data }) => { if (data && data.storage !== undefined) trouble = data.storage; });
for (const [type, names] of [[CacheStorage, ['open', 'match', 'keys', 'has', 'delete']], [Cache, ['match', 'put', 'keys', 'delete']]]) {
  for (const name of names) {
    const real = type.prototype[name];
    type.prototype[name] = function (...all) {
      if (trouble === 'fails') return Promise.reject(new Error('This phone refuses'));
      if (trouble === 'slow') return new Promise((resolve) => setTimeout(resolve, 6000)).then(() => real.apply(this, all));
      return trouble === 'silent' ? new Promise(() => {}) : real.apply(this, all);
    };
  }
}
`;
/** The page as someone else has changed it. */
function withForeign(page: string, how: NonNullable<Site['foreign']>): string {
  const script = `<script async data-explicit-opt-in="true"${how === 'first' ? ' type="module" crossorigin' : ''} src="http://foreign-${how}.localhost:${port}/_next-live/assets/feedback.js"></script>`;
  return how === 'first' ? page.replace('<head>', `<head>${script}`) : `${page}\n${script}`;
}
const BROKEN: Record<string, string> = { '.js': 'throw new Error("damaged")', '.css': '}', '.woff2': 'damaged' };

async function answer(request: IncomingMessage, response: ServerResponse) {
  const { hostname, pathname } = new URL(request.url ?? '/', `http://${request.headers.host}`);
  if (hostname.startsWith('foreign-')) {
    if (hostname.includes('silent')) return;
    const throws = hostname.includes('throws');
    return void response.writeHead(throws ? 200 : 404, { 'content-type': 'text/javascript', 'access-control-allow-origin': '*', 'cache-control': 'no-store' })
      .end(throws ? 'throw new Error("not one of Fofa’s");' : '');
  }
  let site = sites.get(hostname);
  if (!site) sites.set(hostname, site = { asked: [] });
  if (pathname === '/__site') return void tell(site, request, response);
  site.asked.push(pathname);
  if (matches(site.silent, pathname)) return;
  if (matches(site.slow, pathname)) await new Promise((resolve) => setTimeout(resolve, site.slowBy ?? 2000));
  if (matches(site.gone, pathname)) return void response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('The page could not be found');
  if (matches(site.stall, pathname)) return void response.writeHead(200, { 'content-type': 'application/json' }).write('{ "old');
  if (matches(site.hotel, pathname)) return void response.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Welcome to our Wi-Fi</h1>');
  if (matches(site.error, pathname)) return void response.writeHead(500, { 'content-type': 'text/html' }).end('<h1>Out of order</h1>');
  if (matches(site.redirect, pathname)) {
    return void response.writeHead(308, { location: pathname.replace(/(index)?\.html$/, '') || '/' }).end();
  }
  if (pathname === '/oldest.json' && site.oldest !== undefined) {
    return void response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ oldest: site.oldest }));
  }

  const isPage = pathname === '/' || pathname === '/index.html';
  const root = resolve(site.release && (!site.nextPage || isPage) ? `${folder}-${site.release}` : folder!);
  let file = matches(site.missing, pathname) ? null : find(root, decodeURIComponent(pathname));
  if (!file) {
    const rewrite = settings.rewrites?.find((rule) => covers(rule, pathname));
    file = rewrite ? find(root, rewrite.destination) : null;
  }
  if (matches(site.wrong, pathname)) file = find(root, '/');
  for (const rule of settings.headers ?? []) {
    if (covers(rule, pathname)) for (const { key, value } of rule.headers) response.setHeader(key, value);
  }
  if (!file) return void response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('The page could not be found');

  if (!response.hasHeader('content-type')) response.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  const zip = TEXT.test(String(response.getHeader('content-type'))) && /\bbr\b/.test(String(request.headers['accept-encoding']));
  let body = zip ? pack(file) : readFileSync(file);
  const extra = pathname === '/sw.js' && site.storage ? TROUBLE + readFileSync(file, 'utf8')
    : matches(site.damaged, pathname) ? BROKEN[extname(file)]
      : site.foreign && file.endsWith('.html') ? withForeign(readFileSync(file, 'utf8'), site.foreign) : undefined;
  if (extra !== undefined) body = zip ? brotliCompressSync(extra) : Buffer.from(extra);
  if (zip) response.setHeader('content-encoding', 'br');
  if (site.pieces && file === find(root, '/')) {
    const text = readFileSync(file, 'utf8');
    const at = text.indexOf('<div id="root"');
    response.removeHeader('content-encoding');
    response.write(text.slice(0, at));
    return void setTimeout(() => response.end(text.slice(at)), site.pieces);
  }
  response.setHeader('content-length', body.length);
  if (matches(site.cut, pathname)) {
    response.write(body.subarray(0, Math.floor(body.length / 2)), () => setTimeout(() => response.destroy(), 20));
    return;
  }
  response.end(body);
}

// Only this computer, by both of its addresses.
for (const host of ['127.0.0.1', '::1']) createServer(answer).listen(Number(port), host);
