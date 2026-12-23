// In the place of src/ui/seen.ts while the panels are compared. `?panel=` on any address, kept until the next one:
//   now  what the app does today
//   a    nothing: the panel stays as it is, and everything is left to Safari
//   b    the panel is an ordinary page over the screen: the whole dialog scrolls, nothing scrolls by itself
//   r    b, with empty room after the buttons
//   d    today's layout, but nothing scrolls by itself
//   e    today's layout, and what Safari pushes is taken back at once
import './panels.css';

export const VARIANTS = ['now', 'a', 'b', 'r', 'd', 'e'] as const;
export type Variant = (typeof VARIANTS)[number];
const asked = new URLSearchParams(location.search).get('panel');
if (asked) localStorage.setItem('panel', asked);
export const variant = (VARIANTS.find((one) => one === localStorage.getItem('panel')) ?? 'now') as Variant;
document.documentElement.dataset.variant = variant;

const today = variant === 'now' || variant === 'e' ? await import('../../src/ui/seen') : null;

export const IOS = CSS.supports('-webkit-touch-callout', 'none');
const tallest = new Map<number, number>();
export const keyboardOpen = today?.keyboardOpen ?? ((): boolean => {
  const view = window.visualViewport!;
  const height = view.height * view.scale;
  const most = Math.max(height, tallest.get(window.innerWidth) ?? 0);
  tallest.set(window.innerWidth, most);
  return most - height > 150 && window.matchMedia('(pointer: coarse)').matches;
});

const mark = variant === 'd' ? 'data-still' : 'data-page';
export const fillScreen = today?.fillScreen ?? ((panel: HTMLElement): void => {
  if (variant !== 'a') panel.setAttribute(mark, '');
});
export const leaveScreen = today?.leaveScreen ?? ((): void => {
  for (const panel of document.querySelectorAll<HTMLElement>(`[data-panel][${mark}]`)) {
    panel.scrollTop = 0;
    panel.closest('dialog')!.scrollTop = 0;
    panel.removeAttribute(mark);
  }
});

// On a page it is as in the app.
if (!today) {
  document.addEventListener('focusin', () => {
    requestAnimationFrame(() => {
      const field = document.activeElement;
      if (document.documentElement.hasAttribute('data-over') && field?.matches('input, textarea, select') && !field.closest('dialog')) field.scrollIntoView({ block: 'nearest' });
    });
  });
}

if (variant === 'e') {
  /** Where the page was when the panel opened. */
  let place: number | null = null;
  new MutationObserver(() => {
    const open = document.querySelector('dialog[open]') !== null;
    if (open && place === null) place = window.scrollY;
    if (!open) place = null;
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  const back = () => { if (place !== null && Math.abs(window.scrollY - place) > 1) window.scrollTo(0, place); };
  window.addEventListener('scroll', back);
  window.visualViewport!.addEventListener('scroll', back);
}
