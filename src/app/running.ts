/**
 * The script that is running, as the page names it: "/assets/index-….js". Every version has another one.
 * Not simply the first script of the page: Vercel adds one of its own to test links, and add-ons may do so.
 */
export const runningScript = (): string | null =>
  document.querySelector('script[type=module][src^="/assets/"]')?.getAttribute('src') ?? null;
