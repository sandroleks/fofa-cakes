import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { arrive, time, track } from './motion';

/** Faster than this it closes, also after a short way, in px per ms. */
const FLICK = 0.4;
/** From here on the panel follows a finger on its content, in px. */
const MEANT = 8;
/** Up to here it can still be a tap, whose finger slides a little. */
const TAP = 15;
/** Where a finger has something else to do. */
const FIELDS = 'input, textarea, select, label, [role="slider"]';

type Parts = Record<'panel' | 'shade' | 'body', RefObject<HTMLElement | null>>;

/** A panel in someone's hand, whichever part of it they hold. */
class Drag {
  /** The one finger being followed: another one changes nothing. */
  private finger: number | null = null;
  /** Where the finger would be with the panel at the top of its way. */
  private start = 0;
  private y = 0;
  private time = 0;
  private speed = 0;

  constructor(private readonly parts: Parts, private readonly close: () => void) {}

  get busy(): boolean { return this.finger !== null; }

  heldBy(finger: number): boolean { return this.finger === finger; }

  /** She may take hold of it while it still rises. */
  begin(finger: number, y: number, at: number): void {
    const distance = this.down();
    for (const element of [this.parts.panel.current!, this.parts.shade.current!]) {
      element.getAnimations().forEach((animation) => animation.cancel());
      element.style.animation = 'none';
    }
    this.place(distance);
    Object.assign(this, { finger, start: y - distance, y, time: at, speed: 0 });
  }

  follow(y: number, at: number): void {
    if (at > this.time) this.speed = (y - this.y) / (at - this.time);
    this.y = y;
    this.time = at;
    this.place(Math.max(0, y - this.start));
  }

  letGo(at: number): void {
    const distance = this.y - this.start;
    const flicked = this.speed > FLICK && distance > 20 && at - this.time < 100;
    if (distance <= this.parts.panel.current!.offsetHeight / 4 && !flicked) return this.springBack();
    this.finger = null;
    this.close();
    // If it is still open after all, it comes back.
    requestAnimationFrame(() => { if (this.parts.panel.current && !this.busy) this.springBack(); });
  }

  springBack(): void {
    this.finger = null;
    const distance = this.down();
    if (distance <= 0) return;
    const { opacity } = getComputedStyle(this.parts.shade.current!);
    this.place(0);
    arrive(this.parts.panel.current!, `translateY(${distance}px)`);
    track(this.parts.shade.current!, { opacity }, { opacity: '1' }, time('small'));
  }

  /** How far down it is now, in px. 0: in its place. */
  private down(): number { return new DOMMatrix(getComputedStyle(this.parts.panel.current!).transform).f; }

  private place(distance: number): void {
    const panel = this.parts.panel.current!;
    panel.style.transform = distance > 0 ? `translateY(${distance}px)` : '';
    this.parts.shade.current!.style.opacity = distance > 0 ? String(Math.max(0, 1 - distance / panel.offsetHeight)) : '';
  }
}

/**
 * Lets a panel follow the finger downwards, and the shade behind it with it: from its title, and
 * from its content once that is at its top. Let go past a quarter of its height, or flicked, it
 * closes, and leaves from there (leaving.ts); otherwise it springs back.
 */
export function useDragToClose(parts: Parts, close: () => void) {
  const closing = useRef(close);
  useEffect(() => { closing.current = close; });
  const [drag] = useState(() => new Drag(parts, () => closing.current()));

  const { body } = parts;
  // The browser scrolls the content unless the first movements are taken from it, so these can't be
  // React's listeners, which come too late for that.
  useEffect(() => followContent(body.current!, drag), [body, drag]);

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || drag.busy || (event.target as Element).closest('button') || !canDrag()) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.begin(event.pointerId, event.clientY, event.timeStamp);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (drag.heldBy(event.pointerId)) drag.follow(event.clientY, event.timeStamp);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      if (drag.heldBy(event.pointerId)) drag.letGo(event.timeStamp);
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      if (drag.heldBy(event.pointerId)) drag.springBack();
    },
  };
}

/** A centred panel has no handle and stays put. */
const canDrag = () => !window.matchMedia('(min-width: 700px)').matches;

/** What the browser makes of a tap. */
function press(target: Element, clientX: number, clientY: number): void {
  const how = { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX, clientY };
  for (const name of ['mousedown', 'mouseup', 'click']) target.dispatchEvent(new MouseEvent(name, how));
}

/** Returns the function that ends it. */
function followContent(content: HTMLElement, drag: Drag): () => void {
  /** `far`: the farthest it has been. `held`: the browser gets nothing of it any more. */
  let touch: { id: number; x: number; y: number; target: Element; far: number; held: boolean } | null = null;
  const find = (event: TouchEvent, id: number) => [...event.changedTouches].find(({ identifier }) => identifier === id);

  const start = (event: TouchEvent) => {
    touch = null;
    const [finger] = event.touches;
    const target = event.target as Element;
    if (!finger || event.touches.length > 1 || drag.busy || !canDrag()) return;
    // A panel or a large picture over this one lies in its content, and sends its touches up here too.
    if (target.closest('dialog') !== content.closest('dialog')) return;
    if (content.scrollTop > 0 || target.closest(FIELDS)) return;
    touch = { id: finger.identifier, x: finger.clientX, y: finger.clientY, target, far: 0, held: false };
  };
  const move = (event: TouchEvent) => {
    const finger = touch && find(event, touch.id);
    if (!touch || !finger) return;
    const [dx, dy] = [finger.clientX - touch.x, finger.clientY - touch.y];
    touch.far = Math.max(touch.far, Math.hypot(dx, dy));
    if (!drag.heldBy(touch.id)) {
      if (touch.far === 0) return;
      // Up or sideways, or the browser scrolls already: that is no business of the panel.
      if (!event.cancelable || dy <= 0 || Math.abs(dx) > dy) {
        if (!touch.held && (!event.cancelable || touch.far >= MEANT)) touch = null;
        return;
      }
      // From the first pixel down: Safari asks only then whether it may scroll.
      event.preventDefault();
      touch.held = true;
      if (dy < MEANT) return;
      drag.begin(touch.id, finger.clientY, event.timeStamp);
    }
    event.preventDefault();
    drag.follow(finger.clientY, event.timeStamp);
  };
  const end = (event: TouchEvent) => {
    if (!touch || !find(event, touch.id)) return;
    const { id, x, y, target, far, held } = touch;
    touch = null;
    const lifted = event.type === 'touchend';
    const tap = lifted && held && far < TAP;
    if (drag.heldBy(id)) {
      if (lifted && !tap) drag.letGo(event.timeStamp);
      else drag.springBack();
    }
    if (!tap) return;
    // A browser that was held back may send no click, or it may. So it gets no say in it, and there is one.
    event.preventDefault();
    press(target, x, y);
  };

  const all = [['touchstart', start], ['touchmove', move], ['touchend', end], ['touchcancel', end]] as const;
  all.forEach(([name, listener]) => content.addEventListener(name, listener, { passive: name === 'touchstart' || name === 'touchcancel' }));
  return () => all.forEach(([name, listener]) => content.removeEventListener(name, listener));
}
