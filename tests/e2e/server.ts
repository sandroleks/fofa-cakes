// The built app for the browser tests, served the way Vercel serves it: `vercel.json` says which
// addresses get index.html, and how long each file may be kept.
//
//   node tests/e2e/server.ts <port> <folder> [<folder of a newer version>]
//
// On http://localhost it is the plain app. Every name before `.localhost` is a site of its own (a
// browser knows them all as this computer), so tests side by side can each release a new version,
// lose a file, or cut the connection. They say so with a POST to `/__site`; a GET tells what was asked for.
import { readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

export interface Site {
  /** The newer version is out, and the older one's files are gone. */
  next?: boolean;
  /** Only the page is the newer version's yet: a release comes out while she loads. */
  nextPage?: boolean;
  /** Files that don't exist. Like the rest below: a regular expression for the address. */
  missing?: string;
  /** The connection breaks in the middle of these. */
  cut?: string;
  /** These never answer. */
  silent?: string;
  /** These arrive damaged: a page instead of the file, as a careless server answers. */
  wrong?: string;
}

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

const [port, folder, newer] = process.argv.slice(2);
const settings = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as Settings;
const sites = new Map<string, Site & { asked: string[] }>();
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

async function tell(site: Site & { asked: string[] }, request: IncomingMessage, response: ServerResponse) {
  if (request.method === 'POST') {
    let text = '';
    for await (const part of request) text += part;
    for (const key of ['next', 'nextPage', 'missing', 'cut', 'silent', 'wrong']) delete site[key as keyof Site];
    Object.assign(site, JSON.parse(text), { asked: [] });
  }
  response.setHeader('content-type', 'application/json').end(JSON.stringify(site.asked));
}

function answer(request: IncomingMessage, response: ServerResponse) {
  const { hostname, pathname } = new URL(request.url ?? '/', `http://${request.headers.host}`);
  let site = sites.get(hostname);
  if (!site) sites.set(hostname, site = { asked: [] });
  if (pathname === '/__site') return void tell(site, request, response);
  site.asked.push(pathname);
  if (matches(site.silent, pathname)) return;

  const isPage = pathname === '/' || pathname === '/index.html';
  const root = resolve(site.next || (site.nextPage && isPage) ? newer! : folder!);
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
  const body = zip ? pack(file) : readFileSync(file);
  if (zip) response.setHeader('content-encoding', 'br');
  response.setHeader('content-length', body.length);
  if (matches(site.cut, pathname)) {
    response.write(body.subarray(0, Math.floor(body.length / 2)), () => setTimeout(() => response.destroy(), 20));
    return;
  }
  response.end(body);
}

// Only this computer, by both of its addresses.
for (const host of ['127.0.0.1', '::1']) createServer(answer).listen(Number(port), host);
