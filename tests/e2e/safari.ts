// Safari on an iPhone, imitated in Chromium: only what the tests need, and only as far as it is
// known. It can show that Fofa copes with these things. It can't show that Safari does no others.
import type { Page } from '@playwright/test';

/**
 * Before the page loads.
 * - The page keeps its height when the keyboard opens. Only `visualViewport` gets smaller, and moves.
 * - No `showPicker`, no `field-sizing`, no Web Locks, no Navigation API, no view transitions.
 * - A date field counts its padding on top of its width, and centres the date, for as long as it
 *   has the browser's own look (WebKit bug 290080).
 * - The styles meant for iOS alone, `@supports (-webkit-touch-callout: none)`, count.
 * - `navigator.standalone` is there: false in the browser, true from the home screen.
 */
export async function imitateSafari(page: Page, { standalone = false } = {}): Promise<void> {
  await page.route('**/*.css', async (route) => {
    const response = await route.fetch().catch(() => null);
    const text = await response?.text().catch(() => null);
    // The other screens still come quietly while a test ends.
    if (!response || text == null) return;
    const body = text.replaceAll(/\(-webkit-touch-callout:\s*none\)/g, '(color: red)');
    // An older Safari, too: it leaves out what it doesn't know.
    await route.fulfill({ response, body: body.replaceAll(/field-sizing:\s*content;?/g, '') }).catch(() => {});
  });
  await page.addInitScript(({ standalone }) => {
    const real = window.visualViewport!;
    // What is so, and what Safari says about it. The two differ on iOS 26.
    const keyboard = { height: 0, offset: 0 };
    let says = { height: 0, offset: 0 };
    const fake = new EventTarget() as EventTarget & { set(so: typeof keyboard, says: typeof keyboard, quiet: boolean): void; so: typeof keyboard };
    fake.so = keyboard;
    Object.defineProperties(fake, {
      height: { get: () => real.height - says.height },
      width: { get: () => real.width },
      scale: { get: () => real.scale },
      offsetTop: { get: () => says.offset },
      offsetLeft: { get: () => 0 },
      pageTop: { get: () => window.scrollY + says.offset },
      pageLeft: { get: () => 0 },
    });
    fake.set = (so, told, quiet) => {
      const moved = says.offset !== told.offset;
      const resized = says.height !== told.height;
      Object.assign(keyboard, so);
      says = told;
      if (quiet) return;
      if (resized) fake.dispatchEvent(new Event('resize'));
      if (moved) fake.dispatchEvent(new Event('scroll'));
    };
    real.addEventListener('resize', () => fake.dispatchEvent(new Event('resize')));
    Object.defineProperty(window, 'visualViewport', { value: fake });
    Object.defineProperty(navigator, 'standalone', { value: standalone });
    const { supports } = CSS;
    CSS.supports = (...what: string[]) => what[0] === '-webkit-touch-callout'
      || (what[0] !== 'field-sizing' && (supports as (...all: string[]) => boolean).apply(CSS, what));
    // On the prototype, so that it looks as if it had never been there.
    delete (HTMLSelectElement.prototype as { showPicker?: unknown }).showPicker;
    delete (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker;
    delete (Navigator.prototype as { locks?: unknown }).locks;
    delete (Document.prototype as { startViewTransition?: unknown }).startViewTransition;
    delete (window as { navigation?: unknown }).navigation;
    const look = () => {
      for (const date of document.querySelectorAll<HTMLInputElement>('input[type=date]')) {
        const own = getComputedStyle(date).appearance !== 'none';
        date.style.setProperty('box-sizing', own ? 'content-box' : '', 'important');
        date.style.textAlign = own ? 'center' : '';
      }
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true });
  }, { standalone });
}

/**
 * The keyboard opens: `height` of the page is covered, and Safari pushes the page up by `offset`.
 * `says`: what Safari tells instead, where it is wrong. `quiet`: it tells nobody that it has changed.
 */
export async function keyboard(
  page: Page, height: number, offset = 0, { says = {}, quiet = false }: { says?: { height?: number; offset?: number }; quiet?: boolean } = {},
): Promise<void> {
  await page.evaluate(({ so, says, quiet }) => {
    (window.visualViewport as unknown as { set(so: object, says: object, quiet: boolean): void }).set(so, says, quiet);
  }, { so: { height, offset }, says: { height, offset, ...says }, quiet });
  // As long as anything may take to follow.
  await page.waitForTimeout(250);
}

/** The part of the page that can be seen, whatever Safari says, as `getBoundingClientRect` counts. */
export const seen = (page: Page) => page.evaluate(() => {
  const { so } = window.visualViewport as unknown as { so: { height: number; offset: number } };
  return { top: so.offset, bottom: so.offset + window.innerHeight - so.height };
});
