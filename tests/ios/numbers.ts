// What Safari says, on the screen and in node_modules/.numbers.log. `?hud=0` hides it on the screen.
import { VARIANTS, variant } from './seen';

const asked = new URLSearchParams(location.search).get('hud');
if (asked) localStorage.setItem('hud', asked);

const round = (value: number) => Math.round(value * 10) / 10;
const place = (element: Element | null | undefined) => {
  if (!element) return null;
  const { top, bottom } = element.getBoundingClientRect();
  return [round(top), round(bottom)];
};

function numbers() {
  const view = window.visualViewport!;
  const dialog = [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1);
  const panel = dialog?.querySelector<HTMLElement>('[data-panel]');
  const field = document.activeElement?.matches('input, textarea, select') ? document.activeElement as HTMLInputElement : null;
  const save = [...(panel?.querySelectorAll('button') ?? [])].findLast((one) => /save/i.test(one.textContent ?? ''));
  return {
    offsetTop: round(view.offsetTop), height: round(view.height), scale: round(view.scale), pageTop: round(view.pageTop),
    innerHeight: window.innerHeight, clientHeight: document.documentElement.clientHeight, scrollY: round(window.scrollY),
    panel: place(panel), panelScroll: panel ? round(panel.scrollTop) : null, bodyScroll: round(panel?.querySelector('[data-body]')?.scrollTop ?? 0), dialogScroll: round(dialog?.scrollTop ?? 0),
    title: place(panel?.querySelector('h2')), label: place(field?.labels?.[0]), field: place(field), save: place(save),
    bar: place(document.querySelector('[data-bar]')),
    over: [...document.querySelectorAll('[data-over], [data-page], [data-still]')].map((one) => one.localName).join(' '),
  };
}

const box = document.createElement('pre');
box.popover = 'manual';
box.id = 'numbers';
box.style.cssText = 'position:fixed;inset:300px 4px auto auto;margin:0;padding:4px 6px;border:0;border-radius:6px;background:rgb(0 0 0 / .72);color:#fff;font:10px/1.25 ui-monospace,monospace;pointer-events:none;text-align:left';
let before = '';
let dialogs = 0;
const events: string[] = [];
const start = performance.now();

function look() {
  if (!document.body) return void requestAnimationFrame(look);
  const now = numbers();
  const text = JSON.stringify(now);
  if (text !== before || events.length > 0) {
    before = text;
    void fetch('/numbers', { method: 'POST', body: JSON.stringify({ at: Math.round(performance.now() - start), variant, standalone: (navigator as { standalone?: boolean }).standalone ?? null, path: location.pathname, events: events.splice(0), ...now }) }).catch(() => {});
    box.textContent = [`panel=${variant} (${VARIANTS.join(' ')})`, ...Object.entries(now).map(([name, value]) => `${name} ${Array.isArray(value) ? value.join('…') : value}`)].join('\n');
  }
  if (localStorage.getItem('hud') !== '0') {
    if (!box.isConnected) document.body.append(box);
    // Over whatever has opened last.
    const open = document.querySelectorAll('dialog[open]').length;
    if (open !== dialogs && box.matches(':popover-open')) box.hidePopover();
    dialogs = open;
    if (!box.matches(':popover-open')) box.showPopover();
  }
  requestAnimationFrame(look);
}
look();

const note = (name: string) => () => { events.push(name); };
window.visualViewport!.addEventListener('resize', note('view resize'));
window.visualViewport!.addEventListener('scroll', note('view scroll'));
window.addEventListener('resize', note('resize'));
window.addEventListener('scroll', note('scroll'));
document.addEventListener('focusin', note('focusin'));
document.addEventListener('focusout', note('focusout'));
